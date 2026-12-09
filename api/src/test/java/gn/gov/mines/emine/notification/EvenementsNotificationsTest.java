package gn.gov.mines.emine.notification;

import static gn.gov.mines.emine.support.Personas.DIRECTEUR;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR_2;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.notification.application.ServiceEnvoiNotifications;
import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.DemandesDeTest;
import gn.gov.mines.emine.support.PasserellesNotificationDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.TestIntegration;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

/**
 * US-07.2 : le demandeur est notifié à chaque changement d'étape et pour chaque événement de
 * paiement, par les canaux paramétrés de l'événement (SMS, e-mail, application), dans sa langue ;
 * il consulte ses notifications dans l'application et les marque comme lues.
 */
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class EvenementsNotificationsTest extends TestIntegration {

  @Autowired MockMvc mvc;
  @Autowired ServiceEnvoiNotifications envoi;
  @Autowired PasserellesNotificationDeTest passerelles;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  /**
   * Canaux par défaut rétablis (V24, V31, V37, V57, V62, V66) : les autres tests en dépendent (SMS
   * là où l'usager doit agir et aux étapes clés ; Ministre et CPDM prévenus dans l'application).
   */
  @AfterAll
  void retablirLesCanaux() throws Exception {
    executer(
        "UPDATE notification_evenement SET interne = true,"
            + " email = modele NOT IN ('ORGANISATION_A_VERIFIER', 'NOUVELLE_DEMANDE'),"
            + " sms = modele IN ('COMPLEMENT_DEMANDE', 'COMPLEMENT_RELANCE', 'DECISION_DROITS',"
            + " 'REFERENCE_EXPIRE_BIENTOT', 'DOCUMENT_DELIVRE', 'RAPPEL_PAIEMENT_DROITS',"
            + " 'PAIEMENT_COMPLEMENT', 'PAIEMENT_REJETE', 'DEMANDE_DEPOSEE', 'PAIEMENT_CONFIRME',"
            + " 'DECISION_FAVORABLE', 'DEMANDE_REJETEE')");
  }

  @BeforeEach
  void viderBoite() throws Exception {
    executer("UPDATE notification SET statut = 'envoyee' WHERE statut = 'en_attente'");
    executer("UPDATE notification_evenement SET sms = true, email = true, interne = true");
    passerelles.reinitialiser();
  }

  @Test
  void chaqueChangementDEtapeNotifieLeDemandeurParSmsEmailEtApplication() throws Exception {
    long id = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(id, "deposee");
    payer(id, "FRAIS_DOSSIER", 5_000_000);
    DemandesDeTest.changerStatut(id, "recevable");
    DemandesDeTest.avisRendus(id);
    DemandesDeTest.changerStatut(id, "decision");
    payer(id, "DROITS", 15_000_000);
    DemandesDeTest.changerStatut(id, "delivree");

    assertThat(modeles(id))
        .containsExactly(
            "DEMANDE_DEPOSEE",
            "PAIEMENT_CONFIRME",
            "DEMANDE_RECEVABLE",
            "DECISION_DROITS",
            "PAIEMENT_CONFIRME",
            "DOCUMENT_DELIVRE");
    for (String canal : List.of("sms", "email", "interne")) {
      assertThat(compter(id, canal)).as(canal).isEqualTo(6);
    }
    // Toutes se rédigent avec le contenu réel écrit par la base, et partent (les agents prévenus
    // des passages de main ont leur test : NotificationsAgentsTest, US-07.8).
    assertThat(envoi.envoyerDues()).isGreaterThanOrEqualTo(12);
    assertThat(
            valeur(
                "SELECT count(*) FROM notification n JOIN demande d ON d.id = n.demande_id"
                    + " AND d.demandeur_id = n.destinataire_id WHERE n.demande_id = "
                    + id
                    + " AND n.canal <> 'interne' AND n.statut = 'envoyee'"))
        .isEqualTo(12);
    assertThat(erreurs(id)).isZero();
    assertThat(passerelles.courriels)
        .anySatisfy(c -> assertThat(c).contains("droits de 15 000 000 GNF").doesNotContain("{"))
        .anySatisfy(c -> assertThat(c).contains("Permis d’exploitation industrielle"));
  }

  @Test
  void unDocumentSansDroitsAnnonceLaDecisionFavorableEtUnRejetDonneLeMotif() throws Exception {
    long attestation = DemandesDeTest.brouillon(INVESTISSEUR, "EXC");
    DemandesDeTest.changerStatut(attestation, "deposee");
    payer(attestation, "ATTESTATION", 200_000);
    DemandesDeTest.changerStatut(attestation, "recevable");
    DemandesDeTest.avisRendus(attestation);
    DemandesDeTest.changerStatut(attestation, "decision", "droits_payes");
    assertThat(modeles(attestation))
        .containsExactly(
            "DEMANDE_DEPOSEE", "PAIEMENT_CONFIRME", "DEMANDE_RECEVABLE", "DECISION_FAVORABLE");

    long rejetee = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    executer(
        "UPDATE demande SET statut = 'rejetee', motif_rejet = 'Périmètre en chevauchement.'"
            + " WHERE id = "
            + rejetee);
    assertThat(modeles(rejetee)).containsExactly("DEMANDE_REJETEE");
    envoi.envoyerDues();
    assertThat(passerelles.courriels)
        .anySatisfy(c -> assertThat(c).contains("Motif : Périmètre en chevauchement."));
  }

  @Test
  void lesCanauxDeChaqueEvenementSontParametrables() throws Exception {
    executer("UPDATE notification_evenement SET sms = false WHERE modele = 'DEMANDE_DEPOSEE'");
    long id = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(id, "deposee");

    assertThat(compter(id, "sms")).isZero();
    assertThat(compter(id, "email")).isEqualTo(1);
    assertThat(compter(id, "interne")).isEqualTo(1);
  }

  @Test
  void lesEvenementsDePaiementAVerifierRembourseEtReferenceProcheDeLExpirationSontNotifies()
      throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String virement = paiementVirement(id, "now() + interval '1 day'");
    // Un virement déjà déclaré (en attente du relevé) n'est jamais alerté (US-04.7, V29).
    long declare = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatutPaiement(
        paiementVirement(declare, "now() + interval '1 day'"), "en_attente");

    // J-2 : une seule alerte par référence non déclarée, même si la tâche repasse.
    assertThat(envoi.alerterReferencesExpirantes()).isEqualTo(1);
    assertThat(envoi.alerterReferencesExpirantes()).isZero();
    assertThat(modeles(declare)).isEmpty();

    DemandesDeTest.changerStatutPaiement(virement, "en_attente", "a_verifier");
    long autre = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String paye = paiementVirement(autre, "now() + interval '7 days'");
    DemandesDeTest.changerStatutPaiement(
        paye, "en_attente", "paye", "remboursement_demande", "rembourse");

    assertThat(modeles(id)).containsExactly("REFERENCE_EXPIRE_BIENTOT", "PAIEMENT_A_VERIFIER");
    assertThat(modeles(autre)).containsExactly("PAIEMENT_CONFIRME", "REMBOURSEMENT");
    envoi.envoyerDues();
    assertThat(erreurs(id) + erreurs(autre)).isZero();
  }

  @Test
  void uneReferenceTresorPayDeQuinzeMinutesNEstJamaisConcerneeParLAlerteJ2() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    executer(
        "INSERT INTO paiement (demande_id, objet, moyen, montant_gnf, payeur_id)"
            + " SELECT "
            + id
            + ", 'FRAIS_DOSSIER', 'TRESORPAY', 5000000, demandeur_id FROM demande WHERE id = "
            + id);
    envoi.alerterReferencesExpirantes();
    assertThat(modeles(id)).isEmpty();
  }

  @Test
  void chaqueModeleRedigeAUnEvenementParametreEtInversement() throws Exception {
    Properties p = new Properties();
    try (Reader r =
        new InputStreamReader(
            getClass().getClassLoader().getResourceAsStream("messages/notifications.properties"),
            StandardCharsets.UTF_8)) {
      p.load(r);
    }
    Set<String> modeles = new TreeSet<>();
    p.stringPropertyNames().stream()
        .filter(c -> !c.startsWith("commun."))
        .forEach(c -> modeles.add(c.substring(0, c.indexOf('.'))));
    assertThat(modeles).isEqualTo(evenements());
  }

  @Test
  void leDemandeurConsulteSesNotificationsDansSaLangueEtLesMarqueCommeLues() throws Exception {
    long id = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(id, "deposee");
    long notification = derniere(id);

    String non =
        mvc.perform(get("/api/v1/notifications/compteurs").with(investisseur()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(non).contains("\"aFaire\"");

    mvc.perform(get("/api/v1/notifications").param("taille", "10").with(investisseur()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.elements[0].id").value(notification))
        .andExpect(jsonPath("$.elements[0].modele").value("DEMANDE_DEPOSEE"))
        .andExpect(
            jsonPath("$.elements[0].titre")
                .value(org.hamcrest.Matchers.startsWith("Demande déposée · DEM-")))
        .andExpect(
            jsonPath("$.elements[0].texte")
                .value(org.hamcrest.Matchers.containsString("Prochaine étape")))
        .andExpect(jsonPath("$.elements[0].demandeId").value(id))
        .andExpect(jsonPath("$.elements[0].lue").value(false));

    mvc.perform(get("/api/v1/notifications").header("Accept-Language", "en").with(investisseur()))
        .andExpect(
            jsonPath("$.elements[0].titre")
                .value(org.hamcrest.Matchers.startsWith("Request submitted · DEM-")));

    // Un autre usager ne la voit pas et ne peut pas la marquer.
    mvc.perform(get("/api/v1/notifications").with(jeton(INVESTISSEUR_2, "INVESTISSEUR")))
        .andExpect(jsonPath("$.elements[?(@.id == " + notification + ")]").isEmpty());
    mvc.perform(
            post("/api/v1/notifications/" + notification + "/lue")
                .with(jeton(INVESTISSEUR_2, "INVESTISSEUR")))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("SYS-002"));
    // Ni un agent : les notifications sont personnelles.
    mvc.perform(get("/api/v1/notifications").with(jeton(DIRECTEUR, "DIRECTEUR")))
        .andExpect(jsonPath("$.elements[?(@.id == " + notification + ")]").isEmpty());

    mvc.perform(post("/api/v1/notifications/" + notification + "/lue").with(investisseur()))
        .andExpect(status().isNoContent());
    mvc.perform(get("/api/v1/notifications").param("taille", "10").with(investisseur()))
        .andExpect(jsonPath("$.elements[0].lue").value(true));

    // Tout marquer comme lu ne marque que les informations : il ne reste de non lu que ce qui est à
    // faire (le nombre rendu), et la cloche n'annonce plus aucune information non lue.
    long nonLuesAFaire = 0;
    for (var ligne : lire("/api/v1/notifications?vue=a-faire&taille=100").path("elements")) {
      if (!ligne.path("lue").asBoolean()) {
        nonLuesAFaire++;
      }
    }
    mvc.perform(post("/api/v1/notifications/lues").with(investisseur()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.nombre").value(nonLuesAFaire));
    assertThat(compteur("informationsNonLues")).isZero();
  }

  @Test
  void lesDroitsAPayerAnnoncentLeMontantEtLActionTantQuElleEstAttendue() throws Exception {
    long id = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(id, "deposee");
    payer(id, "FRAIS_DOSSIER", 5_000_000);
    DemandesDeTest.changerStatut(id, "recevable");
    DemandesDeTest.avisRendus(id);
    DemandesDeTest.changerStatut(id, "decision");
    String droits = "$.elements[?(@.demandeId == " + id + " && @.modele == 'DECISION_DROITS')]";
    mvc.perform(get("/api/v1/notifications").param("taille", "50").with(investisseur()))
        .andExpect(jsonPath(droits + ".montantGnf").value(15_000_000))
        .andExpect(jsonPath(droits + ".action").value("payer-droits"));
    payer(id, "DROITS", 15_000_000);
    // Une fois payés, la notification redevient un simple historique.
    mvc.perform(get("/api/v1/notifications").param("taille", "50").with(investisseur()))
        .andExpect(
            jsonPath(droits + ".action").value(org.hamcrest.Matchers.contains((Object) null)));
  }

  /**
   * US-07.8 : la cloche ne compte que les actions à faire ; « À faire » et « Pour information » se
   * partagent toutes les notifications ; lire ne fait pas disparaître une action.
   */
  @Test
  void laClocheNeCompteQueLesActionsAFaireEtAucuneNotificationNEstPerdue() throws Exception {
    long avant = compteur("aFaire");
    long id = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(id, "deposee");
    long depot = derniere(id);
    // Les frais sont à payer : une action, portée par le message du dépôt.
    assertThat(compteur("aFaire")).isEqualTo(avant + 1);
    verifierVue("a-faire", depot, "payer-frais");

    // Tout marquer comme lu ne retire rien de ce qui reste à faire, ni ne le marque lu.
    mvc.perform(post("/api/v1/notifications/lues").with(investisseur())).andExpect(status().isOk());
    assertThat(compteur("aFaire")).isEqualTo(avant + 1);
    assertThat(compteur("informationsNonLues")).isZero();
    mvc.perform(get("/api/v1/notifications").param("taille", "100").with(investisseur()))
        .andExpect(
            jsonPath("$.elements[?(@.id == " + depot + ")].lue")
                .value(org.hamcrest.Matchers.contains(false)));

    // Frais payés : plus rien à faire ; le dépôt (jamais lu) et le reçu sont « pour information »,
    // non lus, sans pastille.
    payer(id, "FRAIS_DOSSIER", 5_000_000);
    assertThat(compteur("aFaire")).isEqualTo(avant);
    assertThat(compteur("informationsNonLues")).isEqualTo(2);
    verifierVue("information", depot, null);

    // Complément demandé, puis rappel : une seule action, sur le message le plus récent.
    complement(id, "COMPLEMENT_DEMANDE");
    complement(id, "COMPLEMENT_RELANCE");
    DemandesDeTest.changerStatut(id, "complement_requis");
    assertThat(compteur("aFaire")).isEqualTo(avant + 1);
    verifierVue("a-faire", derniere(id), "completer");

    // « À faire » + « Pour information » = toutes, en nombre comme en liste.
    long aFaire = total("a-faire");
    // La pastille compte les dossiers (« À traiter »), la liste les notifications qui les portent.
    assertThat(compteur("aFaire")).isEqualTo(aTraiter()).isGreaterThanOrEqualTo(aFaire);
    assertThat(aFaire + total("information")).isEqualTo(compteur("toutes"));
    mvc.perform(get("/api/v1/notifications").param("vue", "autre").with(investisseur()))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"));
  }

  /**
   * La pastille de l'usager ne dépend pas d'une notification : sans notification (reprise de
   * données), elle compte les mêmes dossiers que « À traiter » (une action par dossier).
   */
  @Test
  void laPastilleDeLUsagerSuitLaRegleATraiterMemeSansNotificationInterne() throws Exception {
    long id = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(id, "deposee");
    executer("DELETE FROM notification WHERE canal = 'interne' AND demande_id = " + id);
    assertThat(derniereOuZero(id)).isZero();
    assertThat(compteur("aFaire")).isEqualTo(aTraiter());
    long avant = compteur("aFaire");
    // Frais payés : le dossier sort de « À traiter » et de la pastille, sans notification non plus.
    payer(id, "FRAIS_DOSSIER", 5_000_000);
    executer("DELETE FROM notification WHERE canal = 'interne' AND demande_id = " + id);
    assertThat(compteur("aFaire")).isEqualTo(aTraiter()).isEqualTo(avant - 1);
  }

  /**
   * Chez l'agent aussi, la pastille compte les dossiers « À traiter », avec ou sans notification
   * (arrivée par reprise de données, agent arrivé après le dossier) : « l'usager voit toujours ce
   * qu'il doit faire ».
   */
  @Test
  void laPastilleDUnAgentCompteLesDossiersATraiterMemeSansNotification() throws Exception {
    var guichet = jeton(Personas.GUICHET, "GUICHET");
    long avant = compteurDe(guichet, "aFaire");
    long id = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(id, "deposee");
    payer(id, "FRAIS_DOSSIER", 5_000_000);
    // Frais payés : le dossier est à examiner, le guichet en est prévenu.
    assertThat(compteurDe(guichet, "aFaire")).isEqualTo(avant + 1);
    executer(
        "DELETE FROM notification WHERE canal = 'interne' AND demande_id = "
            + id
            + " AND destinataire_id <> (SELECT demandeur_id FROM demande WHERE id = "
            + id
            + ")");
    // Sans aucune notification, la pastille le compte toujours, comme « À traiter ».
    assertThat(compteurDe(guichet, "aFaire")).isEqualTo(avant + 1);
    assertThat(lire(guichet, "/api/v1/demandes/a-traiter").path("total").asLong())
        .isGreaterThanOrEqualTo(1);
  }

  /** Sur la vue « Toutes », les actions à faire passent avant l'historique, même plus anciennes. */
  @Test
  void surLaVueToutesLesActionsAFaireViennentAvantLHistorique() throws Exception {
    long ancien = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(ancien, "deposee");
    long depot = derniere(ancien);
    // Un dossier plus récent, payé : ses messages sont « pour information », plus récents.
    long recent = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(recent, "deposee");
    payer(recent, "FRAIS_DOSSIER", 5_000_000);
    var elements = lire("/api/v1/notifications?taille=100").path("elements");
    assertThat(elements.get(0).path("action").isNull()).isFalse();
    assertThat(elements.get(0).path("id").asLong()).isEqualTo(depot);
    // Après les actions à faire, le reste suit sans en mêler une autre.
    boolean fini = false;
    for (var e : elements) {
      boolean aFaire = !e.path("action").isNull();
      assertThat(fini && aFaire).as("une action à faire après l'historique").isFalse();
      fini |= !aFaire;
    }
  }

  /**
   * Cloche et « À traiter » disent la même chose pour chaque agent : la pastille compte au moins
   * tous les dossiers de « À traiter » (plus les actions hors dossier : paiement à vérifier,
   * relevé…), jamais moins. La liste « À faire » et l'encadré des actions sans notification rendent
   * exactement le nombre de la pastille.
   */
  @Test
  void laClocheDesAgentsNeCompteJamaisMoinsQueLeurATraiter() throws Exception {
    // Des dossiers à traiter pour le guichet, le Ministre, le Secrétaire général…
    long id = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(id, "deposee");
    payer(id, "FRAIS_DOSSIER", 5_000_000);
    for (String[] profil :
        new String[][] {
          {Personas.GUICHET, "GUICHET"},
          {Personas.DNM, "DNM"},
          {Personas.DIRECTEUR, "DIRECTEUR"},
          {Personas.MINISTRE, "MINISTRE"},
          {Personas.SECRETAIRE_GENERAL, "SECRETAIRE_GENERAL"},
          {Personas.FISCAL, "FISCAL"}
        }) {
      String persona = profil[1];
      var qui = jeton(profil[0], persona);
      long cloche = compteurDe(qui, "aFaire");
      var reponse =
          mvc.perform(get("/api/v1/demandes/a-traiter").with(qui)).andReturn().getResponse();
      long aTraiter =
          reponse.getStatus() == 200
              ? tools.jackson.databind.json.JsonMapper.builder()
                  .build()
                  .readTree(reponse.getContentAsString())
                  .path("total")
                  .asLong()
              : 0;
      // Pas de Math.max : un agent dont la cloche compte moins que « À traiter » masque du travail.
      assertThat(cloche).as("cloche de %s", persona).isGreaterThanOrEqualTo(aTraiter);
      var page = lire(qui, "/api/v1/notifications?vue=a-faire&taille=100");
      assertThat(page.path("aFaire").asLong()).as("en-tête de %s", persona).isEqualTo(cloche);
      assertThat(page.path("total").asLong() + page.path("sansNotification").asLong())
          .as("lignes + encadré de %s", persona)
          .isEqualTo(cloche);
    }
  }

  private long compteurDe(
      org.springframework.test.web.servlet.request.RequestPostProcessor qui, String champ)
      throws Exception {
    return lire(qui, "/api/v1/notifications/compteurs").path(champ).asLong();
  }

  private long aTraiter() throws Exception {
    return lire("/api/v1/demandes/a-traiter").path("total").asLong();
  }

  private static long derniereOuZero(long demande) throws SQLException {
    return valeur(
        "SELECT coalesce(max(id), 0) FROM notification WHERE canal = 'interne' AND demande_id = "
            + demande);
  }

  /** La notification figure dans la vue, avec l'action attendue (ou aucune). */
  private void verifierVue(String vue, long notification, String action) throws Exception {
    String ligne = "$.elements[?(@.id == " + notification + ")]";
    mvc.perform(
            get("/api/v1/notifications")
                .param("vue", vue)
                .param("taille", "100")
                .with(investisseur()))
        .andExpect(status().isOk())
        .andExpect(jsonPath(ligne + ".action").value(org.hamcrest.Matchers.contains(action)));
  }

  private long compteur(String champ) throws Exception {
    return lire("/api/v1/notifications/compteurs").path(champ).asLong();
  }

  private long total(String vue) throws Exception {
    return lire("/api/v1/notifications?vue=" + vue).path("total").asLong();
  }

  private tools.jackson.databind.JsonNode lire(String adresse) throws Exception {
    return lire(investisseur(), adresse);
  }

  private tools.jackson.databind.JsonNode lire(
      org.springframework.test.web.servlet.request.RequestPostProcessor qui, String adresse)
      throws Exception {
    String corps =
        mvc.perform(get(adresse).with(qui))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    return tools.jackson.databind.json.JsonMapper.builder().build().readTree(corps);
  }

  private static void complement(long demande, String modele) throws SQLException {
    executer(
        "SELECT fn_notifier(demandeur_id, '"
            + modele
            + "', id, NULL, fn_contenu_demande(id) || jsonb_build_object('pieces', 'Statuts',"
            + " 'dateLimite', '2027-01-31')) FROM demande WHERE id = "
            + demande);
  }

  // --- Outils ---------------------------------------------------------------------------------

  private static org.springframework.test.web.servlet.request.RequestPostProcessor investisseur() {
    return jeton(INVESTISSEUR, "INVESTISSEUR");
  }

  /** Paiement payé par le demandeur (les triggers notifient le payeur). */
  private static void payer(long demande, String objet, long montant) throws SQLException {
    String reference;
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO paiement (demande_id, objet, moyen, montant_gnf, payeur_id)"
                    + " SELECT ?, ?::objet_paiement, 'TRESORPAY', ?, demandeur_id"
                    + " FROM demande WHERE id = ? RETURNING reference")) {
      ps.setLong(1, demande);
      ps.setString(2, objet);
      ps.setLong(3, montant);
      ps.setLong(4, demande);
      ResultSet rs = ps.executeQuery();
      rs.next();
      reference = rs.getString(1);
    }
    DemandesDeTest.changerStatutPaiement(reference, "en_attente", "paye");
  }

  /** Virement de frais dont la référence expire à l'instant donné ; renvoie sa référence. */
  private static String paiementVirement(long demande, String expiration) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO paiement (demande_id, objet, moyen, montant_gnf, payeur_id,"
                    + " date_expiration)"
                    + " SELECT ?, 'FRAIS_DOSSIER', 'VIREMENT', 5000000, demandeur_id, "
                    + expiration
                    + " FROM demande WHERE id = ? RETURNING reference")) {
      ps.setLong(1, demande);
      ps.setLong(2, demande);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getString(1);
    }
  }

  /** Modèles notifiés au demandeur pour la demande (canal e-mail), dans l'ordre. */
  private static List<String> modeles(long demande) throws SQLException {
    List<String> modeles = new ArrayList<>();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT modele FROM notification WHERE demande_id = ? AND canal = 'email'"
                    + " AND destinataire_id = (SELECT demandeur_id FROM demande WHERE id = ?)"
                    + " ORDER BY id")) {
      ps.setLong(1, demande);
      ps.setLong(2, demande);
      ResultSet rs = ps.executeQuery();
      while (rs.next()) {
        modeles.add(rs.getString(1));
      }
    }
    return modeles;
  }

  private static Set<String> evenements() throws SQLException {
    Set<String> e = new TreeSet<>();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement("SELECT modele FROM notification_evenement")) {
      ResultSet rs = ps.executeQuery();
      while (rs.next()) {
        e.add(rs.getString(1));
      }
    }
    return e;
  }

  private static long compter(long demande, String canal) throws SQLException {
    return valeur(
        "SELECT count(*) FROM notification n JOIN demande d ON d.id = n.demande_id"
            + " AND d.demandeur_id = n.destinataire_id WHERE n.demande_id = "
            + demande
            + " AND n.canal = '"
            + canal
            + "'");
  }

  private static long erreurs(long demande) throws SQLException {
    return valeur(
        "SELECT count(*) FROM notification WHERE demande_id = "
            + demande
            + " AND derniere_erreur IS NOT NULL");
  }

  /** Dernière notification du demandeur (les agents prévenus du même dossier n'en sont pas). */
  private static long derniere(long demande) throws SQLException {
    return valeur(
        "SELECT max(n.id) FROM notification n JOIN demande d ON d.id = n.demande_id"
            + " AND d.demandeur_id = n.destinataire_id WHERE n.canal = 'interne'"
            + " AND n.demande_id = "
            + demande);
  }

  private static long valeur(String sql) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement(sql)) {
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getLong(1);
    }
  }

  private static void executer(String sql) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement(sql)) {
      ps.execute();
    }
  }
}
