package gn.gov.mines.emine.notification.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import gn.gov.mines.emine.notification.domaine.Message;
import gn.gov.mines.emine.notification.domaine.NotificationAEnvoyer;
import gn.gov.mines.emine.notification.domaine.RegleEssais;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * US-07.1 / US-07.2 : chaque modèle existe en français et en anglais, se remplit sans variable
 * manquante, et son SMS tient en 160 caractères avec des valeurs de longueur maximale.
 */
class RedacteurNotificationsTest {

  private final RedacteurNotifications redacteur =
      new RedacteurNotifications("http://localhost:3001/");

  /** Valeurs les plus longues possibles de chaque variable des modèles. */
  static final Map<String, Object> CONTENU_MAX =
      Map.ofEntries(
          Map.entry("reference", "PAY-2026-000001"),
          Map.entry("numero", "RMB-2026-000001"),
          Map.entry("recu", "REC-2026-000001"),
          Map.entry("montant_gnf", 999_999_999_999L),
          Map.entry("reste_gnf", 999_999_999_999L),
          Map.entry("montant_recu_gnf", 999_999_999_999L),
          Map.entry("echeance", "12/12/2026"),
          Map.entry("moyen", "TRESORPAY"),
          Map.entry("dateLimite", "2026-11-27T10:00:00.000+00:00"),
          Map.entry("dateExpiration", "2026-11-27T10:00:00.000+00:00"),
          Map.entry("pieces", List.of("EIES", "PLAN_SITUATION")),
          Map.entry("document_fr", "Autorisation d'exploitation de carrière permanente"),
          Map.entry("document_en", "Permanent quarry operating authorisation"),
          Map.entry("sens", "favorable"),
          Map.entry("numeroDocument", "PEX-2026-0001"),
          Map.entry("motif", "Motif"),
          Map.entry("document_numero", "PEX-2026-0001"),
          Map.entry("autorite_fr", "Directeur national"),
          Map.entry("autorite_en", "National Director"),
          Map.entry("objet", "FRAIS_DOSSIER"),
          Map.entry("sigle", "AECPS-PERM"),
          Map.entry("nombre", 999),
          Map.entry("banque", "Banque fictive de Guinée pour les virements du Ministère"),
          Map.entry("dateReleve", "2026-11-28"),
          Map.entry("dateDepuis", "2026-11-27T10:00:00.000+00:00"),
          Map.entry(
              "raison_sociale",
              "Société minière fictive de la Haute-Guinée et des régions voisines SARL"));

  static Set<String> modeles() {
    Set<String> modeles = new TreeSet<>();
    for (String cle : RedacteurNotifications.modeles("fr").keySet()) {
      if (!cle.startsWith("commun.")) {
        modeles.add(cle.substring(0, cle.indexOf('.')));
      }
    }
    return modeles;
  }

  @ParameterizedTest
  @MethodSource("modeles")
  void chaqueModeleSeRedigeEnFrancaisEtEnAnglaisAvecUnSmsDe160CaracteresAuPlus(String modele) {
    for (String langue : List.of("fr", "en")) {
      Message m = redacteur.rediger(notification(modele, langue, CONTENU_MAX));
      assertThat(m.sujet()).isNotBlank().doesNotContain("{");
      assertThat(m.texte())
          .startsWith("en".equals(langue) ? "Dear Aïssatou," : "Bonjour Aïssatou,");
      assertThat(m.sms())
          .hasSizeLessThanOrEqualTo(RegleEssais.LONGUEUR_SMS_MAX)
          .startsWith("e-mine");
      assertThat(m.lienSuivi()).isEqualTo("http://localhost:3001/demandes/42");
    }
  }

