package gn.gov.mines.emine.keycloak.codeemail;

import java.time.Duration;
import java.util.Map;
import org.jboss.logging.Logger;

/**
 * Réglages du code envoyé par e-mail (US-01.8). La longueur (8 chiffres), la validité (5 minutes)
 * et le nombre d'essais (3) sont fixés par la décision V1-10 ; le nombre de renvois et le délai
 * entre deux envois ne sont fixés par aucun texte : valeurs <strong>provisoires</strong>, réglables
 * dans la configuration de l'étape du flux de connexion (realm-emine.json, console
 * d'administration).
 *
 * @param validite durée de validité d'un code
 * @param essaisMax nombre de codes incorrects admis avant l'invalidation du code
 * @param renvoisMax nombre de nouveaux codes qu'on peut demander après le premier (provisoire)
 * @param delaiRenvoi délai minimal entre deux envois (provisoire)
 */
public record ReglagesCode(Duration validite, int essaisMax, int renvoisMax, Duration delaiRenvoi) {

  private static final Logger LOG = Logger.getLogger(ReglagesCode.class);

  /** Nombre de chiffres du code (V1-10) : non réglable. */
  public static final int LONGUEUR = 8;

  public static final String CLE_VALIDITE = "validiteSecondes";
  public static final String CLE_ESSAIS = "essaisMax";
  public static final String CLE_RENVOIS = "renvoisMax";
  public static final String CLE_DELAI_RENVOI = "delaiRenvoiSecondes";

  /** Valeurs de la décision V1-10 ; renvois et délai provisoires. */
  public static final ReglagesCode PAR_DEFAUT =
      new ReglagesCode(Duration.ofMinutes(5), 3, 3, Duration.ofSeconds(30));

  public ReglagesCode {
    if (validite == null || validite.isNegative() || validite.isZero()) {
      throw new IllegalArgumentException("validité du code non positive");
    }
    if (essaisMax < 1 || renvoisMax < 0) {
      throw new IllegalArgumentException("nombre d'essais ou de renvois invalide");
    }
    if (delaiRenvoi == null || delaiRenvoi.isNegative()) {
      throw new IllegalArgumentException("délai entre deux envois négatif");
    }
  }

  /**
   * Lit la configuration de l'étape ; une valeur absente ou illisible prend la valeur par défaut
   * (jamais une valeur plus permissive que la décision V1-10).
   */
  public static ReglagesCode depuis(Map<String, String> config) {
    if (config == null) {
      return PAR_DEFAUT;
    }
    return new ReglagesCode(
        Duration.ofSeconds(entier(config, CLE_VALIDITE, (int) PAR_DEFAUT.validite.toSeconds(), 1)),
        entier(config, CLE_ESSAIS, PAR_DEFAUT.essaisMax, 1),
        entier(config, CLE_RENVOIS, PAR_DEFAUT.renvoisMax, 0),
        Duration.ofSeconds(
            entier(config, CLE_DELAI_RENVOI, (int) PAR_DEFAUT.delaiRenvoi.toSeconds(), 0)));
  }

  private static int entier(Map<String, String> config, String cle, int defaut, int minimum) {
    String valeur = config.get(cle);
    if (valeur == null || valeur.isBlank()) {
      return defaut;
    }
    try {
      int lu = Integer.parseInt(valeur.trim());
      if (lu >= minimum) {
        return lu;
      }
    } catch (NumberFormatException e) {
      // valeur par défaut ci-dessous
    }
    LOG.warnf("Réglage %s invalide (%s) : valeur par défaut %d", cle, valeur, defaut);
    return defaut;
  }

  /** Validité exprimée en minutes entières, pour les textes (« valable 5 minutes »). */
  public long validiteMinutes() {
    return Math.max(1, (validite.toSeconds() + 59) / 60);
  }
}
