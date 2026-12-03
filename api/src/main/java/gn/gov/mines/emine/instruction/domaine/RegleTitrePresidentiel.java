package gn.gov.mines.emine.instruction.domaine;

import java.util.Optional;

/**
 * Circuit d'un titre attribué par décret présidentiel (PEI, PESI, CM ; décret D/2014/012, décisions
 * L7 et réponses du porteur du 02/12/2026). Après les avis des instances et la transmission du
 * Secrétaire général :
 *
 * <ol>
 *   <li>la CPDM enregistre la délibération du Conseil des ministres (projet adopté ou non) ;
 *   <li>projet adopté : elle enregistre le décret présidentiel, qui fait la décision favorable ;
 *       projet non adopté, ou avis conforme défavorable : seul le rejet motivé est possible ;
 *   <li>droits payés, elle délivre la notice d'enregistrement du titre ;
 *   <li>la notice n'est jamais annulée par la plateforme : seul le décret d'abrogation enregistré
 *       la rend non valide.
 * </ol>
 *
 * Aucune décision automatique : chaque étape est un acte humain enregistré et tracé.
 */
public final class RegleTitrePresidentiel {

  private RegleTitrePresidentiel() {}

  /**
   * Actions possibles pour l'agent connecté.
   *
   * @param conseil enregistrer la délibération du Conseil des ministres
   * @param decret enregistrer le décret présidentiel
   * @param rejet prononcer le rejet motivé (projet non adopté, ou avis conforme défavorable)
   * @param abrogation enregistrer le décret d'abrogation de la notice délivrée
   */
  public record Actions(boolean conseil, boolean decret, boolean rejet, boolean abrogation) {

    public static final Actions AUCUNE = new Actions(false, false, false, false);
  }

  /**
   * @param agent l'agent connecté porte le signataire au catalogue et a le droit d'instruire
   * @param pretPourDecision décision attendue, avis enregistrés, dossier transmis par le SG
   * @param avisConformeDefavorable un avis conforme est défavorable (Comité technique des titres)
   * @param noticeValide une notice délivrée est encore valide
   */
  public static Actions actions(
      boolean agent,
      boolean pretPourDecision,
      boolean avisConformeDefavorable,
      Optional<ActePresidentiel> conseil,
      Optional<ActePresidentiel> decret,
      Optional<ActePresidentiel> abrogation,
      boolean noticeValide) {
    return actions(
        agent,
        pretPourDecision,
        avisConformeDefavorable,
        conseil,
        decret,
        abrogation,
        noticeValide,
        false);
  }

  /**
   * Même règle, avec la régularisation d'un titre décidé avant V55 ({@code aRegulariser} : décision
   * favorable rendue, rien de délivré, pas de décret) : seul l'enregistrement du décret est ouvert,
   * avant la notice (V56).
   */
  public static Actions actions(
      boolean agent,
      boolean pretPourDecision,
      boolean avisConformeDefavorable,
      Optional<ActePresidentiel> conseil,
      Optional<ActePresidentiel> decret,
      Optional<ActePresidentiel> abrogation,
      boolean noticeValide,
      boolean aRegulariser) {
    if (!agent) {
      return Actions.AUCUNE;
    }
    boolean avantDecret = pretPourDecision && decret.isEmpty();
    boolean adopte = conseil.map(c -> Boolean.TRUE.equals(c.adopte())).orElse(false);
    boolean nonAdopte = conseil.map(c -> Boolean.FALSE.equals(c.adopte())).orElse(false);
    return new Actions(
        avantDecret && conseil.isEmpty() && !avisConformeDefavorable,
        (avantDecret && adopte && !avisConformeDefavorable) || (aRegulariser && decret.isEmpty()),
        avantDecret && (nonAdopte || avisConformeDefavorable),
        noticeValide && decret.isPresent() && abrogation.isEmpty());
  }

  /**
   * Observation de la décision favorable : le décret qui la porte et son auteur, le signataire du
   * catalogue (D4).
   */
  public static String observationDecret(
      String numero, java.time.LocalDate date, String signataire) {
    return "Décret n° "
        + numero
        + " du "
        + date.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))
        + " ("
        + signataire
        + ").";
  }
}
