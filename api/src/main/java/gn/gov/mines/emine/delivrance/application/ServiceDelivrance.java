package gn.gov.mines.emine.delivrance.application;

import gn.gov.mines.emine.auth.Permission;
import gn.gov.mines.emine.auth.UtilisateurConnecte;
import gn.gov.mines.emine.auth.UtilisateurCourant;
import gn.gov.mines.emine.catalogue.Catalogue;
import gn.gov.mines.emine.catalogue.TypeDocument;
import gn.gov.mines.emine.delivrance.domaine.ContenuDocument;
import gn.gov.mines.emine.delivrance.domaine.DocumentDelivre;
import gn.gov.mines.emine.delivrance.domaine.RegleRevocation;
import gn.gov.mines.emine.delivrance.domaine.SignatureService;
import gn.gov.mines.emine.delivrance.domaine.SignatureService.DocumentSigne;
import gn.gov.mines.emine.delivrance.domaine.SignatureService.Signataire;
import gn.gov.mines.emine.delivrance.domaine.SignatureService.SignatureIndisponible;
import gn.gov.mines.emine.delivrance.infrastructure.DelivranceRepository;
import gn.gov.mines.emine.delivrance.infrastructure.DelivranceRepository.DecisionFavorable;
import gn.gov.mines.emine.delivrance.infrastructure.GenerateurDocumentPdf;
import gn.gov.mines.emine.delivrance.infrastructure.ProprietesDelivrance;
import gn.gov.mines.emine.delivrance.infrastructure.SignalementRepository;
import gn.gov.mines.emine.demande.Demandes;
import gn.gov.mines.emine.demande.Demandes.DemandeResume;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import gn.gov.mines.emine.shared.stockage.StockageObjets;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.HexFormat;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Délivrance d'un document (US-06.3, US-06.4) : quand les droits sont payés, le signataire du
 * catalogue (D4) déclenche « Signer et délivrer » ; le système établit le PDF/A (gabarit générique,
 * QR), le signe (port {@link SignatureService}), l'archive dans le stockage, l'inscrit au registre
 * avec son empreinte SHA-256 et passe la demande à « délivrée ». Tout se fait dans une seule
 * transaction : en cas d'échec, ni numéro consommé ni statut changé.
 */
@Service
@EnableConfigurationProperties(ProprietesDelivrance.class)
public class ServiceDelivrance {

  private static final Logger LOG = LoggerFactory.getLogger(ServiceDelivrance.class);

  private final Demandes demandes;
  private final Catalogue catalogue;
  private final DelivranceRepository registre;
  private final GenerateurDocumentPdf generateur;
  private final SignatureService signature;
  private final StockageObjets stockage;
  private final ProprietesDelivrance proprietes;
  private final UtilisateurCourant utilisateurCourant;
  private final Clock horloge;
  private final SignalementRepository signalements;

  public ServiceDelivrance(
      Demandes demandes,
      Catalogue catalogue,
      DelivranceRepository registre,
      GenerateurDocumentPdf generateur,
      SignatureService signature,
      StockageObjets stockage,
      ProprietesDelivrance proprietes,
      UtilisateurCourant utilisateurCourant,
      Clock horloge,
      SignalementRepository signalements) {
    this.demandes = demandes;
    this.catalogue = catalogue;
    this.registre = registre;
    this.generateur = generateur;
    this.signature = signature;
    this.stockage = stockage;
    this.proprietes = proprietes;
    this.utilisateurCourant = utilisateurCourant;
    this.signalements = signalements;
    this.horloge = horloge;
  }

  /**
   * Ce qui est possible sur la demande pour l'utilisateur courant.
   *
   * @param aDelivrer la demande est prête (droits payés)
   * @param peutDelivrer l'utilisateur est le signataire du catalogue et la demande est prête
   * @param signataire libellé du signataire du catalogue
   * @param notice titre attribué par décret présidentiel (US-02.12) : le document délivré est la
   *     notice d'enregistrement du titre, établie par le service qui porte le signataire (CPDM) et
   *     scellée par le cachet électronique de la plateforme
   */
  public record EtatDelivrance(
      boolean aDelivrer, boolean peutDelivrer, String signataire, boolean notice) {}

  @Transactional(readOnly = true)
  public EtatDelivrance etat(long demandeId) {
    DemandeResume demande = demande(demandeId);
    TypeDocument type = type(demande);
    boolean notice = registre.decretRequis(demandeId);
    // Notice : le décret doit être enregistré (titre décidé avant V55 : décret d'abord, V56).
    boolean aDelivrer =
        "droits_payes".equals(demande.statut())
            && (!notice || registre.decret(demandeId).isPresent());
    boolean autorise = utilisateurCourant.get().map(u -> autorise(u, type, notice)).orElse(false);
    return new EtatDelivrance(aDelivrer, aDelivrer && autorise, type.signataire(), notice);
  }

