package gn.gov.mines.emine.instruction.application;

import gn.gov.mines.emine.auth.Permission;
import gn.gov.mines.emine.auth.UtilisateurConnecte;
import gn.gov.mines.emine.auth.UtilisateurCourant;
import gn.gov.mines.emine.catalogue.Catalogue;
import gn.gov.mines.emine.catalogue.TypeDocument;
import gn.gov.mines.emine.catalogue.TypeDocument.InstanceAvis;
import gn.gov.mines.emine.demande.Demandes;
import gn.gov.mines.emine.demande.Demandes.DemandeResume;
import gn.gov.mines.emine.demande.Demandes.FichierJoint;
import gn.gov.mines.emine.instruction.domaine.AvisInstance;
import gn.gov.mines.emine.instruction.domaine.RegleCircuitInstances;
import gn.gov.mines.emine.instruction.domaine.RegleCircuitInstances.EtatParapheur;
import gn.gov.mines.emine.instruction.domaine.RegleMotif;
import gn.gov.mines.emine.instruction.domaine.VisaParapheur;
import gn.gov.mines.emine.instruction.infrastructure.CircuitRepository;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Avis des instances consultées et parapheur du Secrétaire général (US-02.13, règles dans {@link
 * RegleCircuitInstances}). Pièces de travail internes : seuls les profils du Ministère les lisent ;
 * le demandeur ne voit que l'avancement dans sa frise.
 */
@Service
public class ServiceCircuitInstances {

  private static final ZoneId CONAKRY = ZoneId.of("Africa/Conakry");

  private final Demandes demandes;
  private final Catalogue catalogue;
  private final CircuitRepository circuit;
  private final UtilisateurCourant utilisateurCourant;

  public ServiceCircuitInstances(
      Demandes demandes,
      Catalogue catalogue,
      CircuitRepository circuit,
      UtilisateurCourant utilisateurCourant) {
    this.demandes = demandes;
    this.catalogue = catalogue;
    this.circuit = circuit;
    this.utilisateurCourant = utilisateurCourant;
  }

  /**
   * Une instance requise par la fiche du dépôt, avec son avis s'il est enregistré.
   *
   * @param avis l'avis enregistré, vide s'il est attendu
   */
  public record LigneInstance(InstanceAvis instance, Optional<AvisInstance> avis) {}

  /**
   * Circuit d'une demande.
   *
   * @param instances instances requises, dans l'ordre de la fiche
   * @param serviceInstructeur service qui enregistre les avis ({@code CPDM} ou {@code DNM})
   * @param peutEnregistrer l'agent connecté peut enregistrer un avis maintenant
   * @param parapheur état du parapheur du Secrétaire général
   * @param visas actions du parapheur, de la plus ancienne à la plus récente
   * @param peutViser le Secrétaire général peut transmettre ou renvoyer maintenant
   * @param peutPresenter l'agent connecté peut présenter de nouveau le dossier renvoyé
   * @param avisConformeDefavorable un avis conforme défavorable n'ouvre que le rejet motivé
   */
  public record EtatCircuit(
      List<LigneInstance> instances,
      String serviceInstructeur,
      boolean peutEnregistrer,
      EtatParapheur parapheur,
      List<VisaParapheur> visas,
      boolean peutViser,
      boolean peutPresenter,
      boolean avisConformeDefavorable) {

    /** Tous les avis des instances requis sont enregistrés. */
    public boolean avisComplets() {
      return instances.stream().allMatch(l -> l.avis().isPresent());
    }

    /** Le signataire peut décider (avis complets et, s'il est requis, visa). */
    public boolean pretPourLaDecision() {
      return RegleCircuitInstances.pretPourLaDecision(avisComplets(), parapheur);
    }
  }

  @Transactional(readOnly = true)
  public EtatCircuit etat(long id) {
    UtilisateurConnecte moi = interne();
    DemandeResume demande = demande(id);
    return etat(moi, demande, type(demande));
  }

