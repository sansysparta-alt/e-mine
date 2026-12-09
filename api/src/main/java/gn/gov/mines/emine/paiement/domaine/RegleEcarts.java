package gn.gov.mines.emine.paiement.domaine;

import java.util.List;

/**
 * Décisions possibles du Responsable fiscal sur un élément « À vérifier » (US-04.9). Une seule
 * règle, côté API : l'écran affiche les actions qu'elle renvoie et n'en recode aucune.
 *
 * <ul>
 *   <li>montant <b>supérieur</b> au montant attendu : valider le paiement (l'excédent pourra être
 *       remboursé, US-04.10) ou le rejeter ;
 *   <li>montant <b>inférieur</b> : demander le complément (US-04.12 : le paiement n'est pas rejeté,
 *       le demandeur paie le reste) ou rejeter le paiement (le demandeur paie à nouveau) ; un
 *       paiement qui est lui-même un complément peut seulement être rejeté ;
 *   <li>complément attendu dont l'<b>échéance est dépassée</b> (sans complément en cours) :
 *       rejeter, rien n'étant automatique ;
 *   <li>ligne <b>sans référence</b> reconnue, ou versement <b>tardif</b> sur une référence expirée
 *       : l'associer au paiement en cours du même montant, ou la classer ;
 *   <li><b>complément probable</b> (V68, décision du porteur du 09/12/2026) : virement portant la
 *       référence initiale d'un paiement en attente de complément. Rien d'automatique : le
 *       Responsable fiscal le <b>rattache</b> au paiement initial s'il couvre le reste attendu
 *       (paiement soldé comme pour un complément reçu ; l'excédent éventuel est proposé au
 *       remboursement, comme pour un paiement validé au montant supérieur), sinon il propose son
 *       remboursement ou le classe. Un versement inférieur au reste ne se rattache pas : aucune
 *       règle ne prévoit un second complément partiel (un complément insuffisant ne peut qu'être
 *       rejeté). Pas de rattachement non plus si une somme est déjà reçue sur le paiement du reste
 *       (à vérifier) ou si un paiement en ligne du reste est en cours chez TrésorPay ;
 *   <li><b>doublon</b> : demander son remboursement (US-04.10) ou le classer ; versement
 *       <b>tardif</b> : aussi remboursable ; <b>retour</b> bancaire : classer (avec motif) ;
 *   <li>paiement en ligne au montant divergent (sans ligne de relevé) : valider s'il a reçu au
 *       moins le montant attendu, sinon rejeter.
 * </ul>
 *
 * Rejeter, classer et demander le complément exigent un motif ; valider, associer et rembourser le
 * permettent. Toute somme reçue sans contrepartie est proposée au remboursement : l'excédent d'un
 * paiement validé, la somme reçue d'un paiement rejeté (demande créée avec la décision, validée
 * ensuite).
 */
public final class RegleEcarts {

  private RegleEcarts() {}

  /** Décision du Responsable fiscal. */
  public enum Decision {
    VALIDER("valide"),
    REJETER("rejete"),
    ASSOCIER("associe"),
    CLASSER("classe"),
    REMBOURSER("rembourse"),
    COMPLETER("complement"),
    RATTACHER("rattache");

    private final String code;

    Decision(String code) {
      this.code = code;
    }

    /** Valeur enregistrée en base ({@code ligne_releve.decision}). */
    public String code() {
      return code;
    }

    /**
     * Le motif est obligatoire (rejet ou complément communiqués au demandeur, classement sans
     * suite).
     */
    public boolean motifObligatoire() {
      return this == REJETER || this == CLASSER || this == COMPLETER;
    }

    public static java.util.Optional<Decision> depuis(String valeur) {
      for (Decision d : values()) {
        if (d.name().equalsIgnoreCase(valeur)) {
          return java.util.Optional.of(d);
        }
      }
      return java.util.Optional.empty();
    }
  }

  /**
   * Décisions possibles sur une ligne de relevé non traitée.
   *
   * @param nature résultat du rapprochement ({@code inferieur}, {@code inconnue}…)
   * @param paiementAVerifier le paiement rapproché attend la décision ({@code a_verifier})
   * @param complement le paiement rapproché est lui-même un complément (US-04.12)
   */
  public static List<Decision> pourLigne(
      String nature, boolean paiementAVerifier, boolean complement) {
    return pourLigne(nature, paiementAVerifier, complement, false);
  }

  /**
   * Décisions possibles sur une ligne de relevé non traitée, rattachement compris.
   *
   * @param rattachable ligne {@code complement} qui peut être rattachée au paiement initial ({@link
   *     #rattachable}) ; ignoré pour les autres natures
   */
  public static List<Decision> pourLigne(
      String nature, boolean paiementAVerifier, boolean complement, boolean rattachable) {
    if (nature == null) {
      return List.of();
    }
    return switch (nature) {
      case "superieur" ->
          paiementAVerifier
              ? List.of(Decision.VALIDER, Decision.REJETER)
              : List.of(Decision.CLASSER);
      case "inferieur" ->
          !paiementAVerifier
              ? List.of(Decision.CLASSER)
              : complement
                  ? List.of(Decision.REJETER)
                  : List.of(Decision.COMPLETER, Decision.REJETER);
      case "inconnue" -> List.of(Decision.ASSOCIER, Decision.CLASSER);
      case "tardif" -> List.of(Decision.ASSOCIER, Decision.REMBOURSER, Decision.CLASSER);
      case "doublon" -> List.of(Decision.REMBOURSER, Decision.CLASSER);
      case "retour" -> List.of(Decision.CLASSER);
      case "complement" ->
          rattachable
              ? List.of(Decision.RATTACHER, Decision.REMBOURSER, Decision.CLASSER)
              : List.of(Decision.REMBOURSER, Decision.CLASSER);
      default -> List.of();
    };
  }

  /**
   * Une ligne « complément probable » peut être rattachée à son paiement initial : il attend
   * toujours son complément, le versement couvre au moins le reste, et aucun paiement du reste n'a
   * déjà reçu une somme ni n'est en cours chez TrésorPay (pas de double encaissement).
   *
   * @param statutPaiement statut du paiement initial
   * @param resteGnf reste attendu du paiement initial ({@code null} s'il n'attend rien)
   * @param paiementDuResteBloquant un paiement du reste est « à vérifier » ou en cours en ligne
   */
  public static boolean rattachable(
      long montantLigneGnf, String statutPaiement, Long resteGnf, boolean paiementDuResteBloquant) {
    return "complement_attendu".equals(statutPaiement)
        && resteGnf != null
        && resteGnf > 0
        && montantLigneGnf >= resteGnf
        && !paiementDuResteBloquant;
  }

  /**
   * Décisions possibles sur un paiement « à vérifier » sans ligne de relevé (paiement en ligne au
   * montant divergent), ou sur un complément attendu dont l'échéance est dépassée.
   *
   * @param complementEchu paiement en attente de complément, échéance dépassée (US-04.12)
   * @param complement le paiement est lui-même un complément (US-04.12)
   */
  public static List<Decision> pourPaiement(
      long montantGnf, Long montantRecuGnf, boolean complementEchu, boolean complement) {
    if (complementEchu) {
      return List.of(Decision.REJETER);
    }
    if (montantRecuGnf != null && montantRecuGnf >= montantGnf) {
      return List.of(Decision.VALIDER, Decision.REJETER);
    }
    boolean recuPartiel = montantRecuGnf != null && montantRecuGnf > 0;
    return recuPartiel && !complement
        ? List.of(Decision.COMPLETER, Decision.REJETER)
        : List.of(Decision.REJETER);
  }
}
