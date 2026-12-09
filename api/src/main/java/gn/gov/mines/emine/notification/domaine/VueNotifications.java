package gn.gov.mines.emine.notification.domaine;

import java.util.Arrays;
import java.util.Optional;

/**
 * Vues du centre de notifications (US-07.8) : « À faire » et « Pour information » sont exclusives
 * et leur somme est « Toutes » ; aucune notification n'est perdue.
 */
public enum VueNotifications {
  /** Toutes les notifications. */
  TOUTES(""),
  /** Une action est encore attendue du destinataire (nombre de la pastille de la cloche). */
  A_FAIRE("a-faire"),
  /** Le reste : message à titre d'information, ou action déjà faite. */
  INFORMATION("information");

  private final String cle;

  VueNotifications(String cle) {
    this.cle = cle;
  }

  /** Vue d'une clé publique ; sans clé, toutes ; vide si la clé est inconnue. */
  public static Optional<VueNotifications> depuis(String cle) {
    if (cle == null || cle.isBlank()) {
      return Optional.of(TOUTES);
    }
    return Arrays.stream(values()).filter(v -> v.cle.equals(cle)).findFirst();
  }
}
