package gn.gov.mines.emine.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.TestIntegration;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * Lot 6 bis : un investisseur inscrit en ligne dans Keycloak obtient sa fiche e-mine à sa première
 * connexion, seulement avec l'e-mail vérifié, le seul rôle Investisseur et aucun compte existant.
 */
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class InscriptionInvestisseurTest extends TestIntegration {

  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate jdbc;

  @BeforeAll
  void personas() throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      st.execute(Files.readString(Path.of("..", "db", "seed", "01-personas.sql")));
    }
  }

  /** Jeton d'un investisseur tout juste inscrit, que chaque test modifie au besoin. */
  private static Map<String, Object> claimsInscrit(String email) {
    Map<String, Object> claims = new HashMap<>();
    claims.put("email_verified", true);
    claims.put("email", email);
    claims.put("given_name", "Mariam");
    claims.put("family_name", "Doumbouya");
    claims.put("telephone", "+224620001234");
    claims.put("locale", "fr");
    claims.put(
        "realm_access",
        Map.of("roles", List.of("default-roles-emine", "offline_access", "INVESTISSEUR")));
    return claims;
  }

  private static RequestPostProcessor jeton(String sub, Map<String, Object> claims) {
    return jwt()
        .jwt(
            j -> {
              j.subject(sub);
              claims.forEach(j::claim);
            });
  }

  private int fiches(String sub) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM emine.utilisateur WHERE keycloak_id = ?::uuid", Integer.class, sub);
  }

  private void refuse(Consumer<Map<String, Object>> modification) throws Exception {
    String sub = UUID.randomUUID().toString();
    Map<String, Object> claims = claimsInscrit(sub.substring(0, 8) + "@exemple.test");
    modification.accept(claims);
    mvc.perform(get("/api/v1/moi").with(jeton(sub, claims)))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("AUTH-003"));
    assertThat(fiches(sub)).isZero();
  }

  @Test
  void lInvestisseurInscritObtientSaFicheALaPremiereConnexion() throws Exception {
    String sub = UUID.randomUUID().toString();
    Map<String, Object> claims = claimsInscrit("m.doumbouya@exemple.test");
    mvc.perform(get("/api/v1/moi").with(jeton(sub, claims)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.prenom").value("Mariam"))
        .andExpect(jsonPath("$.nom").value("Doumbouya"))
        .andExpect(jsonPath("$.profil.code").value("INVESTISSEUR"))
        .andExpect(jsonPath("$.interne").value(false));
    // Connexion suivante : la même fiche, sans doublon.
    mvc.perform(get("/api/v1/moi").with(jeton(sub, claims))).andExpect(status().isOk());
    assertThat(fiches(sub)).isEqualTo(1);
    Map<String, Object> fiche =
        jdbc.queryForMap(
            "SELECT telephone, organisation_id, statut FROM emine.utilisateur"
                + " WHERE keycloak_id = ?::uuid",
            sub);
    assertThat(fiche.get("telephone")).isEqualTo("+224620001234");
    assertThat(fiche.get("organisation_id")).isNull();
    assertThat(fiche.get("statut")).isEqualTo("actif");
  }

  @Test
  void refusSansEmailVerifie() throws Exception {
    refuse(c -> c.put("email_verified", false));
    refuse(c -> c.remove("email_verified"));
  }

  @Test
  void refusSansLeRoleInvestisseur() throws Exception {
    refuse(c -> c.put("realm_access", Map.of("roles", List.of("default-roles-emine"))));
    refuse(c -> c.remove("realm_access"));
  }

  @Test
  void refusPourUnAutreProfil() throws Exception {
    refuse(c -> c.put("realm_access", Map.of("roles", List.of("GUICHET"))));
    refuse(c -> c.put("realm_access", Map.of("roles", List.of("INVESTISSEUR", "MINISTRE"))));
  }

  @Test
  void refusSansTelephoneGuineenNiNom() throws Exception {
    refuse(c -> c.put("telephone", "620001234"));
    refuse(c -> c.remove("telephone"));
    refuse(c -> c.put("family_name", " "));
  }

  @Test
  void refusSiLAdresseEstDejaCelleDUnCompte() throws Exception {
    refuse(c -> c.put("email", "F.Bangoura@horizon-invest.test"));
  }

  @Test
  void unCompteSuspenduNEstJamaisRecree() throws Exception {
    String sub = UUID.randomUUID().toString();
    Map<String, Object> claims = claimsInscrit("suspendu@exemple.test");
    mvc.perform(get("/api/v1/moi").with(jeton(sub, claims))).andExpect(status().isOk());
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "UPDATE emine.utilisateur SET statut = 'suspendu' WHERE keycloak_id = ?")) {
      ps.setObject(1, UUID.fromString(sub));
      ps.executeUpdate();
    }
    mvc.perform(get("/api/v1/moi").with(jeton(sub, claims)))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("AUTH-003"));
    assertThat(fiches(sub)).isEqualTo(1);
  }
}