  /** État du circuit lu pour la décision du signataire (sans contrôle de profil). */
  @Transactional(readOnly = true)
  public EtatCircuit etatPourDecision(DemandeResume demande, TypeDocument type) {
    return etat(utilisateurCourant.get().orElse(null), demande, type);
  }

  private EtatCircuit etat(UtilisateurConnecte moi, DemandeResume demande, TypeDocument type) {
    List<AvisInstance> enregistres = circuit.avis(demande.id());
    List<LigneInstance> lignes =
        type.avisInstances().stream()
            .map(
                i ->
                    new LigneInstance(
                        i,
                        enregistres.stream()
                            .filter(a -> a.instanceCode().equals(i.code()))
                            .findFirst()))
            .toList();
    List<String> manquantes =
        RegleCircuitInstances.manquantes(
            type.codesInstances(), enregistres.stream().map(AvisInstance::instanceCode).toList());
    List<VisaParapheur> visas = circuit.visas(demande.id());
    String dernier = visas.isEmpty() ? null : visas.getLast().action();
    boolean agent = moi != null && agentInstructeur(moi, type);
    boolean attendDecision = circuit.attendDecision(demande.id());
    EtatParapheur parapheur =
        RegleCircuitInstances.parapheur(
            type.visaSecretaireGeneral(), attendDecision, manquantes.isEmpty(), dernier);
    boolean conformeDefavorable =
        lignes.stream()
            .anyMatch(
                l -> l.instance().conforme() && l.avis().map(a -> !a.favorable()).orElse(false));
    return new EtatCircuit(
        lignes,
        type.serviceRegistre(),
        RegleCircuitInstances.peutEnregistrer(demande.statut(), agent, manquantes, dernier),
        parapheur,
        visas,
        moi != null && moi.peut(Permission.VISER) && parapheur == EtatParapheur.AU_PARAPHEUR,
        agent && parapheur == EtatParapheur.RENVOYE && attendDecision,
        conformeDefavorable);
  }

  /**
   * Enregistre l'avis d'une instance, avec sa copie : DEM-016 si l'agent n'est pas du service
   * instructeur, si l'avis n'est pas requis ou s'il est déjà enregistré ; DEM-001 si la demande
   * n'est plus à cette étape ; VAL-001 si la date, le motif ou la copie manquent ou sont invalides.
   */
  @Transactional
  public void enregistrer(
      long id,
      String instanceCode,
      boolean favorable,
      LocalDate dateAvis,
      String motif,
      String nomFichier,
      byte[] copie) {
    RegleMotif.probleme(motif).ifPresent(m -> champInvalide("motif", m));
    if (dateAvis == null) {
      champInvalide("dateAvis", "Indiquez la date de l'avis.");
    } else if (dateAvis.isAfter(LocalDate.now(CONAKRY))) {
      champInvalide("dateAvis", "La date de l'avis ne peut pas être dans le futur.");
    }
    if (copie == null || copie.length == 0) {
      champInvalide("fichier", "Joignez la copie de l'avis.");
    }
    UtilisateurConnecte moi = interne();
    DemandeResume demande = demande(id);
    TypeDocument type = type(demande);
    EtatCircuit etat = etat(moi, demande, type);
    boolean attendue =
        etat.instances().stream()
            .anyMatch(l -> l.instance().code().equals(instanceCode) && l.avis().isEmpty());
    if (!agentInstructeur(moi, type) || !attendue) {
      throw new ErreurMetier(CodeErreur.DEM_016, Map.of("id", id, "instance", instanceCode));
    }
    if (!etat.peutEnregistrer()) {
      throw new ErreurMetier(CodeErreur.DEM_001, Map.of("id", id, "statut", demande.statut()));
    }
    long copieId = demandes.deposerCopieAvis(id, nomFichier, copie);
    circuit.enregistrer(id, instanceCode, favorable, dateAvis, motif.strip(), copieId, moi.id());
  }