  /**
   * Qui délivre : le signataire du catalogue (droit « signer ») ; pour une notice, un agent du
   * profil qui porte le signataire présidentiel (droit « instruire », D4).
   */
  private static boolean autorise(UtilisateurConnecte u, TypeDocument type, boolean notice) {
    return type.signataireProfil().equals(u.profilCode())
        && u.peut(notice ? Permission.INSTRUIRE : Permission.SIGNER);
  }

  /** Nom porté par une notice et son scellé : jamais le nom d'une personne (US-02.12). */
  static final String CACHET_PLATEFORME = DelivranceRepository.CACHET_PLATEFORME;

  /**
   * Signe et délivre : DEM-008 si l'utilisateur n'est pas le signataire du catalogue, DEM-001 si la
   * demande n'est pas prête (ou déjà délivrée), DOC-004 si la signature est indisponible, SYS-003
   * si le stockage l'est.
   */
  @Transactional
  public DocumentDelivre delivrer(long demandeId) {
    UtilisateurConnecte moi = moi();
    DemandeResume demande = demande(demandeId);
    TypeDocument type = type(demande);
    boolean notice = registre.decretRequis(demandeId);
    if (!autorise(moi, type, notice)) {
      throw new ErreurMetier(CodeErreur.DEM_008, Map.of("signataire", type.signataire()));
    }
    java.util.Optional<DelivranceRepository.DecretEnregistre> decret =
        notice ? registre.decret(demandeId) : java.util.Optional.empty();
    if (notice && decret.isEmpty()) {
      throw new ErreurMetier(CodeErreur.DEM_001, Map.of("id", demandeId));
    }
    // Verrou et contrôle de la transition d'abord : une seconde délivrance s'arrête ici.
    if (registre.passerADelivree(demandeId) == 0) {
      throw new ErreurMetier(
          CodeErreur.DEM_001, Map.of("id", demandeId, "statut", demande.statut()));
    }
    String numero = registre.prochainNumero(demandeId);
    String code = registre.nouveauCode();
    DecisionFavorable decision =
        registre
            .decisionFavorable(demandeId)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DEM_001, Map.of("id", demandeId)));
    // Notice : scellée par le cachet de la plateforme, jamais au nom du Président ni de l'agent ;
    // la durée du titre court depuis la date du décret (décision prise seule, à confirmer par le
    // porteur : docs/02 §6).
    String signataireNom = notice ? CACHET_PLATEFORME : (moi.prenom() + " " + moi.nom()).strip();
    java.time.Instant delivreLe = horloge.instant();
    java.time.Instant debutValidite =
        decret
            .map(
                d ->
                    d.date()
                        .atStartOfDay(gn.gov.mines.emine.delivrance.domaine.RegleValidite.CONAKRY)
                        .toInstant())
            .orElse(delivreLe);
    java.time.LocalDate valideJusquAu =
        gn.gov.mines.emine.delivrance.domaine.RegleValidite.finDeValidite(
            debutValidite, type.dureeValiditeMois());
    byte[] pdf =
        generateur.generer(
            new ContenuDocument(
                numero,
                type.sigle(),
                type.libelleFr(),
                demande.demandeurNom(),
                demande.organisation(),
                demande.numero(),
                decision.le(),
                decision.observations(),
                type.signataire(),
                signataireNom,
                delivreLe,
                proprietes.urlVerification(code),
                code,
                valideJusquAu,
                decret.map(DelivranceRepository.DecretEnregistre::numero).orElse(null),
                decret.map(DelivranceRepository.DecretEnregistre::date).orElse(null),
                decret.map(DelivranceRepository.DecretEnregistre::copieSha256).orElse(null)));
    DocumentSigne signe;
    try {
      signe =
          signature.signer(
              pdf,
              new Signataire(
                  signataireNom,
                  (notice ? "Notice d'enregistrement du titre " : "Délivrance du document ")
                      + numero,
                  null));
    } catch (SignatureIndisponible e) {
      LOG.error("Délivrance de la demande {} impossible : {}", demandeId, e.getMessage());
      throw new ErreurMetier(CodeErreur.DOC_004, Map.of("id", demandeId));
    }
    String empreinte = sha256(signe.pdf());
    stockage.deposer(
        proprietes.compartiment(),
        DocumentDelivre.cleStockage(numero),
        signe.pdf(),
        "application/pdf");
    registre.inscrire(
        numero,
        type.id(),
        demandeId,
        moi.id(),
        signe.niveau()
            + ";certificat-sha256="
            + signe.empreinteCertificat()
            + (notice ? DelivranceRepository.MARQUE_CACHET : ""),
        signe.signeLe(),
        empreinte,
        code,
        valideJusquAu);
    return registre.parDemande(demandeId).orElseThrow();
  }

  /**
   * Annule (révoque) le document délivré de la demande (US-06.6, US-06.8) : PERM-001 si le profil
   * connecté n'en est pas le signataire, VAL-001 si le motif ne convient pas, DOC-006 s'il est déjà
   * annulé. Effet immédiat : la vérification publique affiche « NON VALIDE ».
   */
  @Transactional
  public DocumentDelivre revoquer(long demandeId, String motif) {
    // Titre attribué par décret : jamais annulé par la plateforme, seul le décret d'abrogation
    // enregistré par la CPDM le rend non valide (V1-11, US-02.12) ; la base le contrôle aussi.
    if (registre.decretRequis(demandeId)) {
      throw new ErreurMetier(CodeErreur.DOC_013, Map.of("id", demandeId));
    }
    // Seul le signataire du document l'annule (V1-11) ; la base le contrôle aussi (V35).
    if (!signalements.estSignataire(demandeId)) {
      throw new ErreurMetier(CodeErreur.PERM_001, Map.of("action", "revocation"));
    }
    String net = RegleRevocation.motifValide(motif);
    DocumentDelivre document = lire(demandeId);
    if (registre.revoquer(document.id(), net) == 0) {
      throw new ErreurMetier(CodeErreur.DOC_006, Map.of("numero", document.numero()));
    }
    LOG.info("Document {} révoqué", document.numero());
    return registre.parDemande(demandeId).orElseThrow();
  }

  /** Document délivré d'une demande visible (DEM-002 / DOC-005 sinon). */
  @Transactional(readOnly = true)
  public DocumentDelivre lire(long demandeId) {
    demande(demandeId);
    return registre
        .parDemande(demandeId)
        .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_005, Map.of("id", demandeId)));
  }

  /** « Documents délivrés » : ceux des demandes visibles du profil connecté (les siennes). */
  @Transactional(readOnly = true)
  public DelivranceRepository.PageDocuments listerVisibles(
      gn.gov.mines.emine.shared.pagination.Pagination pagination,
      String recherche,
      DelivranceRepository.Validite validite) {
    return registre.listerVisibles(pagination, recherche, validite);
  }

  /**
   * Copie du décret présidentiel remise avec la notice (US-02.12, « copie jointe ») : agents et
   * titulaire (RLS, V56), jamais la page publique. DOC-005 sans document délivré, DOC-003 sans
   * copie visible. Chaque téléchargement est tracé.
   */
  @Transactional(readOnly = true)
  public Demandes.FichierJoint copieDecret(long demandeId) {
    DocumentDelivre document = lire(demandeId);
    Demandes.FichierJoint copie = demandes.copieDecret(demandeId);
    LOG.info(
        "Copie du décret de la notice {} lue par l'utilisateur {}",
        document.numero(),
        utilisateurCourant.get().map(UtilisateurConnecte::id).orElse(null));
    return copie;
  }

  /** Nom de la copie du décret remise avec la notice, si l'utilisateur la voit. */
  @Transactional(readOnly = true)
  public java.util.Optional<String> nomCopieDecret(long demandeId) {
    return demandes.infosCopieDecret(demandeId).map(Demandes.InfosFichier::nomFichier);
  }

  /** Le titre de la demande est attribué par décret présidentiel (fiche du dépôt, US-02.12). */
  @Transactional(readOnly = true)
  public boolean parDecret(long demandeId) {
    return registre.decretRequis(demandeId);
  }

  /** Document et flux du PDF signé archivé. */
  public record Contenu(DocumentDelivre document, InputStream flux) {}

  @Transactional(readOnly = true)
  public Contenu contenu(long demandeId) {
    DocumentDelivre document = lire(demandeId);
    return new Contenu(document, stockage.lire(proprietes.compartiment(), document.cleStockage()));
  }

  static String sha256(byte[] contenu) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(contenu));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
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

  private UtilisateurConnecte moi() {
    return utilisateurCourant
        .get()
        .orElseThrow(() -> new IllegalStateException("Requête authentifiée sans compte"));
  }
}
