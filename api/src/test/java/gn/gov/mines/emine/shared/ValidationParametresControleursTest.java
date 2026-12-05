package gn.gov.mines.emine.shared;

import static gn.gov.mines.emine.support.Personas.ADMIN_TECH;
import static gn.gov.mines.emine.support.Personas.DNM;
import static gn.gov.mines.emine.support.Personas.FISCAL;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.jeton;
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

/**
 * Sans {@code @Validated} de classe, une contrainte sur un paramètre de méthode (validation native
 * de Spring) donne 400 {@code VAL-001}, jamais 500 (dette L7) : un test par contrôleur.
 */
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ValidationParametresControleursTest extends TestIntegration {

  @Autowired MockMvc mvc;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  private static void val(ResultActions r) throws Exception {
    r.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VAL-001"));
  }

  @Test
  void administration() throws Exception {
    val(
        mvc.perform(
            get("/api/v1/administration/utilisateurs?profil=minuscule")
                .with(jeton(ADMIN_TECH, "ADMIN_TECH"))));
  }

  @Test
  void registres() throws Exception {
    val(mvc.perform(get("/api/v1/registres/XXX").with(jeton(DNM, "DNM"))));
  }

  @Test
  void circuitInstances() throws Exception {
    val(
        mvc.perform(
            get("/api/v1/demandes/1/avis-instances/minuscule/copie").with(jeton(DNM, "DNM"))));
  }

  @Test
  void titrePresidentiel() throws Exception {
    val(
        mvc.perform(
            get("/api/v1/demandes/1/titre-presidentiel/inconnu/copie").with(jeton(DNM, "DNM"))));
  }

  @Test
  void ecarts() throws Exception {
    val(
        mvc.perform(
            post("/api/v1/encaissements/paiements/PAY-INVALIDE/decision")
                .with(jeton(FISCAL, "FISCAL"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"decision\":\"VALIDER\"}")));
  }

  @Test
  void paiements() throws Exception {
    val(
        mvc.perform(
            get("/api/v1/paiements/PAY-INVALIDE").with(jeton(INVESTISSEUR, "INVESTISSEUR"))));
  }

  @Test
  void recus() throws Exception {
    val(
        mvc.perform(
            get("/api/v1/paiements/PAY-INVALIDE/recu").with(jeton(INVESTISSEUR, "INVESTISSEUR"))));
  }
}
