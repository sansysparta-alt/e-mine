package gn.gov.mines.emine.instruction.application;

import gn.gov.mines.emine.auth.Permission;
import gn.gov.mines.emine.auth.UtilisateurConnecte;
import gn.gov.mines.emine.auth.UtilisateurCourant;
import gn.gov.mines.emine.catalogue.Catalogue;
import gn.gov.mines.emine.catalogue.TypeDocument;
import gn.gov.mines.emine.demande.Demandes;
import gn.gov.mines.emine.demande.Demandes.DemandeResume;
import gn.gov.mines.emine.demande.Demandes.FichierJoint;
import gn.gov.mines.emine.instruction.domaine.ActePresidentiel;
import gn.gov.mines.emine.instruction.domaine.RegleDecision;
import gn.gov.mines.emine.instruction.domaine.RegleMotif;
import gn.gov.mines.emine.instruction.domaine.RegleTitrePresidentiel;
import gn.gov.mines.emine.instruction.domaine.RegleTitrePresidentiel.Actions;
import gn.gov.mines.emine.instruction.infrastructure.InstructionRepository;
import gn.gov.mines.emine.instruction.infrastructure.TitrePresidentielRepository;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import gn.gov.mines.emine.shared.jooq.enums.StatutDemande;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Titre attribué par décret présidentiel (US-02.12, règles dans {@link RegleTitrePresidentiel}) :
 * Conseil des ministres, décret, rejet motivé, décret d'abrogation, enregistrés par le service qui
 * porte le signataire au catalogue (CPDM pour le Président de la République, D4). Le Président et
 * le Conseil des ministres n'ont pas de compte ; chaque acte est un acte humain, copie jointe,
 * tracé.
 */
@Service
public class ServiceTitrePresidentiel {

  private static final ZoneId CONAKRY = ZoneId.of("Africa/Conakry");

  private final Demandes demandes;
  private final Catalogue catalogue;
  private final TitrePresidentielRepository titres;
  private final InstructionRepository instruction;
  private final ServiceCircuitInstances circuit;
  private final UtilisateurCourant utilisateurCourant;

  public ServiceTitrePresidentiel(
      Demandes demandes,
      Catalogue catalogue,
      TitrePresidentielRepository titres,
      InstructionRepository instruction,
      ServiceCircuitInstances circuit,
      UtilisateurCourant utilisateurCourant) {
    this.demandes = demandes;
    this.catalogue = catalogue;
    this.titres = titres;
    this.instruction = instruction;
    this.circuit = circuit;
    this.utilisateurCourant = utilisateurCourant;
  }

  /**
   * Circuit présidentiel d'une demande.
   *
   * @param decretRequis le titre est attribué par décret présidentiel (fiche du dépôt)
   * @param signataire signataire du catalogue (« Président de la République »)
   * @param pretPourConseil avis enregistrés et dossier transmis par le Secrétaire général
   * @param actions actions possibles pour l'agent connecté
   * @param aRegulariser titre décidé avant V55, sans décret : le décret s'enregistre avant la
   *     notice (V56)
   */
  public record EtatTitre(
      boolean decretRequis,
      String signataire,
      boolean pretPourConseil,
      Optional<ActePresidentiel> conseil,
      Optional<ActePresidentiel> decret,
      Optional<ActePresidentiel> abrogation,
      boolean avisConformeDefavorable,
      Actions actions,
      boolean aRegulariser) {}

  @Transactional(readOnly = true)
  public EtatTitre etat(long id) {
    UtilisateurConnecte moi = interne();
    DemandeResume demande = demande(id);
    return etat(moi, demande, type(demande));
  }

