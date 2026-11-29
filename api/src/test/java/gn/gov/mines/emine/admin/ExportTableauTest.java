package gn.gov.mines.emine.admin;

import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.StockageEnMemoire;
import gn.gov.mines.emine.support.TestIntegration;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** Lot 6-bis, R8 : export PDF des listes des agents. */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ExportTableauTest extends TestIntegration {

  @Autowired MockMvc mvc;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  private static final String TABLEAU =
      """
      {"titre":"Demandes","filtres":"Vue : À examiner","colonnes":["Demande","Montant"],
       "lignes":[["DEM-2026-000016","4 500 000 GNF"],["DEM-2026-000017","−15 000 GNF"]]}
      """;

  @Test
  void unAgentExporteSaListeEnPdfAvecTitreFiltresEtAuteur() throws Exception {
    byte[] pdf =
        mvc.perform(
                post("/api/v1/exports/tableau.pdf")
                    .with(jeton(GUICHET, "GUICHET"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(TABLEAU))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.APPLICATION_PDF))
            .andReturn()
            .getResponse()
            .getContentAsByteArray();
    try (var document = Loader.loadPDF(pdf)) {
      String texte = new PDFTextStripper().getText(document);
      assertThat(texte)
          .contains("Demandes", "Vue : À examiner", "2 éléments", "DEM-2026-000016")
          .contains("4 500 000 GNF", "-15 000 GNF", "exporté le");
    }
  }

  @Test
  void unUsagerNExportePasEtUnTableauIncoherentEstRefuse() throws Exception {
    mvc.perform(
            post("/api/v1/exports/tableau.pdf")
                .with(jeton(INVESTISSEUR, "INVESTISSEUR"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(TABLEAU))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("PERM-001"));
    mvc.perform(
            post("/api/v1/exports/tableau.pdf")
                .with(jeton(GUICHET, "GUICHET"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"titre\":\"Demandes\",\"colonnes\":[\"A\",\"B\"],\"lignes\":[[\"x\"]]}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"));
  }

  private static final String RAPPORT =
      """
      {"titre":"Tableau de bord","filtres":"Période : Ce mois-ci","sections":[
        {"titre":"Chiffres de la période","colonnes":["Indicateur","Valeur"],
         "lignes":[["Documents délivrés","3"],["Encaissements","25 000 000 GNF"]]},
        {"titre":"Évolution des 12 derniers mois","colonnes":["Mois","Déposées","Délivrées"],
         "lignes":[["novembre 2026","4","3"]]}]}
      """;

  @Test
  void leTableauDeBordSExporteEnUnPdfAPlusieursSections() throws Exception {
    byte[] pdf =
        mvc.perform(
                post("/api/v1/exports/rapport.pdf")
                    .with(jeton(GUICHET, "GUICHET"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(RAPPORT))
            .andExpect(status().isOk())
            .andExpect(content().contentType(MediaType.APPLICATION_PDF))
            .andReturn()
            .getResponse()
            .getContentAsByteArray();
    try (var document = Loader.loadPDF(pdf)) {
      String texte = new PDFTextStripper().getText(document);
      assertThat(texte)
          .contains("Tableau de bord", "Période : Ce mois-ci", "Chiffres de la période")
          .contains("Évolution des 12 derniers mois", "novembre 2026", "25 000 000 GNF");
    }
  }

  @Test
  void leRapportEstRefuseAUnUsagerEtAUneSectionIncomplete() throws Exception {
    mvc.perform(
            post("/api/v1/exports/rapport.pdf")
                .with(jeton(INVESTISSEUR, "INVESTISSEUR"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(RAPPORT))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("PERM-001"));
    mvc.perform(
            post("/api/v1/exports/rapport.pdf")
                .with(jeton(GUICHET, "GUICHET"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(RAPPORT.replace("[\"novembre 2026\",\"4\",\"3\"]", "[\"novembre 2026\"]")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"));
  }

  private static final String RAPPORT_GRAPHIQUE =
      """
      {"titre":"Monitoring report — This month","langue":"en","sections":[
        {"titre":"Last 12 months","colonnes":["Month","Requests submitted"],
         "lignes":[["October 2026","12"],["November 2026","16"]],
         "graphique":{"etiquettes":["October 2026","November 2026"],
           "series":[{"nom":"Requests submitted","valeurs":[12,16],"libelles":["12","16"]}]}}]}
      """;

  @Test
  void leRapportPorteLEnTeteOfficielDansSaLangueEtSesGraphiques() throws Exception {
    byte[] pdf =
        mvc.perform(
                post("/api/v1/exports/rapport.pdf")
                    .with(jeton(GUICHET, "GUICHET"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(RAPPORT_GRAPHIQUE))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsByteArray();
    try (var document = Loader.loadPDF(pdf)) {
      String texte = new PDFTextStripper().getText(document);
      assertThat(texte)
          .containsIgnoringCase("Republic of Guinea")
          .contains("Ministry of Mines and Geology", "Monitoring report — This month")
          .contains("Requests submitted", "exported on");
    }
    // Une valeur manquante dans une série : refusé (une valeur par étiquette).
    mvc.perform(
            post("/api/v1/exports/rapport.pdf")
                .with(jeton(GUICHET, "GUICHET"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(RAPPORT_GRAPHIQUE.replace("\"valeurs\":[12,16]", "\"valeurs\":[12]")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"));
  }
}
