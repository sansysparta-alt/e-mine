package gn.gov.mines.emine.keycloak.codeemail;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;

/**
 * Cycle de vie du code d'une tentative de connexion (US-01.8, V1-10) : émission, vérification,
 * renvoi. Le code n'est jamais conservé en clair : seule son empreinte salée (SHA-256) est notée
 * dans la session d'authentification, et la comparaison se fait à temps constant. Le code est
 * invalidé après le succès, après le dernier essai incorrect et à l'expiration.
 */
public final class CodeEmail {

  /** État du code de la session. */
  public enum Etat {
    /** Aucun code encore envoyé dans cette tentative de connexion. */
    AUCUN,
    ACTIF,
    EXPIRE,
    /** Invalidé après le dernier essai incorrect. */
    BLOQUE
  }

  /** Issue d'une vérification. */
  public enum Issue {
    SUCCES,
    /** Rien de saisi : aucun essai consommé. */
    VIDE,
    /** Pas 8 chiffres : aucun essai consommé (seul un code de 8 chiffres peut être juste). */
    FORMAT_INVALIDE,
    INCORRECT,
    BLOQUE,
    EXPIRE,
    AUCUN_CODE
  }

  /** Issue d'une vérification et essais restants sur le code actuel. */
  public record Verification(Issue issue, int essaisRestants) {}

  /** Possibilité de demander un nouveau code. */
  public enum Renvoi {
    AUTORISE,
    TROP_TOT,
    EPUISE
  }

  /** Réponse à une demande de nouveau code, avec l'attente restante si elle est trop tôt. */
  public record DemandeRenvoi(Renvoi renvoi, long secondesAAttendre) {}

  static final String PREFIXE = "emine.code-email.";
  static final String EMPREINTE = PREFIXE + "empreinte";
  static final String SEL = PREFIXE + "sel";
  static final String EXPIRE_A = PREFIXE + "expire-a";
  static final String ECHECS = PREFIXE + "echecs";
  static final String ENVOIS = PREFIXE + "envois";
  static final String DERNIER_ENVOI = PREFIXE + "dernier-envoi";
  static final String INVALIDE = PREFIXE + "invalide";
  private static final List<String> NOTES =
      List.of(EMPREINTE, SEL, EXPIRE_A, ECHECS, ENVOIS, DERNIER_ENVOI, INVALIDE);

  private static final SecureRandom ALEA_SEL = new SecureRandom();

  private final ReglagesCode reglages;
  private final NotesSession notes;
  private final Clock horloge;
  private final GenerateurCode generateur;

  public CodeEmail(
      ReglagesCode reglages, NotesSession notes, Clock horloge, GenerateurCode generateur) {
    this.reglages = reglages;
    this.notes = notes;
    this.horloge = horloge;
    this.generateur = generateur;
  }

  /** État actuel ; un code dont la validité est passée est invalidé ici. */
  public Etat etat() {
    if (entier(ENVOIS) <= 0) {
      return Etat.AUCUN;
    }
    String invalide = notes.lire(INVALIDE);
    if (Etat.EXPIRE.name().equals(invalide)) {
      return Etat.EXPIRE;
    }
    if (invalide != null || notes.lire(EMPREINTE) == null || notes.lire(SEL) == null) {
      return Etat.BLOQUE;
    }
    if (!maintenant().isBefore(Instant.ofEpochMilli(entier(EXPIRE_A)))) {
      invalider(Etat.EXPIRE);
      return Etat.EXPIRE;
    }
    return Etat.ACTIF;
  }

  /**
   * Émet un nouveau code et le renvoie en clair <strong>pour l'envoi seulement</strong> : il ne
   * doit être ni journalisé ni conservé. Le code précédent n'est plus valable.
   */
  public String emettre() {
    String code = generateur.generer();
    byte[] sel = new byte[16];
    ALEA_SEL.nextBytes(sel);
    String selTexte = Base64.getEncoder().encodeToString(sel);
    Instant maintenant = maintenant();
    notes.ecrire(SEL, selTexte);
    notes.ecrire(EMPREINTE, empreinte(selTexte, code));
    notes.ecrire(EXPIRE_A, Long.toString(maintenant.plus(reglages.validite()).toEpochMilli()));
    notes.ecrire(ECHECS, "0");
    notes.ecrire(ENVOIS, Long.toString(entier(ENVOIS) + 1));
    notes.ecrire(DERNIER_ENVOI, Long.toString(maintenant.toEpochMilli()));
    notes.effacer(INVALIDE);
    return code;
  }