  private EtatTitre etat(UtilisateurConnecte moi, DemandeResume demande, TypeDocument type) {
    boolean requis = titres.decretRequis(demande.id());
    if (!requis) {
      return new EtatTitre(
          false,
          type.signataire(),
          false,
          Optional.empty(),
          Optional.empty(),
          Optional.empty(),
          false,
          Actions.AUCUNE,
          false);
    }
    List<ActePresidentiel> actes = titres.actes(demande.id());
    Optional<ActePresidentiel> conseil = acte(actes, ActePresidentiel.CONSEIL_MINISTRES);
    Optional<ActePresidentiel> decret = acte(actes, ActePresidentiel.DECRET);
    Optional<ActePresidentiel> abrogation = acte(actes, ActePresidentiel.ABROGATION);
    ServiceCircuitInstances.EtatCircuit etatCircuit = circuit.etatPourDecision(demande, type);
    boolean aRegulariser = titres.aRegulariser(demande.id());
    boolean pret =
        RegleDecision.aDecider(demande.statut(), !type.avisRequis().isEmpty())
            && etatCircuit.pretPourLaDecision();
    Actions actions =
        RegleTitrePresidentiel.actions(
            porteSignataire(moi, type),
            pret,
            etatCircuit.avisConformeDefavorable(),
            conseil,
            decret,
            abrogation,
            titres.documentValide(demande.id()),
            aRegulariser);
    return new EtatTitre(
        true,
        type.signataire(),
        pret,
        conseil,
        decret,
        abrogation,
        etatCircuit.avisConformeDefavorable(),
        actions,
        aRegulariser);
  }

  /**
   * Enregistre la délibération du Conseil des ministres : DEM-017 si l'agent ne porte pas le
   * signataire, DEM-019 si le dossier n'est pas à cette étape, VAL-001 si un champ manque.
   */
  @Transactional
  public void enregistrerConseil(
      long id, Boolean adopte, LocalDate date, String motif, String nomFichier, byte[] copie) {
    if (adopte == null) {
      champInvalide("adopte", "Indiquez si le projet de décret a été adopté.");
    }
    RegleMotif.probleme(motif).ifPresent(m -> champInvalide("motif", m));
    controlerDateEtCopie(date, copie);
    Contexte c = contexte(id);
    if (!c.etat().actions().conseil()) {
      throw etapeFermee(id, c);
    }
    long copieId = demandes.deposerCopieAvis(id, nomFichier, copie);
    titres.enregistrer(
        id,
        ActePresidentiel.CONSEIL_MINISTRES,
        adopte,
        null,
        date,
        motif.strip(),
        copieId,
        c.moi().id());
  }

  /**
   * Enregistre le décret présidentiel : la décision favorable est inscrite avec le décret pour
   * référence ; la demande attend les droits, ou passe à « droits payés » s'il n'y en a pas.
   * Renvoie le nouveau statut.
   */
  @Transactional
  public String enregistrerDecret(
      long id, String numero, LocalDate date, String nomFichier, byte[] copie) {
    String net = numero == null ? "" : numero.strip();
    if (net.length() < 3 || net.length() > 60) {
      champInvalide("numero", "Indiquez le numéro du décret (3 à 60 caractères).");
    }
    controlerDateEtCopie(date, copie);
    Contexte c = contexte(id);
    if (!c.etat().actions().decret()) {
      throw etapeFermee(id, c);
    }
    Optional<ActePresidentiel> conseil = c.etat().conseil();
    if (conseil.isPresent() && date.isBefore(conseil.get().dateActe())) {
      champInvalide(
          "dateActe", "Le décret ne peut pas précéder la délibération du Conseil des ministres.");
    }
    // Titre décidé avant V55 : la décision favorable est déjà rendue ; seul le décret s'ajoute.
    boolean regularisation = titres.aRegulariser(id);
    long copieId = demandes.deposerCopieAvis(id, nomFichier, copie);
    titres.enregistrer(id, ActePresidentiel.DECRET, null, net, date, null, copieId, c.moi().id());
    if (regularisation) {
      return c.demande().statut();
    }
    StatutDemande actuel = StatutDemande.lookupLiteral(c.demande().statut());
    exiger(instruction.changerStatut(id, actuel, StatutDemande.decision), id);
    instruction.enregistrerDecision(
        id,
        c.moi().id(),
        true,
        RegleTitrePresidentiel.observationDecret(net, date, c.type().signataire()));
    String statut = RegleDecision.statutApresFavorable(c.type().tarifs().droitsGnf());
    if ("droits_payes".equals(statut)) {
      exiger(instruction.changerStatut(id, StatutDemande.decision, StatutDemande.droits_payes), id);
    }
    return statut;
  }

  /**
   * Rejet motivé d'un titre présidentiel : projet de décret non adopté par le Conseil des
   * ministres, ou avis conforme défavorable. Renvoie le nouveau statut.
   */
  @Transactional
  public String rejeter(long id, String motif) {
    RegleMotif.probleme(motif).ifPresent(m -> champInvalide("motif", m));
    Contexte c = contexte(id);
    if (!c.etat().actions().rejet()) {
      throw etapeFermee(id, c);
    }
    String texte = RegleMotif.nettoyer(motif);
    StatutDemande actuel = StatutDemande.lookupLiteral(c.demande().statut());
    exiger(instruction.rejeterDepuis(id, actuel, texte), id);
    instruction.enregistrerDecision(id, c.moi().id(), false, texte);
    return "rejetee";
  }

