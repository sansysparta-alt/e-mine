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
}
