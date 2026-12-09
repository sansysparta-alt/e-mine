package gn.gov.mines.emine.notification.infrastructure;

import gn.gov.mines.emine.notification.domaine.Message;
import gn.gov.mines.emine.notification.domaine.NotificationAEnvoyer;
import gn.gov.mines.emine.notification.domaine.RegleEssais;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.MissingResourceException;
import java.util.ResourceBundle;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Rédige les notifications dans la langue du destinataire ({@code utilisateur.langue}) à partir des
 * modèles {@code messages/notifications[_en].properties} : objet, texte de l'e-mail et SMS. Les
 * valeurs viennent du contenu écrit par le trigger métier, avec les formats de l'application
 * (montants en GNF entiers, dates JJ/MM/AAAA à l'heure de Conakry). Un modèle inconnu ou une valeur
 * manquante est une erreur : on n'envoie jamais un message incomplet.
 */
@Component
public class RedacteurNotifications {

  private static final ZoneId CONAKRY = ZoneId.of("Africa/Conakry");
  private static final DateTimeFormatter JJ_MM_AAAA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
  private static final Pattern VARIABLE = Pattern.compile("\\{([a-zA-Z_]+)}");
  private static final String BUNDLE = "messages/notifications";

  private final String urlApplication;

  public RedacteurNotifications(
      @Value("${emine.notifications.url-application:http://localhost:3001}")
          String urlApplication) {
    this.urlApplication = urlApplication.replaceAll("/+$", "");
  }

  public Message rediger(NotificationAEnvoyer n) {
    ResourceBundle modeles = modeles(n.langue());
    Map<String, String> valeurs = valeurs(n);
    String sujet = remplir(presentation(modeles, n, ".sujet"), valeurs);
    String corps =
        remplir(texte(modeles, "commun.salutation"), valeurs)
            + PARAGRAPHE
            + corps(modeles, n, valeurs, null);
    String sms = remplir(presentation(modeles, n, ".sms"), valeurs);
    if (sms.length() > RegleEssais.LONGUEUR_SMS_MAX) {
      throw new IllegalStateException(
          "SMS trop long (" + sms.length() + " caractères) pour le modèle " + n.modele());
    }
    String lien = lien(n);
    return new Message(sujet, corps, sms, lien, libelleLien(modeles, n.modele()));
  }

  /**
   * Lien du courriel : l'écran que le contenu désigne ({@code chemin}, toujours un chemin de
   * l'application : organisation US-01.10, « À vérifier » du Responsable fiscal V66), sinon le
   * dossier.
   */
  private String lien(NotificationAEnvoyer n) {
    if (n.contenu().get("chemin") instanceof String chemin
        && chemin.startsWith("/")
        && !chemin.startsWith("//")
        && !chemin.contains("\\")) {
      return urlApplication + chemin;
    }
    if (n.demandeId() != null) {
      return urlApplication + "/demandes/" + n.demandeId();
    }
    return null;
  }

  /**
   * Texte du lien : celui du modèle s'il en a un (« Ouvrir le dossier » pour un agent, US-07.8),
   * sinon le lien de suivi du demandeur.
   */
  private static String libelleLien(ResourceBundle modeles, String modele) {
    String cle = modele + ".lien";
    return modeles.containsKey(cle) ? modeles.getString(cle) : texte(modeles, "commun.lien");
  }

  /**
   * Titre et texte d'une notification du centre de notifications de l'application : l'objet de
   * l'e-mail et son texte, sans formule de politesse. Un modèle illisible donne un titre générique
   * plutôt qu'une erreur (la liste reste consultable).
   */
  public Message redigerPourApplication(NotificationAEnvoyer n) {
    return redigerPourApplication(n, null);
  }

  /** Séparation de deux paragraphes d'un message. */
  private static final String PARAGRAPHE = "\n\n";

  /**
   * Même chose, avec l'état réel d'une notification d'agent (US-07.8, V54) : {@code restantes}
   * liste les événements dont l'action est encore attendue ; vide, la notification dit « Traité ».
   * {@code null} : toutes les actions annoncées (e-mail, notification qui n'est pas d'agent).
   */
  public Message redigerPourApplication(NotificationAEnvoyer n, List<String> restantes) {
    ResourceBundle modeles = modeles(n.langue());
    try {
      Map<String, String> valeurs = valeurs(n);
      return new Message(
          remplir(presentation(modeles, n, ".sujet"), valeurs),
          corps(modeles, n, valeurs, restantes),
          null,
          null,
          null);
    } catch (IllegalStateException e) {
      String titre = n.numeroDemande() == null ? "e-mine" : "e-mine · " + n.numeroDemande();
      return new Message(titre, "", null, null, null);
    }
  }

  /**
   * Dossier d'une notification d'agent, pour la liste : sigle officiel et document dans la langue
   * de l'interface, puis le demandeur s'il est connu ; {@code null} sans sigle (notification qui
   * n'est pas celle d'un dossier d'agent).
   */
  public static String dossier(Map<String, Object> contenu, String langue, String demandeur) {
    if (!(contenu.get("sigle") instanceof String sigle) || sigle.isBlank()) {
      return null;
    }
    Object document = contenu.get("en".equals(langue) ? "document_en" : "document_fr");
    if (document == null) {
      document = contenu.get("document_fr");
    }
    StringBuilder t = new StringBuilder(sigle);
    if (document != null) {
      t.append(" · ").append(document);
    }
    if (demandeur != null && !demandeur.isBlank()) {
      t.append(" · ").append(demandeur.strip());
    }
    return t.toString();
  }

  /**
   * Événements dont la notification annonce l'action, dans l'ordre : {@code actions} s'il est donné
   * (complément reçu avec les files du même passage, V54), sinon l'événement puis les files
   * suivantes du même passage ({@code autres}, V53).
   */
  static List<String> annonces(NotificationAEnvoyer n) {
    List<String> files = new ArrayList<>();
    if (n.contenu().get("actions") instanceof Collection<?> actions) {
      actions.forEach(a -> files.add(String.valueOf(a)));
      return files;
    }
    files.add(n.modele());
    if (n.contenu().get("autres") instanceof Collection<?> autres) {
      autres.forEach(a -> files.add(String.valueOf(a)));
    }
    return files;
  }

  /**
   * Texte du message, sans formule de politesse. Une notification d'agent (modèle avec une clé
   * {@code .action}, US-07.8) commence par ce qu'il doit faire : « À faire : » suivi de l'action de
   * chaque file annoncée ({@link #annonces}) encore attendue ({@code restantes}), puis les
   * précisions (motif d'un renvoi, rejet seul possible) ; « Traité » quand plus rien n'est attendu.
   * C'est le paragraphe que montre la liste des notifications. Vient ensuite le contexte du dossier
   * ({@code .texte}). La variante du contenu ({@code variante}, ex. {@code rejet}) choisit le texte
   * de l'état réel ({@code .action.rejet}) quand le modèle en a un.
   */
  private static String corps(
      ResourceBundle modeles,
      NotificationAEnvoyer n,
      Map<String, String> valeurs,
      List<String> restantes) {
    String contexte = remplir(presentation(modeles, n, ".texte"), valeurs) + mentions(modeles, n);
    if (!modeles.containsKey(n.modele() + ".action")) {
      return contexte;
    }
    Object variante = n.contenu().get("variante");
    List<String> files = annonces(n);
    if (restantes != null) {
      files.retainAll(restantes);
      if (files.isEmpty()) {
        return texte(modeles, "commun.traite") + PARAGRAPHE + contexte;
      }
    }
    List<String> actions = new ArrayList<>();
    StringBuilder precisions = new StringBuilder();
    for (String modele : files) {
      actions.add(remplir(selonVariante(modeles, modele + ".action", variante), valeurs));
      String precision = selonVarianteFacultatif(modeles, modele + ".precision", variante);
      if (precision != null) {
        precisions.append(' ').append(remplir(precision, valeurs));
      }
    }
    String aFaire =
        remplir(
            texte(modeles, "commun.aFaire"),
            Map.of("actions", String.join(texte(modeles, "commun.separateurActions"), actions)));
    return aFaire + precisions + PARAGRAPHE + contexte;
  }

  /**
   * Objet, texte ou SMS d'un modèle : la version « décret » ({@code .texte.decret}) pour un titre
   * attribué par décret présidentiel (contenu {@code titre_decret}, V56) quand le modèle en a une :
   * aucun vocabulaire de signature, le décret fait la décision et la notice est scellée (US-02.12).
   * Sinon, la version de la variante du contenu ({@code variante}) si le modèle en a une.
   */
  static String presentation(ResourceBundle modeles, NotificationAEnvoyer n, String partie) {
    String cle = n.modele() + partie;
    if (Boolean.TRUE.equals(n.contenu().get("titre_decret"))
        && modeles.containsKey(cle + "." + VARIANTE_DECRET)) {
      return modeles.getString(cle + "." + VARIANTE_DECRET);
    }
    // Variante du contenu (ex. paiement à vérifier sans montant reçu, V66) quand le modèle en a
    // une.
    if (n.contenu().get("variante") instanceof String variante
        && modeles.containsKey(cle + "." + variante)) {
      return modeles.getString(cle + "." + variante);
    }
    // Accord au singulier (T2) : un seul élément compté ({@code nombre} = 1, récapitulatif d'un
    // relevé, V67) quand le modèle a une version {@code .un}.
    if (n.contenu().get("nombre") instanceof Number nombre
        && nombre.longValue() == 1
        && modeles.containsKey(cle + "." + VARIANTE_UN)) {
      return modeles.getString(cle + "." + VARIANTE_UN);
    }
    return texte(modeles, cle);
  }

  /**
   * Phrases facultatives du contexte, ajoutées seulement quand le contenu les cite ({@code
   * mentions}, ex. {@code montantsDifferents} d'un relevé qui en contient, V67) : un texte ne parle
   * jamais de ce qui n'existe pas. Une mention inconnue du modèle est une erreur.
   */
  private static String mentions(ResourceBundle modeles, NotificationAEnvoyer n) {
    if (!(n.contenu().get("mentions") instanceof Collection<?> mentions)) {
      return "";
    }
    StringBuilder t = new StringBuilder();
    for (Object m : mentions) {
      t.append(' ').append(texte(modeles, n.modele() + ".mention." + m));
    }
    return t.toString();
  }

  /** Version au singulier d'un objet, d'un texte ou d'un SMS qui compte des éléments. */
  static final String VARIANTE_UN = "un";

  /** Variante des textes d'un titre attribué par décret présidentiel. */
  static final String VARIANTE_DECRET = "decret";

  private static String selonVariante(ResourceBundle modeles, String cle, Object variante) {
    String t = selonVarianteFacultatif(modeles, cle, variante);
    if (t == null) {
      throw new IllegalStateException("Modèle de notification inconnu : " + cle);
    }
    return t;
  }

  private static String selonVarianteFacultatif(
      ResourceBundle modeles, String cle, Object variante) {
    if (variante != null && modeles.containsKey(cle + "." + variante)) {
      return modeles.getString(cle + "." + variante);
    }
    return modeles.containsKey(cle) ? modeles.getString(cle) : null;
  }

  /** Textes communs de l'e-mail (pied de page…) dans la langue donnée. */
  public String commun(String langue, String cle) {
    return texte(modeles(langue), "commun." + cle);
  }

  static ResourceBundle modeles(String langue) {
    Locale locale = "en".equals(langue) ? Locale.ENGLISH : Locale.ROOT;
    return ResourceBundle.getBundle(
        BUNDLE,
        locale,
        ResourceBundle.Control.getNoFallbackControl(ResourceBundle.Control.FORMAT_PROPERTIES));
  }

  private static String texte(ResourceBundle modeles, String cle) {
    try {
      return modeles.getString(cle);
    } catch (MissingResourceException e) {
      throw new IllegalStateException("Modèle de notification inconnu : " + cle, e);
    }
  }

  static Map<String, String> valeurs(NotificationAEnvoyer n) {
    Map<String, String> v = new HashMap<>();
    n.contenu().forEach((cle, valeur) -> v.put(cle, formater(cle, valeur)));
    // Valeurs bilingues (« document_fr », « document_en ») : celle de la langue du destinataire,
    // le français à défaut.
    String suffixe = "en".equals(n.langue()) ? "_en" : "_fr";
    n.contenu().keySet().stream()
        .filter(cle -> cle.endsWith("_fr"))
        .forEach(
            cle -> {
              String base = cle.substring(0, cle.length() - 3);
              v.put(base, v.getOrDefault(base + suffixe, v.get(cle)));
            });
    if (n.numeroDemande() != null) {
      v.put("numero", n.numeroDemande());
    }
    v.put("prenom", n.prenom());
    return v;
  }

  static String formater(String cle, Object valeur) {
    if (valeur instanceof Number nombre && cle.endsWith("_gnf")) {
      return montant(nombre.longValue());
    }
    if (valeur instanceof Collection<?> liste) {
      return liste.stream().map(String::valueOf).collect(Collectors.joining(", "));
    }
    if (valeur instanceof String s && cle.toLowerCase(Locale.ROOT).startsWith("date")) {
      return date(s);
    }
    return String.valueOf(valeur);
  }

  /** Montant en GNF entiers, chiffres groupés par 3 (espace simple : compatible SMS). */
  static String montant(long gnf) {
    String chiffres = Long.toString(Math.abs(gnf));
    StringBuilder groupe = new StringBuilder();
    for (int i = 0; i < chiffres.length(); i++) {
      if (i > 0 && (chiffres.length() - i) % 3 == 0) {
        groupe.append(' ');
      }
      groupe.append(chiffres.charAt(i));
    }
    return (gnf < 0 ? "-" : "") + groupe + " GNF";
  }

  static String date(String horodatage) {
    try {
      return OffsetDateTime.parse(horodatage).atZoneSameInstant(CONAKRY).format(JJ_MM_AAAA);
    } catch (DateTimeParseException e) {
      // Date seule (échéance en jours ouvrables, V57) : déjà le jour de Conakry.
      try {
        return java.time.LocalDate.parse(horodatage).format(JJ_MM_AAAA);
      } catch (DateTimeParseException e2) {
        return horodatage;
      }
    }
  }

  static String remplir(String modele, Map<String, String> valeurs) {
    Matcher m = VARIABLE.matcher(modele);
    StringBuilder resultat = new StringBuilder();
    while (m.find()) {
      String valeur = valeurs.get(m.group(1));
      if (valeur == null) {
        throw new IllegalStateException("Valeur manquante pour {" + m.group(1) + "}");
      }
      m.appendReplacement(resultat, Matcher.quoteReplacement(valeur));
    }
    m.appendTail(resultat);
    return resultat.toString();
  }
}