  /**
   * US-04.12 (décision du porteur du 09/12/2026) : le demandeur sait quelle référence utiliser pour
   * le reste (la nouvelle, donnée dans son espace), et qu'un virement déjà fait avec la référence
   * initiale n'est pas à refaire.
   */
  @Test
  void leComplementDitQuelleReferenceUtiliserPourLeReste() {
    Message fr = redacteur.rediger(notification("PAIEMENT_COMPLEMENT", "fr", CONTENU_MAX));
    assertThat(fr.texte())
        .contains("une nouvelle référence de paiement vous est alors donnée")
        .contains("à la place de PAY-2026-000001")
        .contains("Si vous avez déjà viré le reste en indiquant PAY-2026-000001")
        .contains("ne payez pas une seconde fois");
    assertThat(fr.sms()).contains("nouvelle reference");
    Message en = redacteur.rediger(notification("PAIEMENT_COMPLEMENT", "en", CONTENU_MAX));
    assertThat(en.texte())
        .contains("new payment reference")
        .contains("instead of PAY-2026-000001")
        .contains("do not pay twice");
    assertThat(en.sms()).contains("new reference");
  }

  @Test
  void lesModelesFrancaisEtAnglaisOntExactementLesMemesCles() throws IOException {
    assertThat(cles("messages/notifications_en.properties"))
        .isEqualTo(cles("messages/notifications.properties"));
  }

  /**
   * Aucun caractère de contrôle perdu dans les modèles (US-02.12 : un caractère de contrôle à la
   * place de « : »).
   */
  @Test
  void lesModelesNeContiennentAucunCaractereDeControle() throws IOException {
    for (String fichier :
        List.of("messages/notifications.properties", "messages/notifications_en.properties")) {
      try (var flux =
          RedacteurNotificationsTest.class.getClassLoader().getResourceAsStream(fichier)) {
        String texte = new String(flux.readAllBytes(), StandardCharsets.UTF_8);
        assertThat(texte.chars().filter(c -> c < 32 && c != 10 && c != 13 && c != 9))
            .as(fichier)
            .isEmpty();
      }
    }
  }

  private static Set<String> cles(String fichier) throws IOException {
    Properties p = new Properties();
    try (Reader r =
        new InputStreamReader(
            RedacteurNotificationsTest.class.getClassLoader().getResourceAsStream(fichier),
            StandardCharsets.UTF_8)) {
      p.load(r);
    }
    return new TreeSet<>(p.stringPropertyNames());
  }

  /**
   * US-02.12 : pour un titre attribué par décret présidentiel, le demandeur ne lit jamais « signé »
   * ni « signature » : le décret fait la décision, la notice est scellée par la plateforme.
   */
  @ParameterizedTest
  @MethodSource("modelesDuDecret")
  void unTitreParDecretNeParleJamaisDeSignatureAuDemandeur(String modele, String langue) {
    Map<String, Object> contenu = new HashMap<>();
    contenu.put("titre_decret", true);
    contenu.put("document_fr", "Permis d'exploitation industrielle");
    contenu.put("document_en", "Industrial mining licence");
    contenu.put("montant_gnf", 5_000_000);
    contenu.put("document_numero", "PEI-2026-0001");
    contenu.put("autorite", "Président de la République (décret n° D/2026/002 du 03/12/2026)");
    contenu.put("motif", "Titre abrogé par décret pour manquement aux obligations.");
    Message m = redacteur.rediger(notification(modele, langue, contenu));
    String tout = (m.sujet() + " " + m.texte() + " " + m.sms()).toLowerCase(java.util.Locale.ROOT);
    assertThat(tout).doesNotContain("sign").containsAnyOf("décret", "decree");
  }

  static List<org.junit.jupiter.params.provider.Arguments> modelesDuDecret() {
    List<org.junit.jupiter.params.provider.Arguments> cas = new java.util.ArrayList<>();
    for (String modele :
        List.of("DECISION_DROITS", "DECISION_FAVORABLE", "DOCUMENT_DELIVRE", "DOCUMENT_REVOQUE")) {
      for (String langue : List.of("fr", "en")) {
        cas.add(org.junit.jupiter.params.provider.Arguments.of(modele, langue));
      }
    }
    return cas;
  }

