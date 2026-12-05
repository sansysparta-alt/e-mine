package gn.gov.mines.emine.auth;

import static gn.gov.mines.emine.support.Personas.SECRETAIRE_GENERAL;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.StockageEnMemoire;
import gn.gov.mines.emine.support.TestIntegration;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Lot 6-bis, R10 : intitulés officiels ; le Secrétaire général, distinct du Ministre, consulte tous
 * les dossiers sans signer ni agir sur eux.
 */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class SecretaireGeneralTest extends TestIntegration {

  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate jdbc;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  @Test
  void lesIntitulesSontOfficielsEtLesDeuxProfilsDistincts() {
    assertThat(
            jdbc.queryForObject(
                "SELECT libelle FROM profil WHERE code = 'DIRECTEUR'", String.class))
        .isEqualTo("Directeur national des Mines");
    assertThat(
            jdbc.queryForObject("SELECT libelle FROM profil WHERE code = 'MINISTRE'", String.class))
        .isEqualTo("Ministre");
    assertThat(
            jdbc.queryForList(
                "SELECT pm.code FROM profil_permission pp JOIN profil p ON p.id = pp.profil_id"
                    + " JOIN permission pm ON pm.id = pp.permission_id"
                    + " WHERE p.code = 'SECRETAIRE_GENERAL' ORDER BY pm.code",
                String.class))
        .containsExactly("CADASTRE_LECTURE", "CONSULTER", "VERIFIER", "VISER");
  }

  @Test
  void leSecretaireGeneralConsulteSansSignerNiAgir() throws Exception {
    var sg = jeton(SECRETAIRE_GENERAL, "SECRETAIRE_GENERAL");
    mvc.perform(get("/api/v1/moi").with(sg))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.profil.code").value("SECRETAIRE_GENERAL"))
        .andExpect(jsonPath("$.interne").value(true));
    mvc.perform(get("/api/v1/demandes").with(sg)).andExpect(status().isOk());
    // Sa seule file est le parapheur (US-02.13) : aucune file d'instruction ni de signature, même
    // vide. La base des tests est partagée : le nombre de dossiers au parapheur dépend des autres
    // tests, le total n'en compte aucun autre.
    mvc.perform(get("/api/v1/demandes/a-traiter").with(sg))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.groupes[*].cle", org.hamcrest.Matchers.contains("au-parapheur")))
        .andExpect(
            result -> {
              var json =
                  com.jayway.jsonpath.JsonPath.parse(result.getResponse().getContentAsString());
              assertThat(json.read("$.total", Long.class))
                  .isEqualTo(json.read("$.groupes[0].nombre", Long.class));
            });
    mvc.perform(
            post("/api/v1/demandes/1/recevabilite")
                .with(sg)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"recevable\":true,\"francaisAtteste\":true}"))
        .andExpect(status().isForbidden());
  }
}
