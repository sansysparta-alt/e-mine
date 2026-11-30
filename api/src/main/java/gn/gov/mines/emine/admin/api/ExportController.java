package gn.gov.mines.emine.admin.api;

import gn.gov.mines.emine.auth.UtilisateurCourant;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import gn.gov.mines.emine.shared.export.GenerateurTableauPdf;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Export PDF des listes des agents (socle, lot 6-bis R8) : l'écran envoie le tableau tel qu'il
 * l'affiche (libellés, montants, dates déjà mis en forme), relu par l'API sous les droits de
 * l'agent ; l'API le met en page avec la date et l'auteur. Réservé aux profils internes.
 */
@RestController
@Tag(name = "Administration")
class ExportController {

  private final GenerateurTableauPdf generateur;
  private final UtilisateurCourant utilisateurCourant;
  private final Clock horloge;

  ExportController(
      GenerateurTableauPdf generateur, UtilisateurCourant utilisateurCourant, Clock horloge) {
    this.generateur = generateur;
    this.utilisateurCourant = utilisateurCourant;
    this.horloge = horloge;
  }

  @PostMapping(path = "/api/v1/exports/tableau.pdf", produces = MediaType.APPLICATION_PDF_VALUE)
  @Operation(
      operationId = "exporterTableauPdf",
      summary = "Export PDF d'une liste d'agent : titre, filtres, colonnes et lignes affichés")
  ResponseEntity<byte[]> exporter(@Valid @RequestBody ExportTableauDto corps) {
    var moi = utilisateurCourant.get().orElseThrow(() -> new ErreurMetier(CodeErreur.AUTH_001));
    if (!moi.interne()) {
      throw new ErreurMetier(CodeErreur.PERM_001, Map.of("action", "export"));
    }
    verifier(corps.colonnes(), corps.lignes());
    byte[] pdf =
        generateur.generer(
            new GenerateurTableauPdf.Tableau(
                corps.titre(), corps.filtres(), corps.colonnes(), corps.lignes()),
            moi.prenom() + " " + moi.nom(),
            horloge.instant());
    return ResponseEntity.ok()
        .contentType(MediaType.APPLICATION_PDF)
        .cacheControl(CacheControl.noStore())
        .body(pdf);
  }

  @PostMapping(path = "/api/v1/exports/rapport.pdf", produces = MediaType.APPLICATION_PDF_VALUE)
  @Operation(
      operationId = "exporterRapportPdf",
      summary =
          "Export PDF d'un écran en plusieurs tableaux titrés (tableau de bord) : titre, période,"
              + " sections affichées")
  ResponseEntity<byte[]> exporterRapport(@Valid @RequestBody ExportRapportDto corps) {
    var moi = utilisateurCourant.get().orElseThrow(() -> new ErreurMetier(CodeErreur.AUTH_001));
    if (!moi.interne()) {
      throw new ErreurMetier(CodeErreur.PERM_001, Map.of("action", "export"));
    }
    for (SectionExportDto s : corps.sections()) {
      // Section sans tableau (lot 7) : seulement si elle porte un graphique.
      if (s.colonnes().isEmpty() && s.graphique() == null) {
        throw new ErreurMetier(
            CodeErreur.VAL_001,
            Map.of("champ", "colonnes", "message", "Un tableau ou un graphique par section."));
      }
      verifier(s.colonnes(), s.lignes());
      verifier(s.graphique());
    }
    byte[] pdf =
        generateur.generer(
            new GenerateurTableauPdf.Rapport(
                corps.titre(),
                corps.filtres(),
                corps.sections().stream()
                    .map(
                        s ->
                            new GenerateurTableauPdf.Section(
                                s.titre(),
                                s.colonnes(),
                                s.lignes(),
                                s.graphique() == null
                                    ? null
                                    : new GenerateurTableauPdf.Graphique(
                                        s.graphique().etiquettes(),
                                        s.graphique().series().stream()
                                            .map(
                                                se ->
                                                    new GenerateurTableauPdf.Serie(
                                                        se.nom(), se.valeurs(), se.libelles()))
                                            .toList(),
                                        Boolean.TRUE.equals(s.graphique().vertical())),
                                Boolean.TRUE.equals(s.annexe())))
                    .toList(),
                "en".equals(corps.langue())),
            moi.prenom() + " " + moi.nom(),
            horloge.instant());
    return ResponseEntity.ok()
        .contentType(MediaType.APPLICATION_PDF)
        .cacheControl(CacheControl.noStore())
        .body(pdf);
  }

