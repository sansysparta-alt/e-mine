package gn.gov.mines.emine.paiement.api;

import gn.gov.mines.emine.paiement.domaine.Paiement;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;

/**
 * Paiement exposé par l'API (montants en GNF entiers, dates UTC).
 *
 * @param objet {@code FRAIS_DOSSIER}, {@code DROITS}, {@code FORMATION} ou {@code ATTESTATION}
 * @param moyen {@code TRESORPAY} ou {@code VIREMENT}
 * @param statut statut de la base ({@code initie}, {@code en_attente}, {@code paye}…)
 * @param virementDeclareLe virement déclaré effectué par le demandeur (US-04.7), sinon {@code null}
 * @param justificatif un justificatif de virement est joint
 * @param motifRejet motif d'un paiement rejeté par le Responsable fiscal (US-04.9)
 * @param justificatifFichier nom et format du justificatif, pour un paiement lu seul ; {@code null}
 *     sinon
 * @param remboursements remboursements de ce paiement, pour un paiement lu seul (US-04.10)
 * @param coordonnees compte à créditer, pour un virement lu seul ({@code GET
 *     /paiements/{reference}}) ; {@code null} sinon
 * @param complementDe référence du paiement initial dont ce paiement règle le reste (US-04.12)
 * @param resteAPayerGnf reste à payer d'un paiement en attente de complément (US-04.12)
 * @param motifComplement motif de la demande de complément (US-04.12)
 * @param complementEcheance échéance indicative du complément (US-04.12)
 * @param solde paiement initial soldé par un complément (lot 6-bis) : somme reçue d'abord,
 *     référence et moyen du complément ; {@code null} sinon
 * @param plafondRemboursement plafond de remboursement de la demande, pour un paiement payé lu seul
 *     par un agent (lot 6-bis) ; {@code null} sinon
 */
record PaiementDto(
    String reference,
    long demandeId,
    String objet,
    String moyen,
    long montantGnf,
    String statut,
    @Schema(nullable = true) Instant dateExpiration,
    @Schema(nullable = true) Long montantRecuGnf,
    @Schema(nullable = true) Instant datePaiement,
    @Schema(nullable = true) String recuNumero,
    Instant creeLe,
    @Schema(nullable = true) Instant virementDeclareLe,
    boolean justificatif,
    @Schema(nullable = true) String motifRejet,
    @Schema(nullable = true) FichierDto justificatifFichier,
    @Schema(nullable = true) java.util.List<RemboursementPaiementDto> remboursements,
    @Schema(nullable = true) CoordonneesVirementDto coordonnees,
    @Schema(nullable = true) String complementDe,
    @Schema(nullable = true) Long resteAPayerGnf,
    @Schema(nullable = true) String motifComplement,
    @Schema(nullable = true) Instant complementEcheance,
    @Schema(nullable = true) SoldePaiementDto solde,
    @Schema(nullable = true) PlafondRemboursementDto plafondRemboursement) {

  /**
   * Paiement initial soldé par un complément : « 4 000 000 GNF reçus · soldé par PAY-… ».
   *
   * @param recuAvantComplementGnf somme reçue par ce paiement avant le complément
   * @param complementReference référence du complément qui a soldé le paiement
   * @param complementMoyen moyen du complément ({@code TRESORPAY} ou {@code VIREMENT})
   * @param complementGnf montant du complément
   */
  record SoldePaiementDto(
      long recuAvantComplementGnf,
      String complementReference,
      String complementMoyen,
      long complementGnf) {}

  /**
   * Plafond de remboursement d'une demande, tous paiements confondus (lot 6-bis).
   *
   * @param recuGnf somme reçue sur la demande
   * @param engageGnf déjà proposé, validé ou remboursé
   * @param restantGnf ce qui peut encore être proposé
   */
  record PlafondRemboursementDto(long recuGnf, long engageGnf, long restantGnf) {}

  /**
   * Remboursement d'un paiement, tel que le demandeur le suit.
   *
   * @param statut {@code demande}, {@code valide}, {@code execute} ou {@code refuse}
   */
  record RemboursementPaiementDto(
      String numero,
      String statut,
      long montantGnf,
      Instant demandeLe,
      @Schema(nullable = true) Instant executeLe,
      @Schema(nullable = true) String referenceOrdre,
      @Schema(nullable = true) String motifRefus) {}

  /** Fichier joint : nom et format (PDF, JPG ou PNG). */
  record FichierDto(String nomFichier, String typeMime) {}

  /** Compte à créditer par virement (valeurs de la configuration, fictives en démonstration). */
  record CoordonneesVirementDto(String beneficiaire, String banque, String iban, String bic) {}

  static PaiementDto depuis(Paiement p, String complementDe) {
    return depuis(p, complementDe, null, null, null, null, null);
  }

  static PaiementDto depuis(
      Paiement p,
      String complementDe,
      FichierDto justificatifFichier,
      java.util.List<RemboursementPaiementDto> remboursements,
      CoordonneesVirementDto coordonnees,
      SoldePaiementDto solde,
      PlafondRemboursementDto plafondRemboursement) {
    return new PaiementDto(
        p.reference(),
        p.demandeId(),
        p.objet().getLiteral(),
        p.moyen().getLiteral(),
        p.montantGnf(),
        p.statut().getLiteral(),
        p.dateExpiration(),
        p.montantRecuGnf(),
        p.datePaiement(),
        p.recuNumero(),
        p.creeLe(),
        p.virementDeclareLe(),
        p.justificatifPieceId() != null,
        p.motifRejet(),
        justificatifFichier,
        remboursements,
        p.moyen() == gn.gov.mines.emine.shared.jooq.enums.MoyenPaiement.VIREMENT
            ? coordonnees
            : null,
        complementDe,
        p.resteAPayerGnf(),
        p.motifComplement(),
        p.complementEcheance(),
        solde,
        plafondRemboursement);
  }
}