  @Test
  void lesMontantsSontEnGnfEntiersEtLesDatesAuFormatJjMmAaaaAConakry() {
    assertThat(RedacteurNotifications.montant(5_000_000)).isEqualTo("5 000 000 GNF");
    assertThat(RedacteurNotifications.montant(200)).isEqualTo("200 GNF");
    // 23 h 30 UTC le 26/11 : Conakry est en UTC toute l'année.
    assertThat(RedacteurNotifications.date("2026-11-26T23:30:00+00:00")).isEqualTo("26/11/2026");
    assertThat(RedacteurNotifications.formater("pieces", List.of("EIES", "PLAN")))
        .isEqualTo("EIES, PLAN");
  }

  @Test
  void uneValeurManquanteEmpecheLEnvoi() {
    Map<String, Object> incomplet = new HashMap<>(CONTENU_MAX);
    incomplet.remove("dateLimite");
    assertThatThrownBy(() -> redacteur.rediger(notification("COMPLEMENT_DEMANDE", "fr", incomplet)))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("dateLimite");
  }

  @Test
  void leTexteEstEchappeDansLeHtml() {
    MiseEnPageCourriel page = new MiseEnPageCourriel(redacteur);
    Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
    contenu.put("pieces", List.of("<script>alert(1)</script>"));
    Message m = redacteur.rediger(notification("COMPLEMENT_DEMANDE", "fr", contenu));
    String html = page.html(m, "fr");
    assertThat(html).doesNotContain("<script>").contains("&lt;script&gt;");
    assertThat(html).contains("lang=\"fr\"").contains("Suivre ma demande");
    assertThat(page.texte(m, "fr"))
        .contains("Suivre ma demande : http://localhost:3001/demandes/42");
  }

  /**
   * US-07.8 (V69) : l'ordre du Trésor à enregistrer est une consigne « À faire », e-mail compris.
   */
  @Test
  void leRemboursementValideDitCeQueLeResponsableFiscalDoitFaire() {
    Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
    Message fr = redacteur.rediger(notification("REMBOURSEMENT_VALIDE", "fr", contenu));
    assertThat(fr.texte())
        .contains("À faire : demander l’ordre au Trésor, puis enregistrer sa référence dans");
    assertThat(premierParagraphe(redigerApplication("REMBOURSEMENT_VALIDE", "fr", contenu)))
        .startsWith("À faire : demander l’ordre au Trésor");
    Message en = redacteur.rediger(notification("REMBOURSEMENT_VALIDE", "en", contenu));
    assertThat(en.texte())
        .contains("To do: request the order from the Treasury, then record its reference in");
    // Remboursement exécuté : « Traité », sans consigne.
    Message traite =
        redacteur.redigerPourApplication(
            notification("REMBOURSEMENT_VALIDE", "fr", contenu), List.of());
    assertThat(premierParagraphe(traite)).startsWith("Traité");
    assertThat(traite.texte()).doesNotContain("À faire");
  }

  @Test
  void uneNotificationDAgentDonneLeSigleLAttenduEtOuvreLeDossier() {
    Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
    contenu.put("sigle", "PR");
    contenu.put("motif", "Copie de l'avis juridique illisible.");
    Message fr = redacteur.rediger(notification("DOSSIER_RENVOYE", "fr", contenu));
    assertThat(fr.sujet()).isEqualTo("Dossier renvoyé par le Secrétaire général · DEM-2026-000123");
    assertThat(fr.texte())
        .contains("DEM-2026-000123 (PR · Autorisation d'exploitation de carrière permanente)")
        .contains("Motif du renvoi : Copie de l'avis juridique illisible.");
    assertThat(fr.libelleLien()).isEqualTo("Ouvrir le dossier");
    assertThat(fr.lienSuivi()).isEqualTo("http://localhost:3001/demandes/42");
    Message en = redacteur.rediger(notification("DOSSIER_AU_PARAPHEUR", "en", contenu));
    assertThat(en.texte()).contains("(PR · Permanent quarry operating authorisation)");
    assertThat(en.libelleLien()).isEqualTo("Open the file");
    // Le demandeur garde son lien de suivi.
    assertThat(redacteur.rediger(notification("DEMANDE_DEPOSEE", "fr", contenu)).libelleLien())
        .isEqualTo("Suivre ma demande");
  }

