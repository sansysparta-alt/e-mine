package gn.gov.mines.emine.notification.infrastructure;

import gn.gov.mines.emine.notification.domaine.Message;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

/**
 * Met en page l'e-mail d'une notification : version HTML (gabarit {@code gabarits/courriel.html},
 * texte échappé par Thymeleaf) et version texte brut, avec le lien de suivi et le pied de page.
 */
@Component
public class MiseEnPageCourriel {

  private final TemplateEngine moteur;
  private final RedacteurNotifications redacteur;

  public MiseEnPageCourriel(RedacteurNotifications redacteur) {
    this.redacteur = redacteur;
    ClassLoaderTemplateResolver resolveur = new ClassLoaderTemplateResolver();
    resolveur.setPrefix("gabarits/");
    resolveur.setSuffix(".html");
    resolveur.setTemplateMode(TemplateMode.HTML);
    resolveur.setCharacterEncoding("UTF-8");
    resolveur.setCacheable(true);
    moteur = new TemplateEngine();
    moteur.setTemplateResolver(resolveur);
  }

  public String html(Message message, String langue) {
    boolean anglais = "en".equals(langue);
    Context contexte = new Context(anglais ? Locale.ENGLISH : Locale.FRENCH);
    contexte.setVariable("langue", anglais ? "en" : "fr");
    contexte.setVariable("sujet", message.sujet());
    contexte.setVariable("titre", segments(message.sujet()));
    contexte.setVariable(
        "paragraphes",
        paragraphes(message.texte()).stream().map(MiseEnPageCourriel::segments).toList());
    contexte.setVariable("lien", message.lienSuivi());
    contexte.setVariable("libelleLien", message.libelleLien());
    contexte.setVariable("entete", redacteur.commun(langue, "entete"));
    contexte.setVariable("pied", redacteur.commun(langue, "pied"));
    return moteur.process("courriel", contexte);
  }

  public String texte(Message message, String langue) {
    StringBuilder t = new StringBuilder(message.texte());
    if (message.lienSuivi() != null) {
      t.append("\n\n").append(message.libelleLien()).append(" : ").append(message.lienSuivi());
    }
    return t.append("\n\n-- \n").append(redacteur.commun(langue, "pied")).toString();
  }

  /**
   * Morceau de texte d'un e-mail ; une référence (DEM-, PAY-, REC-, RMB-, numéro de document) ne se
   * coupe jamais en fin de ligne, même sur un téléphone (D2, R3).
   */
  public record Segment(String texte, boolean reference) {}

  /** Même motif que {@code MOTIF_REFERENCE} de {@code packages/ui/src/references.tsx}. */
  static final Pattern REFERENCE =
      Pattern.compile("\\b[A-Z]{2,5}(?:-[A-Z0-9]{1,8})*-\\d{4}-\\d{3,}\\b");

  static List<Segment> segments(String texte) {
    List<Segment> segments = new ArrayList<>();
    Matcher m = REFERENCE.matcher(texte);
    int debut = 0;
    while (m.find()) {
      if (m.start() > debut) {
        segments.add(new Segment(texte.substring(debut, m.start()), false));
      }
      segments.add(new Segment(m.group(), true));
      debut = m.end();
    }
    if (debut < texte.length()) {
      segments.add(new Segment(texte.substring(debut), false));
    }
    return segments;
  }

  static List<String> paragraphes(String texte) {
    return Arrays.stream(texte.split("\\n\\s*\\n"))
        .map(String::strip)
        .filter(p -> !p.isEmpty())
        .toList();
  }
}
