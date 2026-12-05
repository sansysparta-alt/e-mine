package gn.gov.mines.emine.instruction;

import static gn.gov.mines.emine.support.Personas.ADMIN_TECH;
import static gn.gov.mines.emine.support.Personas.DIRECTEUR;
import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.TestIntegration;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * US-02.16 (L7-Q7, V60) par l'API : le Directeur règle la DNM ; l'agent du guichet désigné par
 * l'administrateur règle la CPDM, avec le droit lu à la connexion ; la somme reste sous le délai
 * légal ; l'investisseur n'a aucun accès.
 */
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class DelaisInternesApiTest extends TestIntegration {

  static final String URL = "/api/v1/parametres/delais-internes";
  static final JsonMapper JSON = JsonMapper.builder().build();

  @Autowired MockMvc mvc;

  String code;
  int legal;
  long guichetId;

  @BeforeAll
  void donnees() throws Exception {
    Personas.charger();
    JsonNode d =
        JSON.readTree(
            mvc.perform(get(URL).with(jeton(DIRECTEUR, "DIRECTEUR")))
                .andReturn()
                .getResponse()
                .getContentAsString());
    JsonNode f =
        d.path("fiches")
            .valueStream()
            .filter(x -> x.path("delaiLegalJours").asInt() >= 10)
            .findFirst()
            .orElseThrow();
    code = f.path("code").asText();
    legal = f.path("delaiLegalJours").asInt();
    JsonNode agents =
        JSON.readTree(
            mvc.perform(get(URL + "/agents").with(jeton(ADMIN_TECH, "ADMIN_TECH")))
                .andReturn()
                .getResponse()
                .getContentAsString());
    guichetId = agents.get(0).path("id").asLong();
  }

  private ResultActions regler(String sub, String role, String service, int jours)
      throws Exception {
    return mvc.perform(
        post(URL)
            .with(jeton(sub, role))
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                "{\"codeFiche\":\""
                    + code
                    + "\",\"service\":\""
                    + service
                    + "\",\"jours\":"
                    + jours
                    + ",\"motif\":\"Réglage de test des délais internes\"}"));
  }

  private ResultActions droit(String action) throws Exception {
    return mvc.perform(
        post(URL + "/agents/" + guichetId + "/" + action)
            .with(jeton(ADMIN_TECH, "ADMIN_TECH"))
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"motif\":\"Agent CPDM désigné pour les délais\"}"));
  }

  @Test
  void leParcoursCompletDeLaDelegation() throws Exception {
    // Avant : le Directeur règle la DNM, mais ni lui ni l'agent ne règlent la CPDM.
    regler(DIRECTEUR, "DIRECTEUR", "DNM", legal - 1).andExpect(status().isNoContent());
    regler(DIRECTEUR, "DIRECTEUR", "CPDM", 1).andExpect(status().isForbidden());
    regler(GUICHET, "GUICHET", "CPDM", 1).andExpect(status().isForbidden());

    // L'administrateur désigne l'agent : le droit est lu à sa connexion suivante.
    droit("attribution").andExpect(status().isNoContent());
    mvc.perform(get(URL).with(jeton(GUICHET, "GUICHET")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.peutReglerCpdm").value(true))
        .andExpect(jsonPath("$.peutReglerDnm").value(false));
    // Plafond : (légal - 1) + 2 dépasse le délai légal.
    regler(GUICHET, "GUICHET", "CPDM", 2)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"));
    regler(GUICHET, "GUICHET", "CPDM", 1).andExpect(status().isNoContent());
    // Le droit attribué ne couvre pas la DNM.
    regler(GUICHET, "GUICHET", "DNM", 1).andExpect(status().isForbidden());

    // Retrait : plus de droit, et un second retrait est refusé.
    droit("retrait").andExpect(status().isNoContent());
    regler(GUICHET, "GUICHET", "CPDM", 1).andExpect(status().isForbidden());
    droit("retrait").andExpect(status().isBadRequest());

    String liste =
        mvc.perform(get(URL).with(jeton(DIRECTEUR, "DIRECTEUR")))
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(liste).contains("\"cpdmJours\":1");
  }

  @Test
  void seulLAdministrateurAttribueEtLInvestisseurNAAucunAcces() throws Exception {
    mvc.perform(
            post(URL + "/agents/" + guichetId + "/attribution")
                .with(jeton(DIRECTEUR, "DIRECTEUR"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"motif\":\"Agent CPDM désigné pour les délais\"}"))
        .andExpect(status().isForbidden());
    mvc.perform(get(URL).with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(status().isForbidden());
  }
}
