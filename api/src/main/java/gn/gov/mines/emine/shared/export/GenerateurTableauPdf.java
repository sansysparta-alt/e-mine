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
    String html = moteur.process("tableau", contexte);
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
