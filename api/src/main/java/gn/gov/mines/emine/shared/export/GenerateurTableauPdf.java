package gn.gov.mines.emine.shared.export;

import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.IntStream;
import org.springframework.stereotype.Component;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

/**
 * Export PDF d'une liste (socle, lot 6-bis R8) : un tableau, son titre, ses filtres, la date et
 * l'auteur de l'export, paginé en A4 paysage. Gabarit Thymeleaf {@code gabarits/tableau.html} rendu
 * par OpenHTMLtoPDF, comme le reçu ; les cellules sont du texte déjà mis en forme par l'écran
 * (mêmes libellés, montants et dates qu'à l'écran), échappé par Thymeleaf.
 */
@Component
public class GenerateurTableauPdf {

  /** Bornes d'un export : au-delà, l'écran propose de filtrer (pas de PDF démesuré). */
  public static final int COLONNES_MAX = 12;

  public static final int LIGNES_MAX = 5000;
  public static final int CELLULE_MAX = 500;

  private static final DateTimeFormatter DATE_HEURE =
      DateTimeFormatter.ofPattern("dd/MM/yyyy 'à' HH:mm", Locale.FRENCH)
          .withZone(ZoneId.of("Africa/Conakry"));

  private final TemplateEngine moteur;

  public GenerateurTableauPdf() {
    ClassLoaderTemplateResolver resolveur = new ClassLoaderTemplateResolver();
    resolveur.setPrefix("gabarits/");
    resolveur.setSuffix(".html");
    resolveur.setTemplateMode(TemplateMode.HTML);
    resolveur.setCharacterEncoding("UTF-8");
    resolveur.setCacheable(true);
    moteur = new TemplateEngine();
    moteur.setTemplateResolver(resolveur);
  }

  /**
   * Un tableau à exporter.
   *
   * @param titre titre de la liste
   * @param filtres filtres appliqués, en clair (vide : toute la liste)
   * @param colonnes en-têtes
   * @param lignes cellules, une liste par ligne, dans l'ordre des colonnes
   */
  public record Tableau(
      String titre, String filtres, List<String> colonnes, List<List<String>> lignes) {}

  /** Bornes d'un graphique de rapport : 24 barres et 3 séries au plus. */
  public static final int ETIQUETTES_MAX = 24;

  public static final int SERIES_MAX = 3;

  /**
   * Rapport en plusieurs sections (tableau de bord du Ministre, lot 6 bis ; en-tête officiel et
   * graphiques au lot 6-ter) : chaque section est un tableau titré, déjà mis en forme par l'écran,
   * éventuellement précédé d'un graphique en barres.
   *
   * @param titre titre du rapport (« Rapport de pilotage — Ce mois-ci »)
   * @param filtres précision en clair (vide : aucune)
   * @param sections tableaux, dans l'ordre de l'écran
   * @param anglais en-tête officiel et pied de page en anglais
   */
  public record Rapport(String titre, String filtres, List<Section> sections, boolean anglais) {}

  /**
   * Section d'un rapport : un titre, un graphique facultatif ({@code null}) et un tableau (sans
   * colonne : graphique seul). Une section en annexe (lot 7) vient après les autres, sous le titre
   * « Annexe — tableaux détaillés », sur une nouvelle page.
   */
  public record Section(
      String titre,
      List<String> colonnes,
      List<List<String>> lignes,
      Graphique graphique,
      boolean annexe) {

    /** Section du corps du rapport (hors annexe). */
    public Section(
        String titre, List<String> colonnes, List<List<String>> lignes, Graphique graphique) {
      this(titre, colonnes, lignes, graphique, false);
    }
  }

  /**
   * Graphique en barres horizontales (une ligne par étiquette, une barre par série), dessiné en
   * HTML et CSS : aucun moteur de graphiques dans le PDF, même lecture qu'à l'écran.
   *
   * @param etiquettes une par ligne (mois, document)
   * @param series valeurs (pour la longueur des barres) et libellés déjà mis en forme
   */
  public record Graphique(List<String> etiquettes, List<Serie> series, boolean vertical) {

