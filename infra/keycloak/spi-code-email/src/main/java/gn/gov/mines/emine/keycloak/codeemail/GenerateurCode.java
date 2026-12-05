package gn.gov.mines.emine.keycloak.codeemail;

import java.security.SecureRandom;
import java.util.Locale;
import java.util.random.RandomGenerator;

/**
 * Code de 8 chiffres tiré par {@link SecureRandom}, zéros de tête compris (00000000 à 99999999).
 */
public final class GenerateurCode {

  private static final int BORNE = 100_000_000;

  private final RandomGenerator alea;

  public GenerateurCode() {
    this(new SecureRandom());
  }

  /** Source d'aléa injectée pour les tests seulement. */
  GenerateurCode(RandomGenerator alea) {
    this.alea = alea;
  }

  public String generer() {
    return String.format(Locale.ROOT, "%0" + ReglagesCode.LONGUEUR + "d", alea.nextInt(BORNE));
  }
}