  /**
   * US-07.8 : le premier paragraphe (celui de la liste des notifications) dit ce que l'agent doit
   * faire, motif d'un renvoi compris ; le contexte du dossier vient ensuite.
   */
  @Test
  void uneNotificationDAgentCommenceParLActionAttendueEtLeMotifDuRenvoi() {
    Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
    contenu.put("motif", "Copie de l'avis juridique illisible.");
    assertThat(premierParagraphe(redigerApplication("DOSSIER_RENVOYE", "fr", contenu)))
        .isEqualTo(
            "À faire\u00a0: reprendre le dossier, puis le présenter de nouveau au parapheur."
                + " Motif du renvoi : Copie de l'avis juridique illisible.");
    assertThat(premierParagraphe(redigerApplication("DOSSIER_RENVOYE", "en", contenu)))
        .isEqualTo(
            "To do: rework the file, then present it again for review."
                + " Reason for the return: Copie de l'avis juridique illisible.");
    // E-mail : la formule de politesse, puis la même action.
    assertThat(redacteur.rediger(notification("DOSSIER_RENVOYE", "fr", contenu)).texte())
        .startsWith("Bonjour Aïssatou,\n\nÀ faire : reprendre le dossier");
  }

  /** L-21 : quand seul le rejet est possible, le signataire ne lit jamais « favorable ou… ». */
  @Test
  void leSignataireLitQueSeulLeRejetEstPossibleApresUnAvisConformeDefavorable() {
    Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
    contenu.put("variante", "rejet");
    contenu.put("instance_fr", "Comité technique des titres");
    contenu.put("instance_en", "Technical Committee on Mining Titles");
    for (String modele : List.of("DECISION_ATTENDUE", "DOSSIER_TRANSMIS")) {
      assertThat(premierParagraphe(redigerApplication(modele, "fr", contenu)))
          .isEqualTo(
              "À faire\u00a0: rendre une décision de rejet motivé. Avis conforme défavorable"
                  + " (Comité technique des titres) : seule une décision de rejet motivé est"
                  + " possible.");
      assertThat(premierParagraphe(redigerApplication(modele, "en", contenu)))
          .isEqualTo(
              "To do: make a reasoned rejection decision. Unfavourable binding opinion (Technical"
                  + " Committee on Mining Titles): only a reasoned rejection decision is possible.");
      // Sans avis conforme défavorable : les deux décisions sont proposées, sans précision.
      assertThat(premierParagraphe(redigerApplication(modele, "fr", CONTENU_MAX)))
          .isEqualTo("À faire\u00a0: rendre votre décision\u00a0: favorable, ou rejet motivé.");
    }
  }

  /** Deux files au même passage (DNM : avis technique et avis des instances) : une notification. */
  @Test
  void deuxFilesAuMemePassageDonnentUneNotificationQuiAnnonceLesDeuxActions() {
    Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
    contenu.put("autres", List.of("AVIS_INSTANCES_A_ENREGISTRER"));
    assertThat(premierParagraphe(redigerApplication("AVIS_TECHNIQUE_ATTENDU", "fr", contenu)))
        .isEqualTo(
            "À faire\u00a0: rendre l’avis technique motivé de votre service, favorable ou"
                + " défavorable ; enregistrer l’avis de chaque instance consultée, avec sa"
                + " date, son motif et sa copie jointe.");
    assertThat(premierParagraphe(redigerApplication("AVIS_TECHNIQUE_ATTENDU", "en", contenu)))
        .isEqualTo(
            "To do: give your department’s reasoned technical opinion, favourable or"
                + " unfavourable; record the opinion of each consulted body, with its date, reason"
                + " and attached copy.");
  }

