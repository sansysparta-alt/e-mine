package gn.gov.mines.emine.delivrance.infrastructure;

import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import gn.gov.mines.emine.delivrance.domaine.RegleRegistres;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.springframework.stereotype.Component;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

/**
 * Récépissé de dépôt (US-02.16, V58) : gabarit {@code gabarits/recepisse.html} rendu par
 * OpenHTMLtoPDF, comme le reçu de paiement (XHTML sans doctype, polices standard du PDF). Il
 * reprend la ligne de dépôt du registre ; non signé en V1, il ne vaut pas décision.
 */
@Component
public class GenerateurRecepissePdf {

  private static final DateTimeFormatter DATE_HEURE =
      DateTimeFormatter.ofPattern("dd/MM/yyyy 'à' HH:mm", Locale.FRENCH)
          .withZone(ZoneId.of("Africa/Conakry"));

  private final TemplateEngine moteur;

  public GenerateurRecepissePdf() {
    ClassLoaderTemplateResolver resolveur = new ClassLoaderTemplateResolver();
    resolveur.setPrefix("gabarits/");
    resolveur.setSuffix(".html");
    resolveur.setTemplateMode(TemplateMode.HTML);
    resolveur.setCharacterEncoding("UTF-8");
    resolveur.setCacheable(true);
    moteur = new TemplateEngine();
    moteur.setTemplateResolver(resolveur);
  }

  public byte[] generer(RegistreRepository.Ligne depot) {
    Context contexte = new Context(Locale.FRENCH);
    contexte.setVariable("depot", depot);
    contexte.setVariable(
        "reference",
        RegleRegistres.reference(depot.registre(), depot.annee(), depot.numeroOrdre()));
    contexte.setVariable("service", libelleService(depot));
    contexte.setVariable("document", depot.libelleFr() + " (" + depot.sigle() + ")");
    contexte.setVariable("dateDepot", DATE_HEURE.format(depot.enregistreLe()));
    String html = moteur.process("recepisse", contexte);
    try (ByteArrayOutputStream sortie = new ByteArrayOutputStream()) {
      PdfRendererBuilder pdf = new PdfRendererBuilder();
      pdf.useFastMode();
      pdf.withHtmlContent(html, null);
      pdf.withProducer("e-mine");
      pdf.toStream(sortie);
      pdf.run();
      return sortie.toByteArray();
    } catch (IOException e) {
      throw new UncheckedIOException("Génération du récépissé impossible", e);
    }
  }

  private static String libelleService(RegistreRepository.Ligne depot) {
    String service =
        RegleRegistres.CPDM.equals(depot.registre())
            ? "Guichet unique (CPDM)"
            : "Direction nationale des Mines (DNM)";
    return depot.auNomDe() == null ? service : depot.auNomDe() + " · " + service;
  }
}
