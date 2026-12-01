package gn.gov.mines.emine.delivrance.domaine;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * Validité d'un document délivré (US-02.14, décisions V1-12 et L7-Q6) : la fiche du dépôt fixe une
 * durée en mois ; le document est valable jusqu'au jour qui précède le même quantième, autant de
 * mois après la délivrance, à l'heure de Conakry (délivré le 01/12/2026 pour 6 mois : valable
 * jusqu'au 31/05/2027). Durée inconnue (« à confirmer ») : pas de date de fin. Une seule règle pour
 * le PDF, le registre et la vérification publique (la reprise de V47 l'applique aux documents déjà
 * délivrés).
 */
public final class RegleValidite {

  /** Les dates de validité s'entendent à l'heure de Conakry. */
  public static final ZoneId CONAKRY = ZoneId.of("Africa/Conakry");

  private RegleValidite() {}

  /** Dernier jour de validité, ou {@code null} si la durée est à confirmer. */
  public static LocalDate finDeValidite(Instant delivreLe, Integer dureeMois) {
    if (dureeMois == null) {
      return null;
    }
    return LocalDate.ofInstant(delivreLe, CONAKRY).plusMonths(dureeMois).minusDays(1);
  }

  /** Le document est-il expiré à cette date (le dernier jour de validité compte encore) ? */
  public static boolean expire(LocalDate valideJusquAu, Instant maintenant) {
    return valideJusquAu != null && LocalDate.ofInstant(maintenant, CONAKRY).isAfter(valideJusquAu);
  }
}
