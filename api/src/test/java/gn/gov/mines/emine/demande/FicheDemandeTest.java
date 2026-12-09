package gn.gov.mines.emine.demande;

import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR_2;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.DemandesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.TestIntegration;
import java.sql.SQLException;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

/**
 * US-02.2 : la fiche d'une demande déposée est celle de son dépôt (pièces, délai), même après une
 * nouvelle version du catalogue ; un brouillon suit la fiche en vigueur.
 */
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class FicheDemandeTest extends TestIntegration {

  @Autowired MockMvc mvc;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  @Test
  void uneDemandeDeposeeAvantLaMiseAJourGardeSesPiecesEtSonDelai() throws Exception {
    long arc = deposeeAvantLaMiseAJour("ARC");
    mvc.perform(get(fiche(arc)).with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(status().isOk())
        .andExpect(
            jsonPath(
                "$.piecesRequises",
                contains(
                    "Programme de travaux", "Carte de la zone", "Pièce d’identité ou statuts")))
        .andExpect(
            jsonPath(
                "$.piecesRequisesEn",
                contains(
                    "Work programme",
                    "Map of the area",
                    "Identity document or articles of association")));
    long pre = deposeeAvantLaMiseAJour("PRE");
    mvc.perform(get(fiche(pre)).with(jeton(GUICHET, "GUICHET")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.delaiJours").value(30));
  }

  @Test
  void unBrouillonSuitLaFicheEnVigueur() throws Exception {
    long id = DemandesDeTest.brouillon(INVESTISSEUR, "PRE");
    mvc.perform(get(fiche(id)).with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.delaiJours").value(45));
  }

  @Test
  void unAutreUsagerNeLitPasLaFiche() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    mvc.perform(get(fiche(id)).with(jeton(INVESTISSEUR_2, "INVESTISSEUR")))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("DEM-002"));
  }

  private static String fiche(long id) {
    return "/api/v1/demandes/" + id + "/fiche";
  }

  /** Demande rattachée à la version qui précède la mise à jour V65, comme un dépôt antérieur. */
  private static long deposeeAvantLaMiseAJour(String code) throws SQLException {
    long id = DemandesDeTest.deposee(INVESTISSEUR, code);
    try (var c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement()) {
      c.setAutoCommit(false);
      st.execute("ALTER TABLE demande DISABLE TRIGGER USER");
      st.executeUpdate(
          "UPDATE demande d SET version_document_id = a.id, delai_jours = a.delai_jours"
              + " FROM version_document n JOIN version_document a"
              + " ON a.type_document_id = n.type_document_id AND a.numero = n.numero - 1"
              + " WHERE n.type_document_id = d.type_document_id"
              + " AND n.motif LIKE 'Mise à jour du catalogue du 08/12/2026%' AND d.id = "
              + id);
      st.execute("ALTER TABLE demande ENABLE TRIGGER USER");
      c.commit();
    }
    return id;
  }
}