  /** Titres distincts pour des étapes distinctes (R11) ; la clôture d'un complément est dite. */
  @Test
  void lesTitresDuSignataireEtLeComplementSansReponseDisentLEtapeExacte() {
    assertThat(redigerApplication("DECISION_ATTENDUE", "fr", CONTENU_MAX).sujet())
        .isEqualTo("Décision à signer · DEM-2026-000123");
    assertThat(redigerApplication("DOCUMENT_A_SIGNER", "fr", CONTENU_MAX).sujet())
        .isEqualTo("Document à signer et délivrer · DEM-2026-000123");
    assertThat(redigerApplication("DOCUMENT_A_SIGNER", "en", CONTENU_MAX).sujet())
        .isEqualTo("Document to sign and issue · DEM-2026-000123");
    assertThat(premierParagraphe(redigerApplication("COMPLEMENT_SANS_REPONSE", "fr", CONTENU_MAX)))
        .isEqualTo(
            "À faire\u00a0: relancer le demandeur, ou clore le complément avec un motif."
                + " Le clore sans réponse rejette la demande.");
  }

  /** D2, R3 : une référence ne se coupe jamais en fin de ligne dans l'e-mail, titre compris. */
  @Test
  void lesReferencesSontInsecablesDansLEmail() {
    MiseEnPageCourriel page = new MiseEnPageCourriel(redacteur);
    Message m = redacteur.rediger(notification("DOSSIER_AU_PARAPHEUR", "fr", CONTENU_MAX));
    String html = page.html(m, "fr");
    // Titre (h1) et texte : chaque mention visible du numéro est insécable ; seule la balise
    // <title> (onglet, jamais coupée) le garde tel quel.
    int mentions = html.split("DEM-2026-000123", -1).length - 1;
    long insecables =
        java.util.regex.Pattern.compile(
                "<span style=\"white-space: nowrap\"\\s*>DEM-2026-000123</span\\s*>")
            .matcher(html)
            .results()
            .count();
    assertThat(insecables).isGreaterThanOrEqualTo(2).isEqualTo(mentions - 1L);
    assertThat(html).contains("<title>Dossier au parapheur · DEM-2026-000123</title>");
    assertThat(MiseEnPageCourriel.segments("Reçu REC-2026-000001 et PEX-2026-0001."))
        .containsExactly(
            new MiseEnPageCourriel.Segment("Reçu ", false),
            new MiseEnPageCourriel.Segment("REC-2026-000001", true),
            new MiseEnPageCourriel.Segment(" et ", false),
            new MiseEnPageCourriel.Segment("PEX-2026-0001", true),
            new MiseEnPageCourriel.Segment(".", false));
  }

  /**
   * Bloquant de relecture (L-25) : une notification d'agent dit « Traité » quand le dossier a
   * quitté la file annoncée ; à deux actions, seule celle qui reste est dite. L'e-mail ne change
   * pas.
   */
  @Test
  void uneNotificationDAgentDitTraiteQuandLeDossierAQuitteSaFile() {
    Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
    contenu.put("autres", List.of("AVIS_INSTANCES_A_ENREGISTRER"));
    NotificationAEnvoyer n = notification("AVIS_TECHNIQUE_ATTENDU", "fr", contenu);
    assertThat(premierParagraphe(redacteur.redigerPourApplication(n, List.of())))
        .isEqualTo("Traité\u00a0: cette action n’est plus attendue de vous.");
    assertThat(
            premierParagraphe(
                redacteur.redigerPourApplication(
                    notification("AVIS_TECHNIQUE_ATTENDU", "en", contenu), List.of())))
        .isEqualTo("Done: this action is no longer expected from you.");
    assertThat(
            premierParagraphe(
                redacteur.redigerPourApplication(n, List.of("AVIS_INSTANCES_A_ENREGISTRER"))))
        .isEqualTo(
            "À faire\u00a0: enregistrer l’avis de chaque instance consultée, avec sa date, son"
                + " motif et sa copie jointe.");
    // Le contexte du dossier reste ; l'e-mail, envoyé, annonce toujours les deux actions.
    assertThat(redacteur.redigerPourApplication(n, List.of()).texte())
        .contains("est à l’instruction");
    assertThat(redacteur.rediger(n).texte()).contains("rendre l’avis technique");
  }