  /** Graphique : une valeur et un libellé par étiquette, pour chaque série. */
  private static void verifier(GraphiqueExportDto g) {
    if (g == null) {
      return;
    }
    int n = g.etiquettes().size();
    if (g.series().stream().anyMatch(s -> s.valeurs().size() != n || s.libelles().size() != n)) {
      throw new ErreurMetier(
          CodeErreur.VAL_001,
          Map.of("champ", "graphique", "message", "Une valeur par étiquette et par série."));
    }
  }

  /** Mêmes contrôles que pour une liste : lignes complètes, cellules bornées. */
  private static void verifier(List<String> colonnes, List<List<String>> lignes) {
    if (lignes.stream().anyMatch(l -> l.size() != colonnes.size())) {
      throw new ErreurMetier(
          CodeErreur.VAL_001, Map.of("champ", "lignes", "message", "Nombre de cellules inégal."));
    }
    if (lignes.stream()
        .flatMap(List::stream)
        .anyMatch(c -> c != null && c.length() > GenerateurTableauPdf.CELLULE_MAX)) {
      throw new ErreurMetier(
          CodeErreur.VAL_001, Map.of("champ", "lignes", "message", "Cellule trop longue."));
    }
  }

  /**
   * Écran exporté en plusieurs tableaux.
   *
   * @param filtres période ou filtres, en clair ({@code null} : aucun)
   */
  record ExportRapportDto(
      @NotBlank @Size(max = 200) String titre,
      @Size(max = 500) String filtres,
      @NotNull @Size(min = 1, max = 10) List<@Valid SectionExportDto> sections,
      @Pattern(regexp = "fr|en") String langue) {}

  /**
   * Tableau titré d'un rapport.
   *
   * @param colonnes vide : section réduite à son graphique (lot 7)
   * @param graphique barres affichées avant le tableau ({@code null} : aucune)
   * @param annexe tableau détaillé placé en annexe, après les autres sections (lot 7)
   */
  record SectionExportDto(
      @NotBlank @Size(max = 200) String titre,
      @NotNull @Size(max = GenerateurTableauPdf.COLONNES_MAX)
          List<@Size(max = 100) String> colonnes,
      @NotNull @Size(max = GenerateurTableauPdf.LIGNES_MAX) List<List<String>> lignes,
      @Valid GraphiqueExportDto graphique,
      Boolean annexe) {}

  /**
   * Graphique en barres d'une section : une étiquette par barre (ou par colonne), une barre par
   * série.
   *
   * @param vertical barres verticales, une colonne par étiquette (évolution mensuelle, lot 7)
   */
  record GraphiqueExportDto(
      @NotNull @Size(min = 1, max = GenerateurTableauPdf.ETIQUETTES_MAX)
          List<@NotBlank @Size(max = 100) String> etiquettes,
      @NotNull @Size(min = 1, max = GenerateurTableauPdf.SERIES_MAX)
          List<@Valid SerieGraphiqueExportDto> series,
      Boolean vertical) {}

  /** Série d'un graphique : nom, valeurs entières positives et leurs libellés mis en forme. */
  record SerieGraphiqueExportDto(
      @NotBlank @Size(max = 100) String nom,
      @NotNull @Size(max = GenerateurTableauPdf.ETIQUETTES_MAX)
          List<@NotNull @PositiveOrZero Long> valeurs,
      @NotNull @Size(max = GenerateurTableauPdf.ETIQUETTES_MAX)
          List<@NotNull @Size(max = 60) String> libelles) {}

  /**
   * Tableau affiché par l'écran.
   *
   * @param filtres filtres appliqués, en clair ({@code null} : toute la liste)
   */
  record ExportTableauDto(
      @NotBlank @Size(max = 200) String titre,
      @Size(max = 500) String filtres,
      @NotNull @Size(min = 1, max = GenerateurTableauPdf.COLONNES_MAX)
          List<@Size(max = 100) String> colonnes,
      @NotNull @Size(max = GenerateurTableauPdf.LIGNES_MAX) List<List<String>> lignes) {}
}
