package gn.gov.mines.emine.shared.export;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

/**
 * Rapport de pilotage (lot 6-ter) : en-tête officiel, graphiques en barres dessinés en HTML et
 * chiffres alignés à droite (charte I1, D1).
 */
class GenerateurTableauPdfTest {

  private final GenerateurTableauPdf generateur = new GenerateurTableauPdf();

  @Test
  void lesColonnesDeChiffresSontReconnuesEtAligneesADroite() {
    List<String> colonnes = List.of("Document", "En cours", "Encaissements", "Délai", "Taux");
    List<List<String>> lignes =
        List.of(
            List.of("Permis d’exploitation industrielle", "8", "185 000 000 GNF", "1,1 j", "100 %"),
            List.of("Carte d'orpailleur", "12", "0 GNF", "—", "—"));
    // « — » (aucune valeur) n'empêche pas une colonne d'être numérique : seules les cellules
    // chiffrées comptent ; le nom du document reste à gauche.
    assertThat(GenerateurTableauPdf.colonnesNumeriques(colonnes, lignes))
        .containsExactlyInAnyOrder(1, 2, 3, 4);
  }

  @Test
  void lesBarresSontProportionnellesALaPlusGrandeValeur() {
    var lignes =
        GenerateurTableauPdf.lignesGraphique(
            new GenerateurTableauPdf.Graphique(
                List.of("oct. 2026", "nov. 2026"),
                List.of(
                    new GenerateurTableauPdf.Serie(
                        "Demandes déposées", List.of(10L, 20L), List.of("10", "20")),
                    new GenerateurTableauPdf.Serie(
                        "Documents délivrés", List.of(0L, 5L), List.of("0", "5")))));
    assertThat(lignes.get(1).barres().get(0).largeur()).isEqualTo("82.0%");
    assertThat(lignes.get(0).barres().get(0).largeur()).isEqualTo("41.0%");
    assertThat(lignes.get(0).barres().get(1).largeur()).isEqualTo("0.0%");
    assertThat(lignes.get(1).barres().get(1).couleur()).isEqualTo("#a8841a");
  }

  @Test
  void leRapportPorteLEnTeteOfficielLeTitreEtLeGraphique() throws Exception {
    byte[] pdf =
        generateur.generer(
            new GenerateurTableauPdf.Rapport(
                "Rapport de pilotage — Ce mois-ci",
                null,
                List.of(
                    new GenerateurTableauPdf.Section(
                        "Évolution des 12 derniers mois",
                        List.of("Mois", "Demandes déposées"),
                        List.of(List.of("nov. 2026", "16")),
                        new GenerateurTableauPdf.Graphique(
                            List.of("nov. 2026"),
                            List.of(
                                new GenerateurTableauPdf.Serie(
                                    "Demandes déposées", List.of(16L), List.of("16 demandes")))))),
                false),
            "Ibrahima Soumah",
            Instant.parse("2026-11-29T10:00:00Z"));
    try (var document = Loader.loadPDF(pdf)) {
      String texte = new PDFTextStripper().getText(document);
      assertThat(texte)
          .containsIgnoringCase("République de Guinée")
          .contains("Travail – Justice – Solidarité")
          .contains("Ministère des Mines et de la Géologie")
          .contains("Rapport de pilotage — Ce mois-ci")
          .contains("16 demandes")
          .contains("exporté le 29/11/2026 à 10:00 par Ibrahima Soumah");
    }
  }

  @Test
  void lesBarresVerticalesOntUneHauteurProportionnelleEtVisible() {
    var lignes =
        GenerateurTableauPdf.lignesGraphique(
            new GenerateurTableauPdf.Graphique(
                List.of("oct.", "nov."),
                List.of(
                    new GenerateurTableauPdf.Serie(
                        "Encaissements", List.of(60L, 1L), List.of("60 M GNF", "1 M GNF"))),
                true));
    assertThat(lignes.get(0).barres().get(0).hauteur()).isEqualTo("120px");
    // Petite valeur : 2 px au moins, pour rester visible.
    assertThat(lignes.get(1).barres().get(0).hauteur()).isEqualTo("2px");
  }

  @Test
  void lesTableauxDetaillesPassentEnAnnexeApresLesGraphiques() throws Exception {
    // Lot 7 (recette du lot 6-ter, constat 12) : graphiques dans le corps, tableaux en annexe.
    var mois = List.of("oct.", "nov.");
    var encaissements =
        new GenerateurTableauPdf.Graphique(
            mois,
            List.of(
                new GenerateurTableauPdf.Serie(
                    "Encaissements", List.of(60L, 45L), List.of("60 M GNF", "45 M GNF"))),
            true);
    byte[] pdf =
        generateur.generer(
            new GenerateurTableauPdf.Rapport(
                "Rapport de pilotage — Année en cours",
                null,
                List.of(
                    new GenerateurTableauPdf.Section(
                        "Détail mensuel",
                        List.of("Mois", "Encaissements"),
                        List.of(
                            List.of("oct.", "60 000 000 GNF"), List.of("nov.", "45 000 000 GNF")),
                        null,
                        true),
                    new GenerateurTableauPdf.Section(
                        "Encaissements des 12 derniers mois", List.of(), List.of(), encaissements)),
                false),
            "Ibrahima Soumah",
            Instant.parse("2026-11-29T10:00:00Z"));
    try (var document = Loader.loadPDF(pdf)) {
      String texte = new PDFTextStripper().getText(document);
      int graphique = texte.indexOf("Encaissements des 12 derniers mois");
      int annexe = texte.indexOf("Annexe — tableaux détaillés");
      int detail = texte.indexOf("Détail mensuel");
      assertThat(graphique).isNotNegative();
      assertThat(annexe).isGreaterThan(graphique);
      assertThat(detail).isGreaterThan(annexe);
      assertThat(texte).contains("60 M GNF").contains("60 000 000 GNF");
      // Annexe sur une nouvelle page.
      assertThat(document.getNumberOfPages()).isGreaterThanOrEqualTo(2);
    }
  }
}
