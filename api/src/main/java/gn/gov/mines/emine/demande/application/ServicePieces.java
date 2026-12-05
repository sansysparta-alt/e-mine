package gn.gov.mines.emine.demande.application;

import gn.gov.mines.emine.auth.UtilisateurCourant;
import gn.gov.mines.emine.demande.domaine.DemandeDetail;
import gn.gov.mines.emine.demande.domaine.Piece;
import gn.gov.mines.emine.demande.domaine.ReglesPieces;
import gn.gov.mines.emine.demande.infrastructure.DemandeRepository;
import gn.gov.mines.emine.demande.infrastructure.PieceRepository;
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
 * Pièces jointes d'une demande (US-03.2) : ajout tant que la demande est un brouillon, ou pendant
 * un complément demandé par un agent (US-05.2 : seules les pièces ajoutées depuis la demande de
 * complément peuvent alors être retirées), contrôle du format (signature du fichier) et de la
 * taille, empreinte SHA-256, stockage MinIO. Pas d'analyse antivirus en V1 ({@code antivirus_ok}
 * reste vide, ClamAV au plan complet).
 */
@Service
public class ServicePieces {

  private final DemandeRepository demandes;
  private final PieceRepository pieces;
  private final StockageObjets stockage;
  private final String compartiment;
  private final UtilisateurCourant utilisateurCourant;

  public ServicePieces(
      DemandeRepository demandes,
      PieceRepository pieces,
      StockageObjets stockage,
      ProprietesStockage proprietes,
      UtilisateurCourant utilisateurCourant) {
    this.demandes = demandes;
    this.pieces = pieces;
    this.stockage = stockage;
    this.compartiment = proprietes.compartimentPieces();
    this.utilisateurCourant = utilisateurCourant;
  }

  @Transactional
  public Piece ajouter(long demandeId, String typePiece, String nomOriginal, byte[] contenu) {
    modifiable(demandeId);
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
    String cle = "demandes/" + demandeId + "/" + UUID.randomUUID();
    stockage.deposer(compartiment, cle, contenu, typeMime);
    long moi =
        utilisateurCourant
            .get()
            .orElseThrow(() -> new IllegalStateException("Requête authentifiée sans compte"))
            .id();
    return pieces.ajouter(
        demandeId,
        typePiece.strip(),
        ReglesPieces.nomFichier(nomOriginal),
        typeMime,
        contenu.length,
        ReglesPieces.empreinteSha256(contenu),
        cle,
        moi);
  }

