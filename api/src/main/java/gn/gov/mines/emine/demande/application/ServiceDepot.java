package gn.gov.mines.emine.demande.application;

import gn.gov.mines.emine.catalogue.Catalogue;
import gn.gov.mines.emine.catalogue.TypeDocument;
import gn.gov.mines.emine.demande.domaine.DemandeDetail;
import gn.gov.mines.emine.demande.domaine.Piece;
import gn.gov.mines.emine.demande.domaine.RegleDepot;
import gn.gov.mines.emine.demande.infrastructure.DemandeRepository;
import gn.gov.mines.emine.demande.infrastructure.PieceRepository;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Dépôt d'une demande (US-03.4) : contrôle des conditions (RegleDepot), passage au statut {@code
 * deposee} ; la base attribue le numéro {@code DEM-AAAA-NNNNNN} (D3, V5) et historise le statut. Le
 * paiement des frais est créé quand le demandeur choisit son moyen de paiement (sprint J3).
 */
@Service
public class ServiceDepot {

  /** Code technique du permis d'exploitation semi-industrielle (PESI, V44) : capital guinéen. */
  static final String CAPITAL_GUINEEN_EXIGE = "PSI";

  private final DemandeRepository demandes;
  private final PieceRepository pieces;
  private final Catalogue catalogue;
  private final ServiceOrganisation organisation;

  public ServiceDepot(
      DemandeRepository demandes,
      PieceRepository pieces,
      Catalogue catalogue,
      ServiceOrganisation organisation) {
    this.organisation = organisation;
    this.demandes = demandes;
    this.pieces = pieces;
    this.catalogue = catalogue;
  }

  @Transactional
  public DemandeDetail deposer(long id, boolean declarationAcceptee) {
    DemandeDetail demande =
        demandes.lire(id).orElseThrow(() -> new ErreurMetier(CodeErreur.DEM_002, Map.of("id", id)));
    if (!demande.estBrouillon()) {
      throw new ErreurMetier(CodeErreur.DEM_003, Map.of("id", id));
    }
    TypeDocument type =
        catalogue
            .trouverActif(demande.typeDocumentCode())
            .orElseThrow(
                () ->
                    new ErreurMetier(
                        CodeErreur.DEM_005, Map.of("code", demande.typeDocumentCode())));
    List<String> piecesManquantes =
        RegleDepot.piecesManquantes(
            type.piecesRequises(), pieces.lister(id).stream().map(Piece::typePiece).toList());
    List<String> manques =
        new ArrayList<>(RegleDepot.manques(declarationAcceptee, piecesManquantes));
    // Organisation vérifiée par la CPDM ; capital 100 % guinéen à prouver pour le PESI (L7-Q11).
    manques.addAll(
        organisation.manquesDepot(CAPITAL_GUINEEN_EXIGE.equals(demande.typeDocumentCode())));
    if (!manques.isEmpty()) {
      throw new ErreurMetier(
          CodeErreur.DEM_004, Map.of("manques", manques, "piecesManquantes", piecesManquantes));
    }
    if (demandes.deposer(id) == 0) {
      throw new ErreurMetier(CodeErreur.DEM_003, Map.of("id", id));
    }
    organisation.figerAuDepot(id);
    return demandes.lire(id).orElseThrow();
  }
}