  /** Un nouveau code peut-il être demandé maintenant ? */
  public DemandeRenvoi peutRenvoyer() {
    if (entier(ENVOIS) >= 1L + reglages.renvoisMax()) {
      return new DemandeRenvoi(Renvoi.EPUISE, 0);
    }
    Instant possibleA = Instant.ofEpochMilli(entier(DERNIER_ENVOI)).plus(reglages.delaiRenvoi());
    Duration attente = Duration.between(maintenant(), possibleA);
    if (attente.isPositive()) {
      long secondes = (attente.toMillis() + 999) / 1000;
      return new DemandeRenvoi(Renvoi.TROP_TOT, secondes);
    }
    return new DemandeRenvoi(Renvoi.AUTORISE, 0);
  }

  /** Vérifie le code saisi (espaces et tirets ignorés). */
  public Verification verifier(String saisie) {
    String code = saisie == null ? "" : saisie.replaceAll("[\\s\\u00a0\\u202f-]", "");
    Etat etat = etat();
    switch (etat) {
      case AUCUN -> {
        return new Verification(Issue.AUCUN_CODE, 0);
      }
      case EXPIRE -> {
        return new Verification(Issue.EXPIRE, 0);
      }
      case BLOQUE -> {
        return new Verification(Issue.BLOQUE, 0);
      }
      case ACTIF -> {
        // suite ci-dessous
      }
    }
    int restants = (int) (reglages.essaisMax() - entier(ECHECS));
    if (code.isEmpty()) {
      return new Verification(Issue.VIDE, restants);
    }
    if (!code.matches("[0-9]{" + ReglagesCode.LONGUEUR + "}")) {
      return new Verification(Issue.FORMAT_INVALIDE, restants);
    }
    if (egales(notes.lire(EMPREINTE), empreinte(notes.lire(SEL), code))) {
      terminer();
      return new Verification(Issue.SUCCES, 0);
    }
    long echecs = entier(ECHECS) + 1;
    notes.ecrire(ECHECS, Long.toString(echecs));
    if (echecs >= reglages.essaisMax()) {
      invalider(Etat.BLOQUE);
      return new Verification(Issue.BLOQUE, 0);
    }
    return new Verification(Issue.INCORRECT, (int) (reglages.essaisMax() - echecs));
  }

  /** Efface toute trace du code de la session (après le succès). */
  public void terminer() {
    NOTES.forEach(notes::effacer);
  }

  private void invalider(Etat motif) {
    notes.effacer(EMPREINTE);
    notes.effacer(SEL);
    notes.ecrire(INVALIDE, motif.name());
  }

  private Instant maintenant() {
    return horloge.instant();
  }

  /** Valeur entière d'une note ; une note absente ou illisible vaut 0. */
  private long entier(String cle) {
    String valeur = notes.lire(cle);
    if (valeur == null) {
      return 0;
    }
    try {
      return Long.parseLong(valeur);
    } catch (NumberFormatException e) {
      return 0;
    }
  }

  static String empreinte(String sel, String code) {
    try {
      MessageDigest sha = MessageDigest.getInstance("SHA-256");
      sha.update(sel.getBytes(StandardCharsets.UTF_8));
      sha.update((byte) ':');
      sha.update(code.getBytes(StandardCharsets.UTF_8));
      return Base64.getEncoder().encodeToString(sha.digest());
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 indisponible", e);
    }
  }

  /** Comparaison à temps constant des deux empreintes. */
  static boolean egales(String attendue, String calculee) {
    if (attendue == null || calculee == null) {
      return false;
    }
    return MessageDigest.isEqual(
        attendue.getBytes(StandardCharsets.US_ASCII), calculee.getBytes(StandardCharsets.US_ASCII));
  }
}