  /**
   * Justificatif d'un virement (US-04.7) : PDF, JPG ou PNG de 5 Mo au plus, sur une demande déposée
   * et visible (RLS). Il n'entre pas dans les pièces du dossier ; le module paiement le rattache au
   * paiement.
   */
  @Transactional
  public Piece ajouterJustificatifVirement(long demandeId, String nomOriginal, byte[] contenu) {
    DemandeDetail demande = visible(demandeId);
    if (demande.estBrouillon()) {
      throw new ErreurMetier(CodeErreur.DEM_003, Map.of("id", demandeId));
    }
    if (contenu.length == 0) {
      throw new ErreurMetier(CodeErreur.DOC_001, Map.of("raison", "vide"));
    }
    if (contenu.length > Piece.TAILLE_MAX_JUSTIFICATIF) {
      throw new ErreurMetier(
          CodeErreur.DOC_011, Map.of("tailleMax", Piece.TAILLE_MAX_JUSTIFICATIF));
    }
    String typeMime =
        ReglesPieces.formatReconnu(contenu)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_001, Map.of()));
    String cle = "demandes/" + demandeId + "/virements/" + UUID.randomUUID();
    stockage.deposer(compartiment, cle, contenu, typeMime);
    long moi =
        utilisateurCourant
            .get()
            .orElseThrow(() -> new IllegalStateException("Requête authentifiée sans compte"))
            .id();
    return pieces.ajouter(
        demandeId,
        Piece.JUSTIFICATIF_VIREMENT,
        ReglesPieces.nomFichier(nomOriginal),
        typeMime,
        contenu.length,
        ReglesPieces.empreinteSha256(contenu),
        cle,
        moi);
  }

  /**
   * Copie de l'avis d'une instance consultée (US-02.13) : PDF, JPG ou PNG de 10 Mo au plus, sur une
   * demande visible, par un profil interne (PERM-001 sinon). Pièce interne (V51), jamais visible du
   * demandeur ni listée parmi les pièces du dossier.
   */
  @Transactional
  public Piece ajouterCopieAvis(long demandeId, String nomOriginal, byte[] contenu) {
    var moi =
        utilisateurCourant
            .get()
            .orElseThrow(() -> new IllegalStateException("Requête authentifiée sans compte"));
    if (!moi.interne()) {
      throw new ErreurMetier(CodeErreur.PERM_001, Map.of());
    }
    visible(demandeId);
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
    String cle = "demandes/" + demandeId + "/avis-instances/" + UUID.randomUUID();
    stockage.deposer(compartiment, cle, contenu, typeMime);
    return pieces.ajouterCopieAvis(
        demandeId,
        ReglesPieces.nomFichier(nomOriginal),
        typeMime,
        contenu.length,
        ReglesPieces.empreinteSha256(contenu),
        cle,
        moi.id());
  }

  /** Copie de l'avis d'une instance et flux de son contenu ; l'appelant ferme le flux. */
  @Transactional(readOnly = true)
  public Contenu contenuCopieAvis(long demandeId, long pieceId) {
    Piece piece =
        pieces
            .lireCopieAvis(demandeId, pieceId)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_003, Map.of("id", pieceId)));
    return new Contenu(piece, stockage.lire(compartiment, piece.stockageCle()));
  }

  /** Copie du décret remise avec la notice (US-02.12), sans son contenu ; vide sinon. */
  @Transactional(readOnly = true)
  public Optional<Piece> copieDecret(long demandeId) {
    return pieces.lireCopieDecret(demandeId);
  }

  /** Copie du décret remise avec la notice et flux de son contenu ; l'appelant ferme le flux. */
  @Transactional(readOnly = true)
  public Contenu contenuCopieDecret(long demandeId) {
    Piece piece =
        pieces
            .lireCopieDecret(demandeId)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_003, Map.of("id", demandeId)));
    return new Contenu(piece, stockage.lire(compartiment, piece.stockageCle()));
  }

  /** Justificatif d'un virement et flux de son contenu ; l'appelant ferme le flux. */
  @Transactional(readOnly = true)
  public Contenu contenuJustificatif(long demandeId, long pieceId) {
    Piece piece =
        pieces
            .lireJustificatif(demandeId, pieceId)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_003, Map.of("id", pieceId)));
    return new Contenu(piece, stockage.lire(compartiment, piece.stockageCle()));
  }

  @Transactional(readOnly = true)
  public List<Piece> lister(long demandeId) {
    visible(demandeId);
    return pieces.lister(demandeId);
  }

  /** Pièce et flux de son contenu ; l'appelant ferme le flux. */
  @Transactional(readOnly = true)
  public Contenu contenu(long demandeId, long pieceId) {
    Piece piece = piece(demandeId, pieceId);
    return new Contenu(piece, stockage.lire(compartiment, piece.stockageCle()));
  }

  @Transactional
  public void retirer(long demandeId, long pieceId) {
    DemandeDetail demande = modifiable(demandeId);
    int retirees =
        demande.estBrouillon()
            ? pieces.retirer(demandeId, pieceId)
            : pieces.retirerPendantComplement(demandeId, pieceId);
    if (retirees == 0) {
      throw new ErreurMetier(CodeErreur.DOC_003, Map.of("id", pieceId));
    }
  }

  /** Pièce et son contenu stocké. */
  public record Contenu(Piece piece, InputStream flux) {}

  private Piece piece(long demandeId, long pieceId) {
    return pieces
        .lire(demandeId, pieceId)
        .orElseThrow(() -> new ErreurMetier(CodeErreur.DOC_003, Map.of("id", pieceId)));
  }

  private DemandeDetail visible(long demandeId) {
    return demandes
        .lire(demandeId)
        .orElseThrow(() -> new ErreurMetier(CodeErreur.DEM_002, Map.of("id", demandeId)));
  }

  /** Brouillon, ou complément demandé : les pièces se modifient (DEM-003 sinon). */
  private DemandeDetail modifiable(long demandeId) {
    DemandeDetail demande = visible(demandeId);
    if (!demande.estBrouillon() && !"complement_requis".equals(demande.statut())) {
      throw new ErreurMetier(CodeErreur.DEM_003, Map.of("id", demandeId));
    }
    return demande;
  }
}
