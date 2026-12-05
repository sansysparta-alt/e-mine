package gn.gov.mines.emine.delivrance;

import static gn.gov.mines.emine.support.Personas.DIRECTEUR;
import static gn.gov.mines.emine.support.Personas.DNM;
import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR_2;
import static gn.gov.mines.emine.support.Personas.SECRETAIRE_GENERAL;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.DemandesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.TestIntegration;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/**
 * US-02.16 (V58) : chaque dépôt est porté au registre du service de sa fiche, numéroté par la base
 * dans l'ordre et jamais modifié ; le service consulte son registre, le Secrétaire général les deux
 * ; le demandeur télécharge le récépissé de son dépôt, personne d'autre hors des agents.
 */
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RegistresTest extends TestIntegration {

  @Autowired MockMvc mvc;

  long cpdm;
  long dnm;
  String numeroCpdm;

  @BeforeAll
  void donnees() throws Exception {
    Personas.charger();
    cpdm = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    dnm = DemandesDeTest.deposee(INVESTISSEUR, "AEA");
    numeroCpdm = sql("SELECT numero FROM demande WHERE id = " + cpdm);
  }

  @Test
  void leDepotEstPorteAuRegistreDuServiceDeSaFicheAuNomDuSecretariatCentral() throws Exception {
    assertThat(
            sql(
                "SELECT registre || '|' || coalesce(au_nom_de, '') FROM registre_entree"
                    + " WHERE nature = 'depot' AND demande_id = "
                    + cpdm))
        .isEqualTo("CPDM|Secrétariat central");
    assertThat(
            sql(
                "SELECT registre || '|' || coalesce(au_nom_de, '') FROM registre_entree"
                    + " WHERE nature = 'depot' AND demande_id = "
                    + dnm))
        .isEqualTo("DNM|");
  }

  @Test
  void uneLigneDuRegistreNeSeModifieJamais() {
    assertThatThrownBy(
            () ->
                sql(
                    "UPDATE registre_entree SET au_nom_de = 'x' WHERE demande_id = "
                        + cpdm
                        + " RETURNING id"))
        .isInstanceOf(SQLException.class);
  }

  @Test
  void chaqueServiceConsulteSonRegistreEtLeSecretaireGeneralLesDeux() throws Exception {
    mvc.perform(get("/api/v1/registres").with(jeton(GUICHET, "GUICHET")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$").value(contains("CPDM")));
    mvc.perform(get("/api/v1/registres").with(jeton(DIRECTEUR, "DIRECTEUR")))
        .andExpect(jsonPath("$").value(contains("DNM")));
    mvc.perform(get("/api/v1/registres").with(jeton(SECRETAIRE_GENERAL, "SECRETAIRE_GENERAL")))
        .andExpect(jsonPath("$").value(contains("CPDM", "DNM")));
    mvc.perform(get("/api/v1/registres").with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(jsonPath("$.length()").value(0));

    mvc.perform(
            get("/api/v1/registres/CPDM")
                .param("recherche", numeroCpdm)
                .with(jeton(GUICHET, "GUICHET")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.total").value(1))
        .andExpect(jsonPath("$.elements[0].nature").value("depot"))
        .andExpect(jsonPath("$.elements[0].demandeNumero").value(numeroCpdm))
        .andExpect(jsonPath("$.elements[0].reference").value(startsWith("CPDM 20")))
        .andExpect(jsonPath("$.elements[0].auNomDe").value("Secrétariat central"));
    mvc.perform(get("/api/v1/registres/CPDM").with(jeton(DNM, "DNM")))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("PERM-001"));
    mvc.perform(get("/api/v1/registres/DNM").with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(status().isForbidden());
  }

  @Test
  void lesNumerosDOrdreSuiventLOrdreDesDepots() throws Exception {
    long suivant = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    assertThat(Integer.parseInt(sql(ordre(suivant))) - Integer.parseInt(sql(ordre(cpdm))))
        .isPositive();
  }

  @Test
  void leDemandeurTelechargeLeRecepisseDeSonDepotEtPersonneDAutre() throws Exception {
    byte[] pdf =
        mvc.perform(
                get("/api/v1/demandes/" + cpdm + "/recepisse")
                    .with(jeton(INVESTISSEUR, "INVESTISSEUR")))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.APPLICATION_PDF))
            .andReturn()
            .getResponse()
            .getContentAsByteArray();
    assertThat(new String(pdf, 0, 5)).isEqualTo("%PDF-");
    mvc.perform(get("/api/v1/demandes/" + cpdm + "/recepisse").with(jeton(GUICHET, "GUICHET")))
        .andExpect(status().isOk());
    mvc.perform(
            get("/api/v1/demandes/" + cpdm + "/recepisse")
                .with(jeton(INVESTISSEUR_2, "INVESTISSEUR")))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("DEM-002"));
    long brouillon = DemandesDeTest.brouillon(INVESTISSEUR, "PRE");
    mvc.perform(
            get("/api/v1/demandes/" + brouillon + "/recepisse")
                .with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(status().isNotFound());
  }

  private static String ordre(long demande) {
    return "SELECT numero_ordre::text FROM registre_entree WHERE nature = 'depot' AND demande_id = "
        + demande;
  }

  private static String sql(String requete) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement s = c.createStatement();
        ResultSet rs = s.executeQuery(requete)) {
      return rs.next() ? rs.getString(1) : null;
    }
  }
}