  /** Complément reçu avec les files du même passage : leurs actions, sans redite. */
  @Test
  void unComplementRecuAnnonceLesFilesOuLeDossierEntre() {
    Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
    contenu.put("actions", List.of("DOSSIER_A_EXAMINER"));
    assertThat(premierParagraphe(redigerApplication("COMPLEMENT_RECU", "fr", contenu)))
        .isEqualTo(
            "À faire\u00a0: vérifier les pièces, puis déclarer le dossier recevable ou demander"
                + " un complément.");
    assertThat(premierParagraphe(redigerApplication("COMPLEMENT_RECU", "fr", CONTENU_MAX)))
        .isEqualTo(
            "À faire\u00a0: vérifier les pièces reçues, puis reprendre l’examen du dossier.");
  }

  /** La liste dit quel dossier arrive : sigle, document dans la langue, demandeur. */
  @Test
  void leDossierDUneNotificationDAgentEstNomme() {
    Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
    contenu.put("sigle", "PR");
    assertThat(RedacteurNotifications.dossier(contenu, "fr", "Aïssatou Diallo"))
        .isEqualTo("PR · Autorisation d'exploitation de carrière permanente · Aïssatou Diallo");
    assertThat(RedacteurNotifications.dossier(contenu, "en", null))
        .isEqualTo("PR · Permanent quarry operating authorisation");
    contenu.remove("sigle");
    assertThat(RedacteurNotifications.dossier(contenu, "fr", "Aïssatou Diallo")).isNull();
  }

  /**
   * US-01.10 : le courriel d'une organisation ouvre l'écran du contenu, jamais une autre origine.
   */
  @Test
  void leLienDUneNotificationDOrganisationEstLeCheminDuContenu() {
    assertThat(lienOrganisation("/organisation")).isEqualTo("http://localhost:3001/organisation");
    assertThat(lienOrganisation("/organisations/7"))
        .isEqualTo("http://localhost:3001/organisations/7");
    assertThat(lienOrganisation("//pirate.test")).isNull();
    assertThat(lienOrganisation("https://pirate.test")).isNull();
  }

  /**
   * Lot N1 (V66) : le courriel du Responsable fiscal ouvre « À vérifier », où la décision se prend,
   * même si le paiement est celui d'un dossier ; sans chemin sûr, le dossier.
   */
  @Test
  void unCheminDuContenuPasseAvantLeDossier() {
    Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
    contenu.put("chemin", "/a-verifier");
    assertThat(redacteur.rediger(notification("PAIEMENT_A_CONTROLER", "fr", contenu)).lienSuivi())
        .isEqualTo("http://localhost:3001/a-verifier");
    contenu.put("chemin", "/\\pirate.test");
    assertThat(redacteur.rediger(notification("PAIEMENT_A_CONTROLER", "fr", contenu)).lienSuivi())
        .isEqualTo("http://localhost:3001/demandes/42");
  }

  /**
   * Lot N1 (V66) : chaque cas du paiement à vérifier se rédige en FR et EN, avec ses seules
   * décisions possibles (RegleEcarts) ; sans montant reçu confirmé, le texte n'en cite aucun.
   */
  @Test
  void chaqueCasDuPaiementAVerifierSeRedige() {
    for (String variante : List.of("", "superieur", "rejet", "rejetComplement")) {
      Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
      if (!variante.isEmpty()) {
        contenu.put("variante", variante);
      }
      if ("rejet".equals(variante)) {
        contenu.remove("montant_recu_gnf");
      }
      for (String langue : List.of("fr", "en")) {
        Message m = redigerApplication("PAIEMENT_A_CONTROLER", langue, contenu);
        assertThat(m.texte()).as(variante + " " + langue).doesNotContain("{");
        assertThat(redacteur.rediger(notification("PAIEMENT_A_CONTROLER", langue, contenu)).sms())
            .hasSizeLessThanOrEqualTo(RegleEssais.LONGUEUR_SMS_MAX);
      }
    }
    Map<String, Object> rejet = new HashMap<>(CONTENU_MAX);
    rejet.remove("montant_recu_gnf");
    rejet.put("variante", "rejet");
    assertThat(premierParagraphe(redigerApplication("PAIEMENT_A_CONTROLER", "fr", rejet)))
        .isEqualTo(
            "À faire\u00a0: rejeter le paiement avec un motif. Seul le rejet motivé est possible.");
    assertThat(premierParagraphe(redigerApplication("PAIEMENT_A_CONTROLER", "fr", CONTENU_MAX)))
        .startsWith("À faire\u00a0: demander le complément ou rejeter le paiement");
  }

