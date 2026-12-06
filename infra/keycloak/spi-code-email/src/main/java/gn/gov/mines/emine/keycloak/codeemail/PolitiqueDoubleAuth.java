package gn.gov.mines.emine.keycloak.codeemail;

import java.util.Collection;

/**
 * Qui doit saisir un code (US-01.8, décision V1-10) : <strong>profils internes seulement</strong>.
 *
 * <p>Rien n'est codé en dur ici : chaque profil (rôle du realm) porte deux attributs, versionnés
 * dans {@code infra/keycloak/realm-emine.json} et réglables par l'administrateur dans la console
 * Keycloak (changement tracé par les événements d'administration) :
 *
 * <ul>
 *   <li>{@value #ATTRIBUT_INTERNE} : {@code true} pour un profil interne, {@code false} pour un
 *       usager du site (même valeur que {@code profil.est_interne}, vérifié par un test) ;
 *   <li>{@value #ATTRIBUT_DOUBLE_AUTH} : l'interrupteur du profil.
 * </ul>
 *
 * <p>Un compte est concerné s'il a au moins un profil interne dont l'interrupteur est à {@code
 * true}, et aucun profil d'usager : un usager du site n'a jamais de code à saisir, même si un
 * interrupteur est mis par erreur sur son profil. Le repli global ({@value #VARIABLE_REPLI}={@code
 * false}, variable du conteneur Keycloak) coupe la double authentification pour tous.
 */
public final class PolitiqueDoubleAuth {

  public static final String ATTRIBUT_DOUBLE_AUTH = "emine.double-auth";
  public static final String ATTRIBUT_INTERNE = "emine.interne";
  public static final String VARIABLE_REPLI = "DOUBLE_AUTH_ACTIVE";

  /**
   * Attributs d'un profil attribué directement au compte (valeurs brutes, éventuellement nulles).
   */
  public record Profil(String nom, String interne, String doubleAuth) {}

  private final boolean activeGlobale;

  public PolitiqueDoubleAuth(boolean activeGlobale) {
    this.activeGlobale = activeGlobale;
  }

  /**
   * Lecture du repli global : seule la valeur {@code false} (casse et espaces ignorés) coupe la
   * double authentification ; toute autre valeur, ou l'absence de variable, la laisse active.
   */
  public static boolean activeGlobale(String valeurVariable) {
    return valeurVariable == null || !"false".equalsIgnoreCase(valeurVariable.trim());
  }

  public boolean activeGlobale() {
    return activeGlobale;
  }

  /** Le compte qui a ces profils directs doit-il saisir un code ? */
  public boolean concerne(Collection<Profil> profilsDirects) {
    if (!activeGlobale || profilsDirects == null) {
      return false;
    }
    boolean usager = profilsDirects.stream().anyMatch(p -> vaut(p.interne(), "false"));
    if (usager) {
      return false;
    }
    return profilsDirects.stream()
        .anyMatch(p -> vaut(p.interne(), "true") && vaut(p.doubleAuth(), "true"));
  }

  private static boolean vaut(String valeur, String attendu) {
    return valeur != null && attendu.equalsIgnoreCase(valeur.trim());
  }

  /**
   * Adresse affichée sur la page du code : deux premiers caractères, puis la fin masquée, domaine
   * conservé (« a.•••@e-mine.test »).
   */
  public static String masquer(String email) {
    if (email == null) {
      return "•••";
    }
    int arobase = email.indexOf('@');
    if (arobase <= 0) {
      return "•••";
    }
    String local = email.substring(0, arobase);
    String visible = local.length() <= 2 ? local.substring(0, 1) : local.substring(0, 2);
    return visible + "•••" + email.substring(arobase);
  }
}
