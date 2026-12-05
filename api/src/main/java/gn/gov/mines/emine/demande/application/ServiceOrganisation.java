package gn.gov.mines.emine.demande.application;

import gn.gov.mines.emine.auth.Permission;
import gn.gov.mines.emine.auth.UtilisateurConnecte;
import gn.gov.mines.emine.auth.UtilisateurCourant;
import gn.gov.mines.emine.demande.domaine.Organisation;
import gn.gov.mines.emine.demande.domaine.Organisation.PieceOrganisation;
import gn.gov.mines.emine.demande.domaine.ReglesPieces;
import gn.gov.mines.emine.demande.infrastructure.OrganisationRepository;
import gn.gov.mines.emine.demande.infrastructure.OrganisationRepository.LigneAVerifier;
import gn.gov.mines.emine.demande.infrastructure.OrganisationRepository.Saisie;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import gn.gov.mines.emine.shared.stockage.ProprietesStockage;
import gn.gov.mines.emine.shared.stockage.StockageObjets;
import java.io.InputStream;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Organisation de l'investisseur (US-01.9, V61) : il la déclare (raison sociale, siège, capital,
 * dirigeants, actionnaires, pièces) ; la CPDM la vérifie avant qu'elle serve à un dépôt. Une
 * modification remet l'organisation à vérifier ; la plateforme ne valide rien d'elle-même.
 */
@Service
public class ServiceOrganisation {

  /** Pièce et son contenu stocké. */
  public record Contenu(PieceOrganisation piece, InputStream flux) {}

  private final OrganisationRepository organisations;
  private final StockageObjets stockage;
  private final String compartiment;
  private final UtilisateurCourant utilisateurCourant;

  public ServiceOrganisation(
      OrganisationRepository organisations,
      StockageObjets stockage,
      ProprietesStockage proprietes,
      UtilisateurCourant utilisateurCourant) {
    this.organisations = organisations;
    this.stockage = stockage;
    this.compartiment = proprietes.compartimentPieces();
    this.utilisateurCourant = utilisateurCourant;
  }

  /** L'organisation de l'utilisateur connecté, s'il en a déclaré une. */
  @Transactional(readOnly = true)
  public Optional<Organisation> mon() {
    return connecte().organisationId() == null
        ? Optional.empty()
        : organisations.lire(connecte().organisationId());
  }

  /** Déclare l'organisation, ou met à jour la sienne ; renvoie l'organisation enregistrée. */
  @Transactional
  public Organisation declarer(Saisie s) {
    UtilisateurConnecte moi = connecte();
    if (!moi.peut(Permission.DEPOSER)) {
      throw new ErreurMetier(CodeErreur.PERM_001);
    }
    Long id = organisations.organisationDe(moi.id()).orElse(null);
    if (id == null) {
      return organisations.lire(organisations.creer(moi.id(), s)).orElseThrow();
    }
    Organisation actuelle = organisations.lire(id).orElseThrow();
    boolean change = !equivalent(actuelle, s);
    organisations.modifier(id, s, change || "refusee".equals(actuelle.statutVerification()));
    return organisations.lire(id).orElseThrow();
  }

  private static boolean equivalent(Organisation o, Saisie s) {
    return java.util.Objects.equals(o.raisonSociale(), s.raisonSociale())
        && java.util.Objects.equals(o.nif(), s.nif())
        && java.util.Objects.equals(o.rccm(), s.rccm())
        && java.util.Objects.equals(o.adresse(), s.adresse())
        && java.util.Objects.equals(o.telephone(), s.telephone())
        && java.util.Objects.equals(o.email(), s.email())
        && java.util.Objects.equals(o.capitalSocial(), s.capitalSocial())
        && o.dirigeants().equals(s.dirigeants())
        && o.actionnaires().size() == s.actionnaires().size()
        && java.util.stream.IntStream.range(0, o.actionnaires().size())
            .allMatch(
                i ->
                    o.actionnaires().get(i).nom().equals(s.actionnaires().get(i).nom())
                        && o.actionnaires()
                            .get(i)
                            .nationalite()
                            .equals(s.actionnaires().get(i).nationalite())
                        && o.actionnaires()
                                .get(i)
                                .partPourcent()
                                .compareTo(s.actionnaires().get(i).partPourcent())
                            == 0);
  }

