package gn.gov.mines.emine.auth.infrastructure;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Inscription en ligne (lot 6 bis, décision du porteur du 28/11/2026) : seul un investisseur peut
 * créer son compte lui-même, après avoir vérifié son adresse e-mail dans Keycloak. La fiche {@code
 * utilisateur} est créée à sa première connexion, avec le profil Investisseur, si le jeton porte :
 * l'e-mail vérifié, le rôle {@code INVESTISSEUR} (rôle par défaut de l'inscription), le nom, le
 * prénom et un téléphone {@code +224} suivi de 9 chiffres. Tout autre profil est créé par
 * l'administration des comptes. L'organisation (raison sociale, NIF, RCCM…) est saisie plus tard
 * (lot 7).
 */
final class RegleInscription {

  static final String PROFIL = "INVESTISSEUR";

  /** Rôles techniques de Keycloak, portés par tout compte (rôles par défaut du realm). */
  private static final Set<String> ROLES_KEYCLOAK =
      Set.of("default-roles-emine", "offline_access", "uma_authorization");

  private static final Pattern TELEPHONE = Pattern.compile("^\\+224[0-9]{9}$");

  /** Fiche à créer pour un investisseur inscrit en ligne. */
  record NouvelInvestisseur(
      String nom, String prenom, String email, String telephone, String langue) {}

  private RegleInscription() {}

  /** Investisseur à créer, ou vide si le jeton ne remplit pas toutes les conditions. */
  static Optional<NouvelInvestisseur> admettre(Jwt jeton) {
    if (!Boolean.TRUE.equals(jeton.getClaimAsBoolean("email_verified"))
        || !estInvestisseur(jeton)) {
      return Optional.empty();
    }
    String nom = texte(jeton, "family_name");
    String prenom = texte(jeton, "given_name");
    String email = texte(jeton, "email");
    // Saisie libre des espaces à l'inscription (« +224 620 00 00 00 ») : enregistré sans espaces.
    String telephone = sansEspaces(texte(jeton, "telephone"));
    if (nom == null || prenom == null || email == null || telephone == null) {
      return Optional.empty();
    }
    if (!TELEPHONE.matcher(telephone).matches()) {
      return Optional.empty();
    }
    String langue = "en".equals(texte(jeton, "locale")) ? "en" : "fr";
    return Optional.of(new NouvelInvestisseur(nom, prenom, email, telephone, langue));
  }

  /** Nom, prénom et téléphone que l'investisseur peut modifier lui-même (page Keycloak). */
  record Identite(String nom, String prenom, String telephone) {}

  /**
   * Identité modifiable portée par le jeton d'un investisseur (lot 7, recette du lot 6-ter) : mêmes
   * règles qu'à l'inscription ; vide pour tout autre profil (agents : administration des comptes)
   * ou si une valeur manque ou est invalide. L'e-mail, identifiant, n'en fait pas partie.
   */
  static Optional<Identite> identiteModifiable(Jwt jeton) {
    if (!estInvestisseur(jeton)) {
      return Optional.empty();
    }
    String nom = texte(jeton, "family_name");
    String prenom = texte(jeton, "given_name");
    String telephone = sansEspaces(texte(jeton, "telephone"));
    if (nom == null || prenom == null || telephone == null) {
      return Optional.empty();
    }
    return TELEPHONE.matcher(telephone).matches()
        ? Optional.of(new Identite(nom, prenom, telephone))
        : Optional.empty();
  }

  private static String sansEspaces(String valeur) {
    return valeur == null ? null : valeur.replaceAll("\\s+", "");
  }

  /** Le jeton porte le rôle Investisseur et aucun autre rôle de profil (hors rôles Keycloak). */
  private static boolean estInvestisseur(Jwt jeton) {
    Object realm = jeton.getClaims().get("realm_access");
    if (!(realm instanceof Map<?, ?> acces) || !(acces.get("roles") instanceof List<?> roles)) {
      return false;
    }
    // Un compte qui porte un autre profil (agent créé dans Keycloak) n'est jamais inscrit ici.
    return roles.contains(PROFIL)
        && roles.stream().allMatch(r -> PROFIL.equals(r) || ROLES_KEYCLOAK.contains(r));
  }

  private static String texte(Jwt jeton, String claim) {
    String valeur = jeton.getClaimAsString(claim);
    return valeur == null || valeur.isBlank() ? null : valeur.strip();
  }
}