  /**
   * Lot N1 (V67) : le récapitulatif d'un relevé s'accorde au singulier et n'annonce que les
   * décisions possibles (variante) ; son premier paragraphe ne répète pas le titre.
   */
  @Test
  void leRecapitulatifDUnReleveSAccordeEtNAnnonceQueLesDecisionsPossibles() {
    Map<String, Object> un = new HashMap<>(CONTENU_MAX);
    un.put("nombre", 1);
    un.put("variante", "classer");
    Message fr = redigerApplication("RELEVE_A_DECIDER", "fr", un);
    assertThat(fr.sujet()).isEqualTo("Relevé bancaire\u00a0: 1 ligne à décider");
    assertThat(premierParagraphe(fr)).isEqualTo("À faire\u00a0: classer sans suite avec un motif.");
    assertThat(fr.texte()).contains("contient 1 ligne que").contains("du 28/11/2026");
    Message en = redigerApplication("RELEVE_A_DECIDER", "en", un);
    assertThat(en.sujet()).isEqualTo("Bank statement: 1 line to decide");
    assertThat(redacteur.rediger(notification("RELEVE_A_DECIDER", "fr", un)).sms())
        .isEqualTo("e-mine : releve bancaire, 1 ligne a decider.");

    for (String variante :
        List.of("", "associer", "rembourser", "classer", "rattacher", "rattacherAssocier")) {
      Map<String, Object> contenu = new HashMap<>(CONTENU_MAX);
      if (!variante.isEmpty()) {
        contenu.put("variante", variante);
      }
      for (String langue : List.of("fr", "en")) {
        Message m = redigerApplication("RELEVE_A_DECIDER", langue, contenu);
        assertThat(m.sujet()).as(variante + " " + langue).contains("999");
        assertThat(premierParagraphe(m)).doesNotContain(m.sujet()).doesNotContain("{");
      }
    }
    Map<String, Object> associer = new HashMap<>(CONTENU_MAX);
    associer.put("variante", "associer");
    assertThat(premierParagraphe(redigerApplication("RELEVE_A_DECIDER", "fr", associer)))
        .isEqualTo(
            "À faire\u00a0: associer au virement en cours du même montant s’il y en a un, ou classer"
                + " sans suite avec un motif.");
    // V68 : un complément probable qui couvre le reste se rattache à son paiement.
    Map<String, Object> rattacher = new HashMap<>(CONTENU_MAX);
    rattacher.put("variante", "rattacher");
    assertThat(premierParagraphe(redigerApplication("RELEVE_A_DECIDER", "fr", rattacher)))
        .isEqualTo(
            "À faire\u00a0: rattacher à son paiement le versement qui couvre le reste d’un"
                + " complément attendu, proposer le remboursement ou classer sans suite avec un"
                + " motif, selon la ligne.");
    // Mention des montants différents seulement si le contenu la cite (relevé qui en contient).
    assertThat(redigerApplication("RELEVE_A_DECIDER", "fr", associer).texte())
        .doesNotContain("signalés à part");
    associer.put("mentions", List.of("montantsDifferents"));
    for (String langue : List.of("fr", "en")) {
      assertThat(redigerApplication("RELEVE_A_DECIDER", langue, associer).texte())
          .contains(
              "fr".equals(langue) ? "signalés à part, un par un" : "reported to you separately");
      assertThat(redacteur.rediger(notification("RELEVE_A_DECIDER", langue, associer)).texte())
          .contains(
              "fr".equals(langue) ? "signalés à part, un par un" : "reported to you separately");
    }
    // Le courriel ouvre « À vérifier » ; sans dossier ni chemin, aucun lien inventé.
    Map<String, Object> sansDossier = new HashMap<>(CONTENU_MAX);
    sansDossier.put("chemin", "/a-verifier");
    assertThat(redacteur.rediger(notification("RELEVE_A_DECIDER", "fr", sansDossier)).lienSuivi())
        .isEqualTo("http://localhost:3001/a-verifier");
  }