  /** Joint (ou remplace) une pièce de l'organisation : statuts, extrait RCCM, répartition. */
  @Transactional
  public PieceOrganisation ajouterPiece(String type, String nomOriginal, byte[] contenu) {
    UtilisateurConnecte moi = connecte();
    if (!moi.peut(Permission.DEPOSER) || moi.organisationId() == null) {
      throw new ErreurMetier(CodeErreur.PERM_001);
    }
    if (!Organisation.TYPES_PIECES.contains(type)) {
      throw new ErreurMetier(CodeErreur.VAL_001, Map.of("champ", "typePiece"));
    }
    if (contenu.length == 0) {
      throw new ErreurMetier(CodeErreur.DOC_001, Map.of("raison", "vide"));
    }
    if (contenu.length > ReglesPieces.TAILLE_MAX_OCTETS) {
      throw new ErreurMetier(
          CodeErreur.DOC_002, Map.of("tailleMax", ReglesPieces.TAILLE_MAX_OCTETS));
    }
    String typeMime =
        ReglesPieces.formatReconnu(contenu)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_001, Map.of()));
    String cle = "organisations/" + moi.organisationId() + "/" + UUID.randomUUID();
    stockage.deposer(compartiment, cle, contenu, typeMime);
    PieceOrganisation piece =
        organisations.ajouterPiece(
            moi.organisationId(),
            type,
            ReglesPieces.nomFichier(nomOriginal),
            typeMime,
            contenu.length,
            ReglesPieces.empreinteSha256(contenu),
            cle,
            moi.id());
    organisations.remettreAVerifier(moi.organisationId());
    return piece;
  }

  /** Retire une pièce de son organisation ; l'organisation est remise à vérifier. */
  @Transactional
  public void retirerPiece(long pieceId) {
    UtilisateurConnecte moi = connecte();
    if (!moi.peut(Permission.DEPOSER) || moi.organisationId() == null) {
      throw new ErreurMetier(CodeErreur.PERM_001);
    }
    if (!organisations.retirerPiece(moi.organisationId(), pieceId)) {
      throw new ErreurMetier(CodeErreur.DOC_003, Map.of("id", pieceId));
    }
    organisations.remettreAVerifier(moi.organisationId());
  }

  /** Pièce d'une organisation : la sienne, ou celle qu'un agent de la CPDM vérifie. */
  @Transactional(readOnly = true)
  public Contenu contenuPiece(long organisationId, long pieceId) {
    UtilisateurConnecte moi = connecte();
    if (!moi.interne() && !java.util.Objects.equals(moi.organisationId(), organisationId)) {
      throw new ErreurMetier(CodeErreur.PERM_001);
    }
    PieceOrganisation p =
        organisations
            .piece(organisationId, pieceId)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_003, Map.of("id", pieceId)));
    return new Contenu(p, stockage.lire(compartiment, p.stockageCle()));
  }

  // --- CPDM ---------------------------------------------------------------------------------

  @Transactional(readOnly = true)
  public List<LigneAVerifier> aVerifier() {
    exigerCpdm();
    return organisations.aVerifier();
  }

  @Transactional(readOnly = true)
  public Organisation lire(long id) {
    exigerCpdm();
    return organisations
        .lire(id)
        .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_003, Map.of("id", id)));
  }

  /** La CPDM vérifie l'organisation, ou la refuse avec un motif ; la base garde la décision. */
  @Transactional
  public void decider(long id, boolean verifiee, String motif) {
    exigerCpdm();
    lire(id);
    organisations.decider(id, verifiee, motif == null ? null : motif.strip());
  }

  // --- Dépôt --------------------------------------------------------------------------------

  /**
   * Éléments qui manquent pour déposer cette demande au nom de l'organisation du demandeur ; la
   * demande garde l'organisation de son dépôt (instantané).
   */
  @Transactional
  public List<String> manquesDepot(boolean capitalGuineenExige) {
    Organisation o =
        organisations.organisationDe(connecte().id()).flatMap(organisations::lire).orElse(null);
    return Organisation.manquesDepot(o, capitalGuineenExige);
  }

  /**
   * Ce qui manque, aujourd'hui, pour déposer un document de ce type au nom de l'organisation du
   * demandeur (même règle que le dépôt) : l'écran de dépôt le dit avant le clic.
   */
  @Transactional(readOnly = true)
  public List<String> manquesPourDocument(String typeDocumentCode) {
    return manquesDepot(Organisation.TYPE_CAPITAL_GUINEEN_EXIGE.equals(typeDocumentCode));
  }

  /** Fige l'organisation du demandeur dans la demande qui vient d'être déposée. */
  @Transactional
  public void figerAuDepot(long demandeId) {
    organisations
        .organisationDe(connecte().id())
        .ifPresent(orgId -> organisations.figerAuDepot(demandeId, orgId));
  }

  private void exigerCpdm() {
    UtilisateurConnecte moi = connecte();
    if (!moi.peut(Permission.INSTRUIRE) || !"GUICHET".equals(moi.profilCode())) {
      throw new ErreurMetier(CodeErreur.PERM_001);
    }
  }

  private UtilisateurConnecte connecte() {
    return utilisateurCourant.get().orElseThrow(() -> new ErreurMetier(CodeErreur.AUTH_001));
  }
}