    /** Barres horizontales (une ligne par étiquette). */
    public Graphique(List<String> etiquettes, List<Serie> series) {
      this(etiquettes, series, false);
    }
  }

  /** Série d'un graphique : nom (légende), valeurs entières positives et leurs libellés. */
  public record Serie(String nom, List<Long> valeurs, List<String> libelles) {}

  /**
   * Barre calculée pour le gabarit : largeur en pour cent (barres horizontales), hauteur en pixels
   * (barres verticales, lot 7), libellé, couleur de la série.
   */
  public record Barre(String largeur, String hauteur, String libelle, String couleur) {}

  /** Hauteur de la zone des barres verticales, en pixels du PDF. */
  static final int HAUTEUR_BARRES = 120;

  /** Ligne d'un graphique pour le gabarit : l'étiquette et une barre par série. */
  public record LigneGraphique(String etiquette, List<Barre> barres) {}

  /** Couleurs des séries, dans l'ordre de l'écran (graphique.tsx) : Azure, or foncé, bleu nuit. */
  private static final List<String> COULEURS = List.of("#1e6fd9", "#a8841a", "#0a1f44");

  /**
   * Cellule numérique (nombre, montant, pourcentage, jours) : alignée à droite (charte D1). Une
   * colonne est numérique si toutes ses cellules non vides le sont.
   */
  private static final Pattern NUMERIQUE =
      Pattern.compile(
          "^[-\u2212]?[0-9][0-9\u00A0\u202F .,]*(\\s?(GNF|%|j|jours?|days?|d))?(\\s?\\(.*\\))?$");

  static Set<Integer> colonnesNumeriques(List<String> colonnes, List<List<String>> lignes) {
    return IntStream.range(0, colonnes.size())
        .filter(
            i -> {
              List<String> valeurs =
                  lignes.stream()
                      .map(l -> i < l.size() ? l.get(i) : "")
                      // « — » : aucune valeur (délai inconnu), sans effet sur l'alignement.
                      .filter(v -> v != null && !v.isBlank() && !"—".equals(v.strip()))
                      .toList();
              return !valeurs.isEmpty()
                  && valeurs.stream().allMatch(v -> NUMERIQUE.matcher(v.strip()).matches());
            })
        .boxed()
        .collect(java.util.stream.Collectors.toSet());
  }

  /** Lignes du graphique : largeurs proportionnelles à la plus grande valeur, toutes séries. */
  static List<LigneGraphique> lignesGraphique(Graphique g) {
    long maximum =
        Math.max(
            1,
            g.series().stream()
                .flatMap(se -> se.valeurs().stream())
                .mapToLong(Long::longValue)
                .max()
                .orElse(1));
    return IntStream.range(0, g.etiquettes().size())
        .mapToObj(
            i ->
                new LigneGraphique(
                    texte(g.etiquettes().get(i)),
                    IntStream.range(0, g.series().size())
                        .mapToObj(
                            j -> {
                              Serie se = g.series().get(j);
                              long v = se.valeurs().get(i);
                              // 82 % au plus : la place du libellé reste en bout de barre.
                              double pourcent = v <= 0 ? 0 : Math.max(0.6, v * 82.0 / maximum);
                              // Verticales : une valeur non nulle reste visible (2 px au moins).
                              double pixels =
                                  v <= 0 ? 0 : Math.max(2, v * (double) HAUTEUR_BARRES / maximum);
                              return new Barre(
                                  String.format(Locale.ROOT, "%.1f%%", pourcent),
                                  String.format(Locale.ROOT, "%.0fpx", pixels),
                                  texte(se.libelles().get(i)),
                                  COULEURS.get(j % COULEURS.size()));
                            })
                        .toList()))
        .toList();
  }

