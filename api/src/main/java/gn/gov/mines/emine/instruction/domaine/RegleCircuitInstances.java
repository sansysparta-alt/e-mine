package gn.gov.mines.emine.instruction.domaine;

import java.util.Collection;
import java.util.List;
import java.util.Set;

/**
 * Avis des instances consultées et parapheur du Secrétaire général (US-02.13, décision L7-Q8 ;
 * réponses du porteur du projet du 02/12/2026).
 *
 * <ul>
 *   <li>les instances sans compte (Comité technique des titres, Commission nationale des Mines,
 *       Service juridique) sont requises par la fiche du dépôt ; un agent du service instructeur
 *       (CPDM ou DNM) enregistre chaque avis (sens, date, motif, copie), une fois ;
 *   <li>pour un document du Ministre ou du Président, le Secrétaire général vise le dossier quand
 *       tous les avis sont enregistrés : il le transmet au signataire ou le renvoie au service
 *       instructeur avec un motif ; le service le lui présente de nouveau ; il ne signe rien ;
 *   <li>le signataire ne décide qu'avec tous les avis et, s'il est requis, après la transmission ;
 *       un avis conforme défavorable (Comité technique) n'ouvre que le rejet motivé.
 * </ul>
 *
 * Les mêmes règles sont gardées en base (V51) ; ici, elles servent à dire à chacun ce qu'il peut
 * faire.
 */
public final class RegleCircuitInstances {

  /** Statuts où les avis des instances s'enregistrent (avant la décision). */
  public static final Set<String> STATUTS_AVIS =
      Set.of("recevable", "en_instruction", "avis_rendu");

  /** Dernière action du parapheur : transmis au signataire. */
  public static final String TRANSMISE = "transmise";

  /** Dernière action du parapheur : renvoyé au service instructeur. */
  public static final String RENVOYEE = "renvoyee";

  /** Dernière action du parapheur : présenté de nouveau par le service instructeur. */
  public static final String PRESENTEE = "presentee";

  private RegleCircuitInstances() {}

  /** Où en est le parapheur du Secrétaire général. */
  public enum EtatParapheur {
    /** Le document ne passe pas par le parapheur (Directeur national des Mines…). */
    SANS_OBJET("sans-objet"),
    /** Avis techniques ou avis des instances encore attendus. */
    EN_ATTENTE_AVIS("en-attente-avis"),
    /** Au parapheur : le Secrétaire général transmet ou renvoie. */
    AU_PARAPHEUR("au-parapheur"),
    /** Renvoyé au service instructeur, qui le présente de nouveau. */
    RENVOYE("renvoye"),
    /** Transmis au signataire, qui décide. */
    TRANSMIS("transmis");

    private final String cle;

    EtatParapheur(String cle) {
      this.cle = cle;
    }

    public String cle() {
      return cle;
    }
  }

  /** Instances requises dont l'avis n'est pas encore enregistré, dans l'ordre de la fiche. */
  public static List<String> manquantes(List<String> requises, Collection<String> enregistrees) {
    return requises.stream().filter(i -> !enregistrees.contains(i)).toList();
  }

  /**
   * L'agent peut-il enregistrer un avis maintenant ?
   *
   * @param agentInstructeur agent (droit « instruire ») du service qui instruit la fiche
   * @param dernierVisa dernière action du parapheur, {@code null} s'il n'y en a pas
   */
  public static boolean peutEnregistrer(
      String statut, boolean agentInstructeur, List<String> manquantes, String dernierVisa) {
    return agentInstructeur
        && STATUTS_AVIS.contains(statut)
        && !manquantes.isEmpty()
        && !TRANSMISE.equals(dernierVisa);
  }

  /**
   * État du parapheur.
   *
   * @param visaRequis la fiche du dépôt fait passer le dossier par le parapheur
   * @param attendDecision la demande attend la décision du signataire (avis techniques rendus)
   * @param avisComplets tous les avis des instances sont enregistrés
   */
  public static EtatParapheur parapheur(
      boolean visaRequis, boolean attendDecision, boolean avisComplets, String dernierVisa) {
    if (!visaRequis) {
      return EtatParapheur.SANS_OBJET;
    }
    if (TRANSMISE.equals(dernierVisa)) {
      return EtatParapheur.TRANSMIS;
    }
    if (RENVOYEE.equals(dernierVisa)) {
      return EtatParapheur.RENVOYE;
    }
    return attendDecision && avisComplets
        ? EtatParapheur.AU_PARAPHEUR
        : EtatParapheur.EN_ATTENTE_AVIS;
  }

  /** Le signataire peut décider : avis des instances complets et, s'il est requis, visa. */
  public static boolean pretPourLaDecision(boolean avisComplets, EtatParapheur parapheur) {
    return avisComplets
        && (parapheur == EtatParapheur.SANS_OBJET || parapheur == EtatParapheur.TRANSMIS);
  }
}
