package gn.gov.mines.emine.keycloak.codeemail;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.keycloak.common.Version;

/**
 * US-01.8 : l'étape est branchée dans le flux de connexion du realm versionné, aux réglages de la
 * décision V1-10 ; le conteneur Keycloak charge le JAR et reçoit le repli global ; les textes
 * existent en français et en anglais.
 */
class ConfigurationCodeEmailTest {

  private static final Path KEYCLOAK = Path.of("..");
  private static final Path RACINE = Path.of("..", "..", "..");
  private static JsonNode realm;

  @BeforeAll
  static void lire() throws IOException {
    realm = new ObjectMapper().readTree(KEYCLOAK.resolve("realm-emine.json").toFile());
  }

  @Test
  void leFluxDeConnexionDemandeLeCodeApresLeMotDePasse() {
    String navigateur = realm.path("browserFlow").asText();
    JsonNode flux = flux(navigateur);
    List<String> etapes = new ArrayList<>();
    String sousFlux = null;
    for (JsonNode e : flux.path("authenticationExecutions")) {
      etapes.add(e.path("authenticator").asText(e.path("flowAlias").asText()));
      if (e.path("authenticatorFlow").asBoolean()) {
        sousFlux = e.path("flowAlias").asText();
      }
    }
    assertThat(etapes).contains("auth-cookie");
    assertThat(sousFlux).isNotNull();

    List<String> formulaires = new ArrayList<>();
    JsonNode code = null;
    for (JsonNode e : flux(sousFlux).path("authenticationExecutions")) {
      formulaires.add(e.path("authenticator").asText());
      if (CodeEmailAuthenticatorFactory.ID.equals(e.path("authenticator").asText())) {
        code = e;
      }
    }
    assertThat(formulaires)
        .containsExactly("auth-username-password-form", CodeEmailAuthenticatorFactory.ID);
    assertThat(code.path("requirement").asText()).isEqualTo("REQUIRED");

    JsonNode reglages = null;
    for (JsonNode c : realm.path("authenticatorConfig")) {
      if (c.path("alias").asText().equals(code.path("authenticatorConfig").asText())) {
        reglages = c.path("config");
      }
    }
    assertThat(reglages).as("réglages de l'étape").isNotNull();
    assertThat(reglages.path(ReglagesCode.CLE_VALIDITE).asText()).isEqualTo("300");
    assertThat(reglages.path(ReglagesCode.CLE_ESSAIS).asText()).isEqualTo("3");
    assertThat(ReglagesCode.depuis(texte(reglages)).essaisMax()).isEqualTo(3);
  }

  @Test
  void aucunSeSouvenirDeCetAppareil() {
    assertThat(realm.path("rememberMe").asBoolean()).isFalse();
  }

  @Test
  void echecsEtChangementsDInterrupteurTraces() {
    assertThat(realm.path("eventsEnabled").asBoolean()).isTrue();
    assertThat(realm.path("adminEventsEnabled").asBoolean()).isTrue();
    assertThat(realm.path("adminEventsDetailsEnabled").asBoolean()).isTrue();
    assertThat(realm.path("bruteForceProtected").asBoolean()).isTrue();
  }

  @Test
  void leConteneurChargeLeJarEtRecoitLeRepliGlobal() throws IOException {
    String compose = Files.readString(RACINE.resolve("compose.yaml"));
    assertThat(compose)
        .contains("quay.io/keycloak/keycloak:" + Version.VERSION + "@")
        .contains("./infra/keycloak/spi-code-email/target/providers:/opt/keycloak/providers:ro")
        .contains("DOUBLE_AUTH_ACTIVE: ${DOUBLE_AUTH_ACTIVE:-true}");
    assertThat(Files.readString(RACINE.resolve(".env.example"))).contains("DOUBLE_AUTH_ACTIVE=");
    String e2e = Files.readString(RACINE.resolve(".github/workflows/e2e.yml"));
    assertThat(e2e).contains("DOUBLE_AUTH_ACTIVE=false");
  }

  @Test
  void textesDeLaPageEtDeLEmailEnFrancaisEtEnAnglais() throws IOException {
    Path theme = KEYCLOAK.resolve(Path.of("themes", "emine"));
    assertThat(theme.resolve("login/" + CodeEmailAuthenticator.FORMULAIRE)).exists();
    assertThat(theme.resolve("email/html/" + CodeEmailAuthenticator.GABARIT_EMAIL)).exists();
    assertThat(theme.resolve("email/text/" + CodeEmailAuthenticator.GABARIT_EMAIL)).exists();
    for (String langue : List.of("fr", "en")) {
      Properties page =
          proprietes(theme.resolve("login/messages/messages_" + langue + ".properties"));
      assertThat(page.stringPropertyNames())
          .as("textes de la page du code (%s)", langue)
          .containsAll(CodeEmailAuthenticator.MESSAGES)
          .contains("emineCodeTitre", "emineCodeConsigne", "emineCodeLibelle", "emineCodeValider")
          .contains("emineCodeRenvoyer", "emineTitreOngletCode", "emineConnexionSecuriseeCode");
      Properties email =
          proprietes(theme.resolve("email/messages/messages_" + langue + ".properties"));
      assertThat(email.stringPropertyNames())
          .contains(
              CodeEmailAuthenticator.SUJET_EMAIL, "emineCodeEmailCorps", "emineCodeEmailCorpsHtml");
    }
  }

  private static Properties proprietes(Path fichier) throws IOException {
    Properties p = new Properties();
    try (Reader r = Files.newBufferedReader(fichier, StandardCharsets.UTF_8)) {
      p.load(r);
    }
    return p;
  }

  private static java.util.Map<String, String> texte(JsonNode config) {
    java.util.Map<String, String> m = new java.util.HashMap<>();
    config.properties().forEach(e -> m.put(e.getKey(), e.getValue().asText()));
    return m;
  }

  private static JsonNode flux(String alias) {
    for (JsonNode f : realm.path("authenticationFlows")) {
      if (alias.equals(f.path("alias").asText())) {
        return f;
      }
    }
    throw new AssertionError("flux absent : " + alias);
  }
}