  /**
   * Lot N1 (V67) : complément non rapproché à l'échéance, rejet motivé ou attente, rien
   * d'automatique.
   */
  @Test
  void leComplementEchuRestePrudentEtFaitDeciderDAbordUneLigneDeReleve() {
    // Sans ligne de relevé connue : prudent, « non rapproché » n'affirme pas « non versé ».
    Message m = redigerApplication("COMPLEMENT_ECHU", "fr", CONTENU_MAX);
    assertThat(premierParagraphe(m))
        .isEqualTo(
            "À faire\u00a0: vérifier les lignes de relevé, puis rejeter le paiement avec un motif ou"
                + " attendre le reste. La plateforme ne rejette rien d’elle-même.");
    assertThat(m.texte())
        .contains("Aucun complément n’est rapproché à ce jour")
        .contains("échéance du 12/12/2026 dépassée")
        .doesNotContain("n’a pas été reçu");
    assertThat(premierParagraphe(redigerApplication("COMPLEMENT_ECHU", "en", CONTENU_MAX)))
        .startsWith("To do: check the statement lines, then reject the payment");

    // Une ligne de relevé non décidée porte sur le paiement : la décider d'abord, pas de rejet.
    Map<String, Object> ligne = new HashMap<>(CONTENU_MAX);
    ligne.put("variante", "ligne");
    for (String langue : List.of("fr", "en")) {
      Message l = redigerApplication("COMPLEMENT_ECHU", langue, ligne);
      assertThat(premierParagraphe(l))
          .as(langue)
          .startsWith(
              "fr".equals(langue) ? "À faire\u00a0: décider d’abord" : "To do: first decide")
          .doesNotContain(
              "fr".equals(langue)
                  ? "rejeter le paiement avec un motif"
                  : "reject the payment with a reason");
      assertThat(l.sujet()).contains("fr".equals(langue) ? "ligne de relevé" : "statement line");
      assertThat(redacteur.rediger(notification("COMPLEMENT_ECHU", langue, ligne)).sms())
          .hasSizeLessThanOrEqualTo(RegleEssais.LONGUEUR_SMS_MAX);
    }
  }

  private String lienOrganisation(String chemin) {
    Map<String, Object> contenu = new HashMap<>();
    contenu.put("raison_sociale", "Horizon Invest SARL");
    contenu.put("chemin", chemin);
    return redacteur
        .rediger(
            new NotificationAEnvoyer(
                1L,
                "email",
                "ORGANISATION_VERIFIEE",
                contenu,
                1,
                "a.diallo@exemple.test",
                null,
                "fr",
                "Aïssatou",
                null,
                null))
        .lienSuivi();
  }

  private Message redigerApplication(String modele, String langue, Map<String, Object> contenu) {
    return redacteur.redigerPourApplication(notification(modele, langue, contenu));
  }

  private static String premierParagraphe(Message m) {
    return m.texte().split("\\n\\s*\\n")[0];
  }

  private static NotificationAEnvoyer notification(
      String modele, String langue, Map<String, Object> contenu) {
    return new NotificationAEnvoyer(
        1L,
        "email",
        modele,
        contenu,
        1,
        "a.diallo@exemple.test",
        "+224600000000",
        langue,
        "Aïssatou",
        42L,
        "DEM-2026-000123");
  }
}
