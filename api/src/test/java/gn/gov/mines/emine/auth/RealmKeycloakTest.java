package gn.gov.mines.emine.auth;

import static org.assertj.core.api.Assertions.assertThat;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.TestIntegration;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * US-01.1 : le realm versionné (infra/keycloak/realm-emine.json) respecte les règles du cahier des
 * charges, ne contient aucun secret, et ses personas correspondent au seed de la base.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RealmKeycloakTest extends TestIntegration {

  private static final Path REALM = Path.of("..", "infra", "keycloak", "realm-emine.json");
  private static final Path SEED = Path.of("..", "db", "seed", "01-personas.sql");

  /** Rôles techniques de Keycloak, qui ne sont pas des profils e-mine. */
  private static final Set<String> ROLES_KEYCLOAK =
      Set.of("default-roles-emine", "offline_access", "uma_authorization");

  @Autowired JdbcTemplate jdbc;
  private JsonNode realm;

  @BeforeAll
  void lire() throws IOException {
    realm = JsonMapper.builder().build().readTree(Files.readString(REALM));
  }

  @Test
  void lesRolesSontLesCodesDesDixSeptProfils() {
    List<String> roles = new ArrayList<>();
    realm
        .path("roles")
        .path("realm")
        .forEach(
            r -> {
              if (!ROLES_KEYCLOAK.contains(r.path("name").asString())) {
                roles.add(r.path("name").asString());
              }
            });
    List<String> profils = jdbc.queryForList("SELECT code FROM profil", String.class);
    assertThat(profils).hasSize(17);
    assertThat(roles).containsExactlyInAnyOrderElementsOf(profils);
  }

  @Test
  void laPageDeConnexionUtiliseLeThemeEmine() throws IOException {
    assertThat(realm.path("loginTheme").asString()).isEqualTo("emine");
    Path theme = Path.of("..", "infra", "keycloak", "themes", "emine", "login");
    assertThat(Files.readString(theme.resolve("theme.properties")))
        .contains("parent=keycloak", "css/emine.css");
    String css = Files.readString(theme.resolve("resources/css/emine.css"));
    assertThat(css)
        .contains("--emine-royal: #0b3a8f")
        .doesNotContain("http://", "https://", "@import");
    assertThat(theme.resolve("messages/messages_fr.properties")).exists();
    assertThat(theme.resolve("messages/messages_en.properties")).exists();
  }

  @Test
  void politiqueDeMotDePasseDouzeCaracteresMajusculeChiffreSymbole() {
    String politique = realm.path("passwordPolicy").asString();
    assertThat(politique).contains("length(12)", "upperCase(1)", "digits(1)", "specialChars(1)");
  }

  @Test
  void blocageQuinzeMinutesApresCinqEchecs() {
    assertThat(realm.path("bruteForceProtected").asBoolean()).isTrue();
    assertThat(realm.path("failureFactor").asInt()).isEqualTo(5);
    assertThat(realm.path("waitIncrementSeconds").asInt()).isEqualTo(900);
    assertThat(realm.path("maxFailureWaitSeconds").asInt()).isEqualTo(900);
    assertThat(realm.path("permanentLockout").asBoolean()).isFalse();
  }

  @Test
  void aucunSecretDansLeFichierVersionne() {
    realm
        .path("users")
        .forEach(
            u ->
                u.path("credentials")
                    .forEach(
                        c -> assertThat(c.path("value").asString()).isEqualTo("${DEMO_PASSWORD}")));
    realm
        .path("clients")
        .forEach(
            c -> {
              if (!c.path("publicClient").asBoolean()) {
                assertThat(c.path("secret").asString()).startsWith("${").endsWith("}");
              }
            });
  }

  @Test
  void clientApplicationEnAuthorizationCodeAvecPkce() {
    JsonNode app = client("emine-app");
    assertThat(app.path("standardFlowEnabled").asBoolean()).isTrue();
    assertThat(app.path("implicitFlowEnabled").asBoolean()).isFalse();
    assertThat(app.path("directAccessGrantsEnabled").asBoolean()).isFalse();
    assertThat(app.path("attributes").path("pkce.code.challenge.method").asString())
        .isEqualTo("S256");
  }

  @Test
  void lesPersonasDuRealmSontLiesAuSeedAvecLeBonProfil() throws IOException, SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      st.execute(Files.readString(SEED));
      st.execute(Files.readString(SEED)); // idempotent
    }
    List<JsonNode> personas = new ArrayList<>();
    realm.path("users").forEach(personas::add);
    assertThat(personas).hasSizeGreaterThanOrEqualTo(5);

    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT p.code, u.email, u.telephone FROM utilisateur u JOIN profil p ON p.id = u.profil_id"
                    + " WHERE u.keycloak_id = ?")) {
      for (JsonNode u : personas) {
        ps.setObject(1, UUID.fromString(u.path("id").asString()));
        ResultSet rs = ps.executeQuery();
        assertThat(rs.next()).as("persona %s présent en base", u.path("email")).isTrue();
        assertThat(rs.getString(1)).isEqualTo(u.path("realmRoles").get(0).asString());
        assertThat(rs.getString(2)).isEqualTo(u.path("email").asString()).endsWith(".test");
        assertThat(rs.getString(3))
            .as("téléphone du persona %s identique au seed", u.path("email"))
            .isEqualTo(u.path("attributes").path("telephone").get(0).asString());
        assertThat(rs.next()).isFalse();
      }
    }
  }

  @Test
  void lInscriptionEstOuverteAuSeulInvestisseurAvecVerificationDeLEmail() {
    assertThat(realm.path("registrationAllowed").asBoolean()).isTrue();
    assertThat(realm.path("verifyEmail").asBoolean()).isTrue();
    // Lot 6-ter : l'e-mail sert d'identifiant à l'inscription ; la connexion garde « Identifiant
    // ou e-mail » pour les agents (thème, login.ftl).
    assertThat(realm.path("registrationEmailAsUsername").asBoolean()).isTrue();
    assertThat(realm.path("loginWithEmailAllowed").asBoolean()).isTrue();
    // Lien de vérification de l'e-mail valable 24 heures (et non 5 minutes).
    assertThat(
            realm
                .path("attributes")
                .path("actionTokenGeneratedByUserLifespan.verify-email")
                .asString())
        .isEqualTo("86400");
    // Conditions d'utilisation et confidentialité acceptées à l'inscription (case vérifiée).
    boolean conditions = false;
    for (JsonNode flux : realm.path("authenticationFlows")) {
      for (JsonNode e : flux.path("authenticationExecutions")) {
        conditions |=
            "registration-terms-and-conditions".equals(e.path("authenticator").asString())
                && "REQUIRED".equals(e.path("requirement").asString());
      }
    }
    assertThat(conditions).as("case des conditions obligatoire").isTrue();
    String parDefaut = realm.path("defaultRole").path("name").asString();
    List<String> composites = new ArrayList<>();
    realm
        .path("roles")
        .path("realm")
        .forEach(
            r -> {
              if (parDefaut.equals(r.path("name").asString())) {
                r.path("composites").path("realm").forEach(c -> composites.add(c.asString()));
              }
            });
    List<String> profils = jdbc.queryForList("SELECT code FROM profil", String.class);
    assertThat(composites.stream().filter(profils::contains)).containsExactly("INVESTISSEUR");
  }

  @Test
  void leTelephoneEstObligatoireAuFormatGuineenEtTransmisDansLeJeton() {
    String config =
        realm
            .path("components")
            .path("org.keycloak.userprofile.UserProfileProvider")
            .get(0)
            .path("config")
            .path("kc.user.profile.config")
            .get(0)
            .asString();
    JsonNode telephone = null;
    for (JsonNode a : JsonMapper.builder().build().readTree(config).path("attributes")) {
      if ("telephone".equals(a.path("name").asString())) {
        telephone = a;
      }
    }
    assertThat(telephone).as("attribut telephone du profil utilisateur").isNotNull();
    assertThat(telephone.path("validations").path("pattern").path("pattern").asString())
        .isEqualTo("^\\+224( ?[0-9]){9}$");
    assertThat(telephone.path("required").path("roles").get(0).asString()).isEqualTo("user");
    assertThat(client("emine-app").path("protocolMappers").findValuesAsString("claim.name"))
        .contains("telephone");
  }

  @Test
  void lInvestisseurModifieNomPrenomEtTelephoneMaisPasSonEmail() {
    // Lot 7 (recette du lot 6-ter, constat 3) : page Keycloak « Mettre à jour mon profil ».
    String config =
        realm
            .path("components")
            .path("org.keycloak.userprofile.UserProfileProvider")
            .get(0)
            .path("config")
            .path("kc.user.profile.config")
            .get(0)
            .asString();
    for (JsonNode a : JsonMapper.builder().build().readTree(config).path("attributes")) {
      String nom = a.path("name").asString();
      if (List.of("firstName", "lastName", "telephone").contains(nom)) {
        List<String> edit = new ArrayList<>();
        a.path("permissions").path("edit").forEach(e -> edit.add(e.asString()));
        assertThat(edit).as("%s modifiable par l'usager", nom).contains("user");
      }
    }
    // L'e-mail est l'identifiant et l'identifiant n'est pas modifiable : Keycloak affiche l'e-mail
    // en lecture seule sur la page de mise à jour du profil (il reste saisi à l'inscription).
    assertThat(realm.path("registrationEmailAsUsername").asBoolean()).isTrue();
    assertThat(realm.path("editUsernameAllowed").asBoolean()).isFalse();
    // Action « Update Profile » : jamais désactivée (sinon Keycloak ignore kc_action) ; aucune
    // action « Update Email » activée.
    for (JsonNode action : realm.path("requiredActions")) {
      String alias = action.path("alias").asString();
      if ("UPDATE_PROFILE".equals(alias)) {
        assertThat(action.path("enabled").asBoolean()).isTrue();
      }
      if ("UPDATE_EMAIL".equals(alias)) {
        assertThat(action.path("enabled").asBoolean()).isFalse();
      }
    }
  }

  private JsonNode client(String clientId) {
    for (JsonNode c : realm.path("clients")) {
      if (clientId.equals(c.path("clientId").asString())) {
        return c;
      }
    }
    throw new AssertionError("client absent : " + clientId);
  }
}