  /** Section prête pour le gabarit. */
  public record SectionRendue(
      String titre,
      List<String> colonnes,
      List<List<String>> lignes,
      Set<Integer> numeriques,
      List<String> legende,
      List<String> couleurs,
      List<LigneGraphique> graphique,
      boolean vertical,
      boolean annexe,
      boolean premiereAnnexe) {}

  public byte[] generer(Rapport rapport, String auteur, Instant le) {
    Context contexte = new Context(Locale.FRENCH);
    contexte.setVariable("titre", texte(rapport.titre()));
    contexte.setVariable("filtres", texte(rapport.filtres()));
    contexte.setVariable("anglais", rapport.anglais());
    // Corps du rapport d'abord, puis les tableaux détaillés en annexe (lot 7), dans leur ordre.
    List<Section> ordonnees =
        java.util.stream.Stream.concat(
                rapport.sections().stream().filter(s -> !s.annexe()),
                rapport.sections().stream().filter(Section::annexe))
            .toList();
    int premiereAnnexe =
        IntStream.range(0, ordonnees.size())
            .filter(i -> ordonnees.get(i).annexe())
            .findFirst()
            .orElse(-1);
    contexte.setVariable(
        "sections",
        IntStream.range(0, ordonnees.size())
            .mapToObj(i -> Map.entry(i, ordonnees.get(i)))
            .map(
                e -> {
                  Section s = e.getValue();
                  return new SectionRendue(
                      texte(s.titre()),
                      s.colonnes().stream().map(GenerateurTableauPdf::texte).toList(),
                      s.lignes().stream()
                          .map(l -> l.stream().map(GenerateurTableauPdf::texte).toList())
                          .toList(),
                      colonnesNumeriques(s.colonnes(), s.lignes()),
                      s.graphique() == null
                          ? List.of()
                          : s.graphique().series().stream().map(se -> texte(se.nom())).toList(),
                      COULEURS,
                      s.graphique() == null ? List.of() : lignesGraphique(s.graphique()),
                      s.graphique() != null && s.graphique().vertical(),
                      s.annexe(),
                      e.getKey() == premiereAnnexe);
                })
            .toList());
    contexte.setVariable("auteur", texte(auteur));
    contexte.setVariable("le", DATE_HEURE.format(le));
    return rendre(moteur.process("rapport", contexte));
  }

  public byte[] generer(Tableau tableau, String auteur, Instant le) {
    Context contexte = new Context(Locale.FRENCH);
    contexte.setVariable("titre", texte(tableau.titre()));
    contexte.setVariable("filtres", texte(tableau.filtres()));
    contexte.setVariable(
        "colonnes", tableau.colonnes().stream().map(GenerateurTableauPdf::texte).toList());
    contexte.setVariable(
        "lignes",
        tableau.lignes().stream()
            .map(l -> l.stream().map(GenerateurTableauPdf::texte).toList())
            .toList());
    contexte.setVariable("auteur", texte(auteur));
    contexte.setVariable("le", DATE_HEURE.format(le));
    contexte.setVariable("nombre", tableau.lignes().size());
    contexte.setVariable("numeriques", colonnesNumeriques(tableau.colonnes(), tableau.lignes()));
    return rendre(moteur.process("tableau", contexte));
  }

  private static byte[] rendre(String html) {
    try (ByteArrayOutputStream sortie = new ByteArrayOutputStream()) {
      PdfRendererBuilder pdf = new PdfRendererBuilder();
      pdf.useFastMode();
      pdf.withHtmlContent(html, null);
      pdf.withProducer("e-mine");
      pdf.toStream(sortie);
      pdf.run();
      return sortie.toByteArray();
    } catch (IOException e) {
      throw new UncheckedIOException("Génération de l'export impossible", e);
    }
  }

  /**
   * Texte compatible avec les polices standard du PDF : espaces fines et signe moins typographique
   * remplacés par leurs équivalents simples (insécables conservés).
   */
  static String texte(String brut) {
    if (brut == null) {
      return "";
    }
    return brut.replace("\u202F", "\u00A0").replace("\u2212", "-").replace("\u2019", "'");
  }
}