  /**
   * Enregistre le décret d'abrogation : la notice devient non valide à la vérification publique
   * (par la base, V55). La plateforme n'annule jamais elle-même un titre présidentiel.
   */
  @Transactional
  public void abroger(
      long id, String numero, LocalDate date, String motif, String nomFichier, byte[] copie) {
    String net = numero == null ? "" : numero.strip();
    if (net.length() < 3 || net.length() > 60) {
      champInvalide("numero", "Indiquez le numéro du décret d’abrogation (3 à 60 caractères).");
    }
    RegleMotif.probleme(motif).ifPresent(m -> champInvalide("motif", m));
    controlerDateEtCopie(date, copie);
    Contexte c = contexte(id);
    if (!c.etat().actions().abrogation()) {
      throw etapeFermee(id, c);
    }
    Optional<ActePresidentiel> decret = c.etat().decret();
    if (decret.isPresent() && date.isBefore(decret.get().dateActe())) {
      champInvalide("dateActe", "L’abrogation ne peut pas précéder le décret d’attribution.");
    }
    long copieId = demandes.deposerCopieAvis(id, nomFichier, copie);
    titres.enregistrer(
        id, ActePresidentiel.ABROGATION, null, net, date, motif.strip(), copieId, c.moi().id());
  }

  /** Copie d'un acte enregistré (profils internes) : DOC-003 si elle n'existe pas. */
  @Transactional(readOnly = true)
  public FichierJoint copie(long id, String nature) {
    interne();
    demande(id);
    long copieId =
        titres.actes(id).stream()
            .filter(a -> a.nature().equals(nature))
            .findFirst()
            .map(ActePresidentiel::copieId)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_003, Map.of("id", id)));
    return demandes.copieAvis(id, copieId);
  }

  private record Contexte(
      UtilisateurConnecte moi, DemandeResume demande, TypeDocument type, EtatTitre etat) {}

  private Contexte contexte(long id) {
    UtilisateurConnecte moi = interne();
    DemandeResume demande = demande(id);
    TypeDocument type = type(demande);
    EtatTitre etat = etat(moi, demande, type);
    if (!etat.decretRequis()) {
      throw new ErreurMetier(CodeErreur.DEM_019, Map.of("id", id));
    }
    if (!porteSignataire(moi, type)) {
      throw new ErreurMetier(CodeErreur.DEM_017, Map.of("signataire", type.signataire()));
    }
    return new Contexte(moi, demande, type, etat);
  }

  private static ErreurMetier etapeFermee(long id, Contexte c) {
    if (c.etat().avisConformeDefavorable() && c.etat().pretPourConseil()) {
      return new ErreurMetier(CodeErreur.DEM_015, Map.of("id", id));
    }
    return new ErreurMetier(CodeErreur.DEM_019, Map.of("id", id, "statut", c.demande().statut()));
  }

  /** Agent (droit « instruire ») du profil qui porte le signataire au catalogue (D4). */
  private static boolean porteSignataire(UtilisateurConnecte moi, TypeDocument type) {
    return moi != null
        && moi.interne()
        && moi.peut(Permission.INSTRUIRE)
        && type.signataireProfil().equals(moi.profilCode());
  }

  private static Optional<ActePresidentiel> acte(List<ActePresidentiel> actes, String nature) {
    return actes.stream().filter(a -> a.nature().equals(nature)).findFirst();
  }

  private static void controlerDateEtCopie(LocalDate date, byte[] copie) {
    if (date == null) {
      champInvalide("dateActe", "Indiquez la date de l’acte.");
    } else if (date.isAfter(LocalDate.now(CONAKRY))) {
      champInvalide("dateActe", "La date de l’acte ne peut pas être dans le futur.");
    }
    if (copie == null || copie.length == 0) {
      champInvalide("fichier", "Joignez la copie de l’acte.");
    }
  }

  private static void exiger(int lignes, long id) {
    if (lignes == 0) {
      throw new ErreurMetier(CodeErreur.DEM_001, Map.of("id", id));
    }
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