  /** Copie de l'avis d'une instance (profils internes) : DOC-003 si elle n'existe pas. */
  @Transactional(readOnly = true)
  public FichierJoint copie(long id, String instanceCode) {
    interne();
    long copieId =
        circuit.avis(id).stream()
            .filter(a -> a.instanceCode().equals(instanceCode))
            .findFirst()
            .map(AvisInstance::copieId)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_003, Map.of("id", id)));
    return demandes.copieAvis(id, copieId);
  }

  /**
   * Le Secrétaire général transmet le dossier au signataire (DEM-014 s'il n'est pas au parapheur).
   */
  @Transactional
  public void transmettre(long id) {
    UtilisateurConnecte moi = secretaireGeneral();
    exigerAuParapheur(moi, id);
    circuit.viser(id, RegleCircuitInstances.TRANSMISE, null, moi.id());
  }

  /** Le Secrétaire général renvoie le dossier au service instructeur, avec un motif. */
  @Transactional
  public void renvoyer(long id, String motif) {
    RegleMotif.probleme(motif).ifPresent(m -> champInvalide("motif", m));
    UtilisateurConnecte moi = secretaireGeneral();
    exigerAuParapheur(moi, id);
    circuit.viser(id, RegleCircuitInstances.RENVOYEE, motif.strip(), moi.id());
  }

  /** Le service instructeur présente de nouveau un dossier renvoyé (DEM-014 sinon). */
  @Transactional
  public void presenter(long id) {
    UtilisateurConnecte moi = interne();
    DemandeResume demande = demande(id);
    TypeDocument type = type(demande);
    if (!agentInstructeur(moi, type)) {
      throw new ErreurMetier(CodeErreur.DEM_016, Map.of("id", id));
    }
    if (!etat(moi, demande, type).peutPresenter()) {
      throw new ErreurMetier(CodeErreur.DEM_014, Map.of("id", id));
    }
    circuit.viser(id, RegleCircuitInstances.PRESENTEE, null, moi.id());
  }

  private void exigerAuParapheur(UtilisateurConnecte moi, long id) {
    DemandeResume demande = demande(id);
    if (!etat(moi, demande, type(demande)).peutViser()) {
      throw new ErreurMetier(CodeErreur.DEM_014, Map.of("id", id));
    }
  }

  /** Agent (droit « instruire ») du service qui instruit la fiche du dépôt. */
  private boolean agentInstructeur(UtilisateurConnecte moi, TypeDocument type) {
    return moi.interne()
        && moi.peut(Permission.INSTRUIRE)
        && circuit
            .profilDuService(type.serviceRegistre())
            .map(p -> p.equals(moi.profilCode()))
            .orElse(false);
  }

  private static void champInvalide(String champ, String message) {
    throw new ErreurMetier(
        CodeErreur.VAL_001, Map.of("champs", List.of(Map.of("champ", champ, "message", message))));
  }

  private TypeDocument type(DemandeResume demande) {
    return catalogue
        .pourDemande(demande.typeDocumentCode(), demande.versionDocumentId())
        .orElseThrow(
            () -> new ErreurMetier(CodeErreur.DEM_005, Map.of("code", demande.typeDocumentCode())));
  }

  private DemandeResume demande(long id) {
    return demandes
        .lire(id)
        .orElseThrow(() -> new ErreurMetier(CodeErreur.DEM_002, Map.of("id", id)));
  }

  private UtilisateurConnecte secretaireGeneral() {
    UtilisateurConnecte moi = interne();
    if (!moi.peut(Permission.VISER)) {
      throw new ErreurMetier(CodeErreur.PERM_001, Map.of());
    }
    return moi;
  }

  /** Circuit interne : réservé aux profils du Ministère (PERM-001 sinon). */
  private UtilisateurConnecte interne() {
    UtilisateurConnecte moi =
        utilisateurCourant
            .get()
            .orElseThrow(() -> new IllegalStateException("Requête authentifiée sans compte"));
    if (!moi.interne()) {
      throw new ErreurMetier(CodeErreur.PERM_001, Map.of());
    }
    return moi;
  }
}
