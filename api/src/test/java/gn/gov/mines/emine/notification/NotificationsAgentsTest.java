package gn.gov.mines.emine.notification;

import static gn.gov.mines.emine.support.Personas.ADMIN_TECH;
import static gn.gov.mines.emine.support.Personas.DNM;
import static gn.gov.mines.emine.support.Personas.FISCAL;
import static gn.gov.mines.emine.support.Personas.GEOLOGUE;
import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.MINISTRE;
import static gn.gov.mines.emine.support.Personas.SECRETAIRE_GENERAL;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.endsWith;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.demande.domaine.GroupeATraiter;
import gn.gov.mines.emine.demande.domaine.VueDemandes;
import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.DemandesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.StockageEnMemoire;
import gn.gov.mines.emine.support.TestIntegration;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.ResourceBundle;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * US-07.8 : quand un dossier entre dans la file « À traiter » d'un profil, ses agents actifs sont
 * prévenus (application et e-mail), jamais l'auteur de l'action, une seule fois par passage. Le
 * demandeur ne reçoit rien de plus.
 */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class NotificationsAgentsTest extends TestIntegration {

  private static final byte[] PDF =
      "%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n".getBytes(StandardCharsets.US_ASCII);

  /** Dates à l'heure de Conakry (L-18). */
  private static final LocalDate AUJOURDHUI = LocalDate.now(ZoneId.of("Africa/Conakry"));

  /** Événements d'une file qui en précisent le sens (renvoi, transmission, complément reçu). */
  private static final List<String> VARIANTES =
      List.of("DOSSIER_RENVOYE", "DOSSIER_TRANSMIS", "COMPLEMENT_RECU");

  @Autowired MockMvc mvc;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  /**
   * Garde-fou pour toute file à venir (lot A2 : Conseil des ministres, décret) : chaque file « À
   * traiter » d'un agent a son événement, rédigé en français et en anglais, sans SMS par défaut.
   */
  @Test
  void chaqueFileATraiterDUnAgentASonEvenementRedigeEnFrancaisEtEnAnglais() throws Exception {
    List<String> filesAgents =
        Arrays.stream(GroupeATraiter.values())
            .filter(g -> !VueDemandes.GROUPES_DEMANDEUR.contains(g))
            .map(GroupeATraiter::cle)
            .toList();
    Map<String, String> files = filesEnBase();
    assertThat(files.keySet())
        .as("file « À traiter » sans événement : ajouter sa ligne à file_a_traiter (V52)")
        .containsExactlyInAnyOrderElementsOf(filesAgents);

    List<String> modeles = new ArrayList<>(files.values());
    modeles.addAll(VARIANTES);
    ResourceBundle fr = bundle(Locale.ROOT);
    ResourceBundle en = bundle(Locale.ENGLISH);
    for (String modele : modeles) {
      assertThat(canaux(modele)).as(modele).isEqualTo("email,interne");
      for (ResourceBundle b : List.of(fr, en)) {
        assertThat(b.containsKey(modele + ".sujet")).as(modele).isTrue();
        assertThat(b.containsKey(modele + ".lien")).as(modele + " ouvre le dossier").isTrue();
      }
    }
  }

  @Test
  void chaquePassageDeMainDuCircuitPrevientLeProfilQuiDoitAgirUneSeuleFois() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    String numero = numero(id);

    // Frais payés : le dossier entre dans la file du guichet.
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    assertThat(recues(GUICHET, id, "DOSSIER_A_EXAMINER")).isEqualTo(1);

    // Recevable par un agent du guichet : la DNM et le géologue doivent leur avis technique ; le
    // guichet (service instructeur du PR) doit les avis des instances, mais l'auteur n'est
    // jamais prévenu de sa propre action.
    enTantQue(
        GUICHET,
        "UPDATE demande SET statut = 'recevable' WHERE id = " + id,
        "UPDATE demande SET statut = 'en_instruction' WHERE id = " + id);
    assertThat(recues(DNM, id, "AVIS_TECHNIQUE_ATTENDU")).isEqualTo(1);
    assertThat(recues(GEOLOGUE, id, "AVIS_TECHNIQUE_ATTENDU")).isEqualTo(1);
    assertThat(dansLaFile(id, "avis-instances", "GUICHET")).isTrue();
    assertThat(recues(GUICHET, id, "AVIS_INSTANCES_A_ENREGISTRER")).isZero();

    avisTechniquesRendus(id);
    assertThat(recues(SECRETAIRE_GENERAL, id, "DOSSIER_AU_PARAPHEUR")).isZero();

    // Avis des instances enregistrés un à un : une seule notification, au dernier.
    enregistrer(id, "COMITE_TECHNIQUE").andExpect(status().isCreated());
    assertThat(recues(SECRETAIRE_GENERAL, id, "DOSSIER_AU_PARAPHEUR")).isZero();
    enregistrer(id, "SERVICE_JURIDIQUE").andExpect(status().isCreated());
    assertThat(recues(SECRETAIRE_GENERAL, id, "DOSSIER_AU_PARAPHEUR")).isEqualTo(1);
    // Même règle que « À traiter » : le dossier y est pour le destinataire.
    mvc.perform(get("/api/v1/demandes/" + id).with(sg()))
        .andExpect(jsonPath("$.aTraiterParMoi").value(true));

    // Renvoi motivé : le service instructeur est prévenu, avec le motif.
    mvc.perform(
            post("/api/v1/demandes/" + id + "/parapheur/renvoi")
                .with(sg())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"motif\":\"Copie de l'avis juridique illisible.\"}"))
        .andExpect(status().isNoContent());
    assertThat(recues(GUICHET, id, "DOSSIER_RENVOYE")).isEqualTo(1);
    mvc.perform(get("/api/v1/notifications").with(guichet()))
        .andExpect(
            jsonPath(
                "$.elements[*].titre",
                hasItem("Dossier renvoyé par le Secrétaire général · " + numero)))
        .andExpect(
            jsonPath(
                "$.elements[?(@.modele == 'DOSSIER_RENVOYE' && @.demandeId == " + id + ")].texte",
                hasItem(
                    org.hamcrest.Matchers.containsString(
                        "Motif du renvoi : Copie de l'avis juridique illisible."))));

    // Nouvelle présentation : le dossier revient au parapheur, le SG est prévenu de nouveau.
    mvc.perform(post("/api/v1/demandes/" + id + "/parapheur/presentation").with(guichet()))
        .andExpect(status().isNoContent());
    assertThat(recues(SECRETAIRE_GENERAL, id, "DOSSIER_AU_PARAPHEUR")).isEqualTo(2);
    // L-25 : la première présentation est traitée (le dossier a quitté le parapheur au renvoi) ;
    // le retour au parapheur ne la réactive pas, la nouvelle notification porte l'action.
    mvc.perform(get("/api/v1/notifications").with(sg()))
        .andExpect(
            jsonPath(
                textes("DOSSIER_AU_PARAPHEUR", id),
                containsInAnyOrder(startsWith(TRAITE), startsWith("À faire\u00a0: transmettre"))));

    // Transmission : le signataire du catalogue (Ministre) est prévenu, une seule fois.
    mvc.perform(post("/api/v1/demandes/" + id + "/parapheur/transmission").with(sg()))
        .andExpect(status().isNoContent());
    assertThat(recues(MINISTRE, id, "DOSSIER_TRANSMIS")).isEqualTo(1);
    // Transmis : plus rien n'est attendu du Secrétaire général ; les avis techniques rendus ne
    // sont plus « à faire » pour la DNM. La liste nomme le dossier et son demandeur.
    mvc.perform(get("/api/v1/notifications").with(sg()))
        .andExpect(jsonPath(textes("DOSSIER_AU_PARAPHEUR", id), everyItem(startsWith(TRAITE))));
    mvc.perform(get("/api/v1/notifications").with(jeton(DNM, "DNM")))
        .andExpect(jsonPath(textes("AVIS_TECHNIQUE_ATTENDU", id), everyItem(startsWith(TRAITE))))
        .andExpect(
            jsonPath(
                "$.elements[?(@.demandeId == " + id + ")].dossier", everyItem(startsWith("PR · "))))
        .andExpect(
            jsonPath(
                "$.elements[?(@.demandeId == " + id + ")].dossier",
                everyItem(endsWith(" · " + nomDemandeur(id)))));
    mvc.perform(get("/api/v1/notifications").with(ministre()))
        .andExpect(
            jsonPath(
                textes("DOSSIER_TRANSMIS", id),
                hasItem(startsWith("À faire\u00a0: rendre votre décision\u00a0: favorable"))));
    assertThat(recues(MINISTRE, id, "DECISION_ATTENDUE")).isZero();
    mvc.perform(get("/api/v1/notifications").with(ministre()))
        .andExpect(
            jsonPath(
                "$.elements[*].titre",
                hasItem("Dossier transmis par le Secrétaire général · " + numero)));

    // Décision, puis droits payés : le document est à signer.
    mvc.perform(
            post("/api/v1/demandes/" + id + "/decision")
                .with(ministre())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"favorable\":true}"))
        .andExpect(status().isOk());
    DemandesDeTest.payer(id, "DROITS", 6_000_000);
    assertThat(recues(MINISTRE, id, "DOCUMENT_A_SIGNER")).isEqualTo(1);

    // Le demandeur ne reçoit rien de plus, et ne lit pas les notifications des agents (RLS).
    assertThat(modelesRecus(INVESTISSEUR, id))
        .doesNotContainAnyElementsOf(agents())
        .contains("DEMANDE_RECEVABLE", "DECISION_DROITS");
    mvc.perform(get("/api/v1/notifications").with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(jsonPath("$.elements[*].modele", not(hasItem("DOSSIER_AU_PARAPHEUR"))));
    mvc.perform(get("/api/v1/notifications").with(guichet()))
        .andExpect(jsonPath("$.elements[*].modele", not(hasItem("DOSSIER_AU_PARAPHEUR"))));
  }

  @Test
  void unComplementSansReponsePuisRecuPrevientLAgentQuiLAttend() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    DemandesDeTest.complementOuvert(id, GUICHET, "deposee", 6, "PROGRAMME_TRAVAUX");

    // Délai dépassé : la tâche horaire fait entrer le dossier dans la file « sans réponse ».
    relancerComplements();
    relancerComplements();
    assertThat(recues(GUICHET, id, "COMPLEMENT_SANS_REPONSE")).isEqualTo(1);

    // Réponse du demandeur (une transaction, comme l'API) : l'agent qui l'attend est prévenu une
    // seule fois, même si le dossier revient dans la file du guichet.
    int avant = recues(GUICHET, id, "DOSSIER_A_EXAMINER");
    enTantQue(
        INVESTISSEUR,
        "UPDATE complement SET repondu_le = now(), repondu_par = fn_current_user_id()"
            + " WHERE demande_id = "
            + id
            + " AND repondu_le IS NULL",
        "UPDATE demande SET statut = 'deposee' WHERE id = " + id);
    assertThat(recues(GUICHET, id, "COMPLEMENT_RECU")).isEqualTo(1);
    // Une seule notification, qui annonce aussi la file où le dossier revient (V54).
    mvc.perform(get("/api/v1/notifications").with(guichet()))
        .andExpect(
            jsonPath(
                textes("COMPLEMENT_RECU", id),
                hasItem(startsWith("À faire\u00a0: vérifier les pièces, puis déclarer"))));
    assertThat(recues(GUICHET, id, "DOSSIER_A_EXAMINER")).isEqualTo(avant);
  }

  /**
   * Un complément demandé par un agent qui n'a pas (ou plus) le droit d'instruire ne le prévient
   * pas : ni « sans réponse », ni « reçu » (V53).
   */
  @Test
  void unAgentSansLeDroitDInstruireNEstPasPrevenuDuComplement() throws Exception {
    assertThat(profilAPermission("FISCAL", "INSTRUIRE")).isFalse();
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    DemandesDeTest.complementOuvert(id, FISCAL, "deposee", 6, "PROGRAMME_TRAVAUX");
    relancerComplements();
    enTantQue(
        INVESTISSEUR,
        "UPDATE complement SET repondu_le = now(), repondu_par = fn_current_user_id()"
            + " WHERE demande_id = "
            + id
            + " AND repondu_le IS NULL",
        "UPDATE demande SET statut = 'deposee' WHERE id = " + id);
    assertThat(recues(FISCAL, id, "COMPLEMENT_SANS_REPONSE")).isZero();
    assertThat(recues(FISCAL, id, "COMPLEMENT_RECU")).isZero();
  }

  /**
   * Après un avis conforme défavorable, seul le rejet est possible : la notification du signataire
   * le dit et nomme l'instance, au lieu de proposer « favorable ou de rejet » (L-21).
   */
  @Test
  void leSignataireEstPrevenuQueSeulLeRejetEstPossible() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    DemandesDeTest.changerStatut(id, "recevable");
    DemandesDeTest.avisTechniquesRendus(id);
    assertThat(DemandesDeTest.avisInstances(id, false)).isGreaterThan(0);
    DemandesDeTest.circuitDuDecret(id);
    assertThat(recues(MINISTRE, id, "DOSSIER_TRANSMIS")).isEqualTo(1);
    mvc.perform(get("/api/v1/notifications").with(ministre()))
        .andExpect(
            jsonPath(
                "$.elements[?(@.modele == 'DOSSIER_TRANSMIS' && @.demandeId == " + id + ")].texte",
                hasItem(
                    org.hamcrest.Matchers.startsWith(
                        "À faire : rendre une décision de rejet motivé. Avis conforme"
                            + " défavorable (Comité technique des titres)"))));
  }

  /**
   * US-02.12 : titre attribué par décret présidentiel. Le signataire « Président de la République »
   * est porté par la CPDM, qui n'a pas le droit de signer : elle est prévenue, à chaque passage, de
   * l'acte à enregistrer (Conseil des ministres, décret) puis de la notice à délivrer ; jamais
   * l'auteur de l'action.
   */
  @Test
  void laCpdmEstPrevenueDesActesPresidentielsAEnregistrer() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    DemandesDeTest.changerStatut(id, "recevable");
    DemandesDeTest.avisTechniquesRendus(id);
    DemandesDeTest.avisInstances(id, true);
    mvc.perform(post("/api/v1/demandes/" + id + "/parapheur/transmission").with(sg()))
        .andExpect(status().isNoContent());
    assertThat(dansLaFile(id, "conseil-ministres", "GUICHET")).isTrue();
    assertThat(dansLaFile(id, "a-decider", "GUICHET")).isFalse();
    assertThat(recues(GUICHET, id, "CONSEIL_MINISTRES_A_ENREGISTRER")).isEqualTo(1);
    assertThat(recues(GUICHET, id, "DOSSIER_TRANSMIS")).isZero();
    mvc.perform(get("/api/v1/notifications").with(guichet()))
        .andExpect(
            jsonPath(
                textes("CONSEIL_MINISTRES_A_ENREGISTRER", id),
                hasItem(
                    startsWith(
                        "À faire\u00a0: enregistrer la délibération du Conseil des ministres"))));

    // Délibération enregistrée par la CPDM : le dossier passe dans la file du décret ; l'auteur
    // n'est pas prévenu de sa propre action, l'action précédente est « Traitée ».
    mvc.perform(
            multipart("/api/v1/demandes/" + id + "/titre-presidentiel/conseil-ministres")
                .param("adopte", "true")
                .param("dateActe", AUJOURDHUI.toString())
                .param("motif", "Projet de décret adopté en Conseil des ministres.")
                .file(new MockMultipartFile("fichier", "cm.pdf", "application/pdf", PDF))
                .with(guichet()))
        .andExpect(status().isCreated());
    assertThat(dansLaFile(id, "decret", "GUICHET")).isTrue();
    assertThat(recues(GUICHET, id, "DECRET_A_ENREGISTRER")).isZero();
    mvc.perform(get("/api/v1/notifications").with(guichet()))
        .andExpect(
            jsonPath(textes("CONSEIL_MINISTRES_A_ENREGISTRER", id), everyItem(startsWith(TRAITE))));

    // Décret puis droits payés (paiement confirmé hors de la CPDM) : la notice est à délivrer.
    mvc.perform(
            multipart("/api/v1/demandes/" + id + "/titre-presidentiel/decret")
                .param("numero", "D/2026/" + id + "/PRG/SGG")
                .param("dateActe", AUJOURDHUI.toString())
                .file(new MockMultipartFile("fichier", "decret.pdf", "application/pdf", PDF))
                .with(guichet()))
        .andExpect(status().isOk());
    if ("decision".equals(DemandesDeTest.statutEtMotif(id)[0])) {
      DemandesDeTest.payer(id, "DROITS", 1_000_000);
    }
    assertThat(dansLaFile(id, "notice", "GUICHET")).isTrue();
    assertThat(dansLaFile(id, "a-signer", "GUICHET")).isFalse();
    assertThat(recues(GUICHET, id, "NOTICE_A_DELIVRER")).isEqualTo(1);
    assertThat(modelesRecus(INVESTISSEUR, id)).doesNotContainAnyElementsOf(agents());
  }

  /**
   * Point ouvert (c) d'US-07.8 : renvoi du Secrétaire général sur une fiche avec parapheur mais
   * sans instance consultée. Le dossier revient dans la file du service instructeur, qui est
   * prévenu avec le motif et le présente de nouveau.
   */
  @Test
  void unRenvoiSurUneFicheSansInstanceRevientAuServiceInstructeur() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    DemandesDeTest.changerStatut(id, "recevable");
    DemandesDeTest.avisTechniquesRendus(id);
    ficheSansInstanceAvecParapheur(id);
    assertThat(dansLaFile(id, "au-parapheur", "SECRETAIRE_GENERAL")).isTrue();

    mvc.perform(
            post("/api/v1/demandes/" + id + "/parapheur/renvoi")
                .with(sg())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"motif\":\"Pièce du dossier technique à compléter.\"}"))
        .andExpect(status().isNoContent());
    assertThat(dansLaFile(id, "avis-instances", "GUICHET")).isTrue();
    assertThat(recues(GUICHET, id, "DOSSIER_RENVOYE")).isEqualTo(1);
    mvc.perform(get("/api/v1/demandes/" + id).with(guichet()))
        .andExpect(jsonPath("$.etapeCircuit").value("renvoi"))
        .andExpect(jsonPath("$.aTraiterParMoi").value(true));
    mvc.perform(get("/api/v1/demandes/" + id + "/circuit").with(guichet()))
        .andExpect(jsonPath("$.instances").isEmpty())
        .andExpect(jsonPath("$.peutPresenter").value(true));
    mvc.perform(post("/api/v1/demandes/" + id + "/parapheur/presentation").with(guichet()))
        .andExpect(status().isNoContent());
    assertThat(recues(SECRETAIRE_GENERAL, id, "DOSSIER_AU_PARAPHEUR")).isEqualTo(2);
  }

  /**
   * Fiche du dépôt sans instance consultée mais avec parapheur (l'administrateur aurait retiré
   * toutes les instances d'une fiche du Ministre) : copie de la version du dépôt, posée en
   * propriétaire pour ce seul dossier ; la fiche en vigueur ne change pas (L-20).
   */
  private static void ficheSansInstanceAvecParapheur(long demande) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner()) {
      c.setAutoCommit(false);
      try (var st = c.createStatement()) {
        st.execute(
            "CREATE TEMPORARY TABLE v_copie ON COMMIT DROP AS SELECT v.* FROM version_document v"
                + " JOIN demande d ON d.version_document_id = v.id WHERE d.id = "
                + demande);
        st.execute(
            "UPDATE v_copie SET id = (SELECT max(id) + 1000 FROM version_document),"
                + " numero = (SELECT max(x.numero) + 100 FROM version_document x"
                + " WHERE x.type_document_id = v_copie.type_document_id),"
                + " statut = 'remplacee', avis_instances = '{}', visa_secretaire_general = true");
        st.execute("ALTER TABLE version_document DISABLE TRIGGER USER");
        st.execute("INSERT INTO version_document OVERRIDING SYSTEM VALUE SELECT * FROM v_copie");
        st.execute("ALTER TABLE version_document ENABLE TRIGGER USER");
        st.execute("ALTER TABLE demande DISABLE TRIGGER trg_demande_avant");
        st.execute(
            "UPDATE demande SET version_document_id = (SELECT id FROM v_copie) WHERE id = "
                + demande);
        st.execute("ALTER TABLE demande ENABLE TRIGGER trg_demande_avant");
        c.commit();
      } catch (SQLException e) {
        c.rollback();
        throw e;
      }
    }
    // Les files du dossier se recalculent au prochain passage : un changement de statut neutre
    // n'existe pas, on les recalcule comme la tâche horaire (fonction réservée aux triggers).
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement()) {
      st.execute("SELECT fn_actualiser_files(" + demande + ")");
    }
  }

  /**
   * Deux files au même passage pour le même profil (DNM, service instructeur d'une fiche qui
   * demande aussi son avis technique) : une seule notification, qui annonce les deux actions.
   */
  @Test
  void deuxFilesAuMemePassageDonnentUneSeuleNotificationAvecLesDeuxActions() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "ACP");
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    // Recevable puis à l'instruction en une transaction, comme l'API : un seul passage.
    enTantQue(
        GUICHET,
        "UPDATE demande SET statut = 'recevable' WHERE id = " + id,
        "UPDATE demande SET statut = 'en_instruction' WHERE id = " + id);
    assertThat(dansLaFile(id, "avis-a-rendre", "DNM")).isTrue();
    assertThat(dansLaFile(id, "avis-instances", "DNM")).isTrue();
    assertThat(recues(DNM, id, "AVIS_TECHNIQUE_ATTENDU")).isEqualTo(1);
    assertThat(recues(DNM, id, "AVIS_INSTANCES_A_ENREGISTRER")).isZero();
    mvc.perform(get("/api/v1/notifications").with(jeton(DNM, "DNM")))
        .andExpect(
            jsonPath(
                "$.elements[?(@.demandeId == " + id + ")].texte",
                hasItem(
                    org.hamcrest.Matchers.startsWith(
                        "À faire : rendre l’avis technique motivé de votre service,"
                            + " favorable ou défavorable ; enregistrer l’avis de chaque"
                            + " instance consultée"))));
  }

  /**
   * Deux avis des instances enregistrés en même temps (deux agents) : le calcul des files se fait
   * sous le verrou du dossier ; le second attend le premier et voit son avis : le Secrétaire
   * général est prévenu une fois, jamais zéro.
   */
  @Test
  void deuxAvisSimultanesPreviennentLeSecretaireGeneralUneFois() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    DemandesDeTest.changerStatut(id, "recevable");
    DemandesDeTest.avisTechniquesRendus(id);
    List<Short> instances = instancesAttendues(id);
    assertThat(instances).hasSize(2);

    try (Connection a = BaseDeDonneesDeTest.connexionOwner();
        Connection b = BaseDeDonneesDeTest.connexionOwner();
        Connection observateur = BaseDeDonneesDeTest.connexionOwner()) {
      a.setAutoCommit(false);
      b.setAutoCommit(false);
      avisInstance(a, id, instances.get(0));
      // A calcule ses files maintenant (triggers différés) et tient le verrou du dossier.
      try (var st = a.createStatement()) {
        st.execute("SET CONSTRAINTS ALL IMMEDIATE");
      }
      int pidB = pid(b);
      CompletableFuture<Void> secondAvis =
          CompletableFuture.runAsync(
              () -> {
                try {
                  avisInstance(b, id, instances.get(1));
                  b.commit();
                } catch (SQLException e) {
                  throw new IllegalStateException(e);
                }
              });
      long limite = System.nanoTime() + 15_000_000_000L;
      while (!secondAvis.isDone() && !attendUnVerrou(observateur, pidB)) {
        assertThat(System.nanoTime()).as("B n'attend pas le verrou").isLessThan(limite);
        Thread.onSpinWait();
      }
      assertThat(secondAvis).as("le second calcul attend le premier").isNotDone();
      a.commit();
      secondAvis.get(15, TimeUnit.SECONDS);
    }
    assertThat(recues(SECRETAIRE_GENERAL, id, "DOSSIER_AU_PARAPHEUR")).isEqualTo(1);
  }

  /** Files et passages écrits par les seules fonctions de la base (V53) ; l'application lit. */
  @Test
  void lApplicationNEcritNiLesFilesNiLesPassages() throws Exception {
    try (Connection app =
            DriverManager.getConnection(
                BaseDeDonneesDeTest.demarrer().getJdbcUrl(),
                "emine_app",
                BaseDeDonneesDeTest.MDP_APP);
        var st = app.createStatement()) {
      st.executeQuery("SELECT count(*) FROM file_a_traiter").close();
      for (String sql :
          List.of(
              "UPDATE file_a_traiter SET modele = 'DECISION_ATTENDUE' WHERE groupe = 'a-signer'",
              "INSERT INTO demande_file (demande_id, groupe, profil_id) VALUES (1, 'a-signer', 1)",
              "SELECT fn_actualiser_files(1)")) {
        assertThatThrownBy(() -> st.execute(sql))
            .as(sql)
            .isInstanceOf(SQLException.class)
            .extracting(e -> ((SQLException) e).getSQLState())
            .isEqualTo("42501");
      }
    }
  }

  /** L'écran des canaux présente les événements en deux groupes, selon leur destinataire. */
  @Test
  void chaqueEvenementDitSonDestinataire() throws Exception {
    mvc.perform(get("/api/v1/parametres/notifications").with(jeton(ADMIN_TECH, "ADMIN_TECH")))
        .andExpect(status().isOk())
        .andExpect(
            jsonPath("$[?(@.modele == 'DEMANDE_DEPOSEE')].destinataire", hasItem("demandeur")))
        .andExpect(
            jsonPath("$[?(@.modele == 'REMBOURSEMENT_VALIDE')].destinataire", hasItem("agent")))
        .andExpect(
            jsonPath(
                "$[?(@.modele == 'DECISION_ATTENDUE')].libelleFr", hasItem("Décision à signer")))
        .andExpect(jsonPath("$[?(@.destinataire == 'agent')].libelleFr", hasSize(22)))
        // Ordre du circuit du Ministère (V54), libellés alignés sur les titres reçus.
        .andExpect(
            jsonPath(
                "$[?(@.destinataire == 'agent')].modele",
                org.hamcrest.Matchers.contains(
                    // US-01.10 : l'organisation se vérifie avant tout dossier à son nom.
                    "ORGANISATION_A_VERIFIER",
                    // Lot N1 (V66) : le Ministre est informé de chaque dépôt.
                    "NOUVELLE_DEMANDE",
                    "DOSSIER_A_EXAMINER",
                    "COMPLEMENT_RECU",
                    "COMPLEMENT_SANS_REPONSE",
                    "AVIS_TECHNIQUE_ATTENDU",
                    "AVIS_INSTANCES_A_ENREGISTRER",
                    "DOSSIER_AU_PARAPHEUR",
                    "DOSSIER_RENVOYE",
                    "DOSSIER_TRANSMIS",
                    "CONSEIL_MINISTRES_A_ENREGISTRER",
                    "DECRET_A_ENREGISTRER",
                    "DECISION_ATTENDUE",
                    // US-02.16 : droits non payés dans le délai (guichet unique).
                    "DELAI_PAIEMENT_DEPASSE",
                    "DOCUMENT_A_SIGNER",
                    "NOTICE_A_DELIVRER",
                    // US-07.9 (V71) : virements déclarés à rapprocher, avant leur contrôle.
                    "VIREMENTS_A_RAPPROCHER",
                    // Lot N1 (V66) : événements du Responsable fiscal, groupés.
                    "PAIEMENT_A_CONTROLER",
                    // Lot N1 (V67) : relevé importé, complément non rapproché à l'échéance.
                    "RELEVE_A_DECIDER",
                    "COMPLEMENT_ECHU",
                    "REMBOURSEMENT_VALIDE",
                    "REMBOURSEMENT_REFUSE")))
        .andExpect(
            jsonPath(
                "$[?(@.modele == 'DOSSIER_TRANSMIS')].libelleFr",
                hasItem("Dossier transmis par le Secrétaire général")))
        .andExpect(
            jsonPath("$[*].libelleFr", not(hasItem(org.hamcrest.Matchers.startsWith("Agents")))));
  }

  /**
   * Lot N1 (V66) : canaux par défaut. Ministre informé des dépôts dans l'application seulement ;
   * Responsable fiscal par l'application et l'e-mail ; SMS du demandeur aux étapes clés.
   */
  @Test
  void lesCanauxParDefautDuLotN1() throws Exception {
    assertThat(canaux("NOUVELLE_DEMANDE")).isEqualTo("interne");
    assertThat(canaux("PAIEMENT_A_CONTROLER")).isEqualTo("email,interne");
    // V67 : mêmes canaux pour le récapitulatif d'un relevé et le complément échu.
    assertThat(canaux("RELEVE_A_DECIDER")).isEqualTo("email,interne");
    assertThat(canaux("COMPLEMENT_ECHU")).isEqualTo("email,interne");
    // V71 : virements déclarés à rapprocher, application et e-mail, jamais de SMS par défaut.
    assertThat(canaux("VIREMENTS_A_RAPPROCHER")).isEqualTo("email,interne");
    for (String modele :
        List.of(
            "DEMANDE_DEPOSEE",
            "PAIEMENT_CONFIRME",
            "DECISION_FAVORABLE",
            "DEMANDE_REJETEE",
            "DECISION_DROITS")) {
      assertThat(canaux(modele)).as(modele).isEqualTo("sms,email,interne");
    }
    for (String modele :
        List.of(
            "NOUVELLE_DEMANDE",
            "PAIEMENT_A_CONTROLER",
            "RELEVE_A_DECIDER",
            "COMPLEMENT_ECHU",
            "VIREMENTS_A_RAPPROCHER")) {
      for (ResourceBundle b : List.of(bundle(Locale.ROOT), bundle(Locale.ENGLISH))) {
        assertThat(b.containsKey(modele + ".sujet")).as(modele).isTrue();
        assertThat(b.containsKey(modele + ".lien")).as(modele).isTrue();
      }
    }
  }

  /**
   * Lot N1 (V66) : chaque passage d'un paiement à « à vérifier » prévient le Responsable fiscal
   * (application et e-mail, jamais de SMS), sauf s'il en est l'auteur ; la notification dit quoi
   * faire tant que le paiement attend sa décision, puis « Traité ». Le payeur garde son message.
   */
  @Test
  void leResponsableFiscalEstPrevenuDeChaquePaiementAVerifierSaufDeSonPropreFait()
      throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String ref = virement(id);
    // Chemin sans auteur (relevé : montant inférieur) : prévenu une fois, avec le montant reçu et
    // les seules décisions possibles (complément ou rejet, RegleEcarts).
    DemandesDeTest.changerStatutPaiement(ref, "en_attente");
    sansAuteur(aVerifier(ref, 4_000_000L));
    assertThat(recues(FISCAL, id, "PAIEMENT_A_CONTROLER")).isEqualTo(1);
    assertThat(canauxEcrits(FISCAL, id, "PAIEMENT_A_CONTROLER"))
        .containsExactlyInAnyOrder("email", "interne");
    assertThat(modelesRecus(INVESTISSEUR, id))
        .contains("PAIEMENT_A_VERIFIER")
        .doesNotContain("PAIEMENT_A_CONTROLER");
    mvc.perform(get("/api/v1/notifications").with(jeton(FISCAL, "FISCAL")))
        .andExpect(
            jsonPath(
                "$.elements[?(@.modele == 'PAIEMENT_A_CONTROLER' && @.demandeId == "
                    + id
                    + ")]"
                    + ".titre",
                hasItem("Paiement à vérifier · " + ref)))
        .andExpect(
            jsonPath(
                textes("PAIEMENT_A_CONTROLER", id),
                hasItem(
                    allOf(
                        startsWith(
                            "À faire : demander le complément ou rejeter le paiement avec"
                                + " un motif."),
                        containsString(
                            "montant reçu 4 000 000 GNF pour un montant attendu de 5 000 000"
                                + " GNF")))));

    // Décision prise (complément demandé) : plus rien n'est attendu de lui.
    enTantQue(
        FISCAL,
        "UPDATE paiement SET statut = 'complement_attendu', montant_recu_gnf = 4000000,"
            + " complement_echeance = now() + interval '7 days', motif_complement ="
            + " 'Montant reçu inférieur au montant attendu.' WHERE reference = '"
            + ref
            + "'");
    mvc.perform(get("/api/v1/notifications").with(jeton(FISCAL, "FISCAL")))
        .andExpect(jsonPath(textes("PAIEMENT_A_CONTROLER", id), everyItem(startsWith(TRAITE))));
    assertThat(recues(FISCAL, id, "PAIEMENT_A_CONTROLER")).isEqualTo(1);

    // L'auteur du passage n'est jamais prévenu de sa propre action.
    long autre = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String ref2 = virement(autre);
    enTantQue(
        FISCAL,
        "UPDATE paiement SET statut = 'en_attente' WHERE reference = '" + ref2 + "'",
        "UPDATE paiement SET statut = 'a_verifier' WHERE reference = '" + ref2 + "'");
    assertThat(recues(FISCAL, autre, "PAIEMENT_A_CONTROLER")).isZero();
  }

  /**
   * Lot N1 (V66) : la notification du Responsable fiscal n'annonce que les décisions possibles
   * (RegleEcarts) : montant supérieur = valider ou rejeter ; aucun montant reçu confirmé (TrésorPay
   * sans réponse) = rejet seul ; complément lui-même insuffisant = rejet seul.
   */
  @Test
  void laNotificationFiscaleNAnnonceQueLesDecisionsPossibles() throws Exception {
    long superieur = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String refSuperieur = virement(superieur);
    DemandesDeTest.changerStatutPaiement(refSuperieur, "en_attente");
    sansAuteur(aVerifier(refSuperieur, 6_000_000L));

    long sansMontant = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String refSansMontant = virement(sansMontant);
    DemandesDeTest.changerStatutPaiement(refSansMontant, "en_attente", "a_verifier");

    long complete = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial = virement(complete);
    // Paiement initial reçu en partie, complément demandé (reste 1 000 000 GNF, US-04.12).
    DemandesDeTest.changerStatutPaiement(initial, "en_attente");
    sansAuteur(
        aVerifier(initial, 4_000_000L),
        "UPDATE paiement SET statut = 'complement_attendu', complement_echeance = now()"
            + " + interval '7 days', motif_complement = 'Montant reçu inférieur.'"
            + " WHERE reference = '"
            + initial
            + "'");
    String complement = complementDe(complete, initial);
    DemandesDeTest.changerStatutPaiement(complement, "en_attente");
    sansAuteur(aVerifier(complement, 500_000L));

    mvc.perform(get("/api/v1/notifications").param("taille", "50").with(jeton(FISCAL, "FISCAL")))
        .andExpect(
            jsonPath(
                textes("PAIEMENT_A_CONTROLER", superieur),
                hasItem(
                    allOf(
                        startsWith(
                            "À faire : valider le paiement ou le rejeter avec un motif."
                                + " L’excédent pourra être remboursé."),
                        containsString("montant reçu 6 000 000 GNF")))))
        .andExpect(
            jsonPath(
                textes("PAIEMENT_A_CONTROLER", sansMontant),
                hasItem(
                    allOf(
                        startsWith(
                            "À faire : rejeter le paiement avec un motif. Seul le rejet"
                                + " motivé est possible."),
                        containsString("aucun montant reçu n’est confirmé"),
                        not(containsString("montant reçu 0"))))))
        .andExpect(
            jsonPath(
                textes("PAIEMENT_A_CONTROLER", complete),
                hasItem(
                    startsWith(
                        "À faire : rejeter le paiement avec un motif. Ce paiement est déjà"
                            + " un complément"))));
  }

  /**
   * Lot N1 (V66) : le Ministre est informé de chaque dépôt, dans l'application seulement, pour
   * information (aucune action) ; ni le Secrétaire général ni le demandeur ne reçoivent ce message.
   */
  @Test
  void leMinistreEstInformeDeChaqueDepotDansLApplicationSeulement() throws Exception {
    long id = DemandesDeTest.brouillon(INVESTISSEUR, "PEI");
    DemandesDeTest.changerStatut(id, "deposee");
    String numero = numero(id);
    assertThat(recues(MINISTRE, id, "NOUVELLE_DEMANDE")).isEqualTo(1);
    assertThat(canauxEcrits(MINISTRE, id, "NOUVELLE_DEMANDE")).containsExactly("interne");
    assertThat(recues(SECRETAIRE_GENERAL, id, "NOUVELLE_DEMANDE")).isZero();
    assertThat(modelesRecus(INVESTISSEUR, id)).doesNotContain("NOUVELLE_DEMANDE");
    mvc.perform(get("/api/v1/notifications").with(ministre()))
        .andExpect(
            jsonPath(
                "$.elements[?(@.modele == 'NOUVELLE_DEMANDE' && @.demandeId == " + id + ")].titre",
                hasItem("Nouvelle demande déposée · " + numero)))
        .andExpect(
            jsonPath(
                textes("NOUVELLE_DEMANDE", id),
                // Premier paragraphe (celui de la liste) : pour information ; le numéro et le
                // document sont déjà dans le titre et la ligne du dossier.
                hasItem(
                    allOf(
                        startsWith("Pour information : aucune action n’est attendue de vous.\n\n"),
                        not(containsString(numero))))));

    // La suite du circuit ne l'en informe pas de nouveau.
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 5_000_000);
    assertThat(recues(MINISTRE, id, "NOUVELLE_DEMANDE")).isEqualTo(1);
  }

  // --- Outils ---------------------------------------------------------------------------------

  /** Virement des frais du dossier, référence valable 7 jours. */
  private static String virement(long demande) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO paiement (demande_id, objet, moyen, montant_gnf, payeur_id,"
                    + " date_expiration) SELECT ?, 'FRAIS_DOSSIER', 'VIREMENT', 5000000,"
                    + " demandeur_id, now() + interval '7 days' FROM demande WHERE id = ?"
                    + " RETURNING reference")) {
      ps.setLong(1, demande);
      ps.setLong(2, demande);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getString(1);
    }
  }

  /** Passage à « à vérifier » avec le montant reçu, en une instruction (comme le relevé, V30). */
  private static String aVerifier(String reference, long recu) {
    return "UPDATE paiement SET statut = 'a_verifier', montant_recu_gnf = "
        + recu
        + " WHERE reference = '"
        + reference
        + "'";
  }

  /** Instructions sans auteur (relevé importé par la tâche, réponse de TrésorPay). */
  private static void sansAuteur(String... instructions) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement()) {
      for (String sql : instructions) {
        st.execute(sql);
      }
    }
  }

  /** Complément de 1 000 000 GNF d'un paiement (US-04.12), référence valable 7 jours. */
  private static String complementDe(long demande, String reference) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO paiement (demande_id, objet, moyen, montant_gnf, payeur_id,"
                    + " date_expiration, complement_de) SELECT p.demande_id, p.objet, 'VIREMENT',"
                    + " 1000000, p.payeur_id, now() + interval '7 days', p.id FROM paiement p"
                    + " WHERE p.reference = ? RETURNING reference")) {
      ps.setString(1, reference);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getString(1);
    }
  }

  /** Canaux écrits pour la persona, ce dossier et cet événement. */
  private static List<String> canauxEcrits(String keycloakId, long demande, String modele)
      throws SQLException {
    List<String> l = new ArrayList<>();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT n.canal::text FROM notification n JOIN utilisateur u"
                    + " ON u.id = n.destinataire_id WHERE u.keycloak_id = ?::uuid"
                    + " AND n.demande_id = ? AND n.modele = ? ORDER BY n.id")) {
      ps.setString(1, keycloakId);
      ps.setLong(2, demande);
      ps.setString(3, modele);
      ResultSet rs = ps.executeQuery();
      while (rs.next()) {
        l.add(rs.getString(1));
      }
    }
    return l;
  }

  private static final String TRAITE = "Traité\u00a0: cette action n’est plus attendue";

  private static String textes(String modele, long demande) {
    return "$.elements[?(@.modele == '" + modele + "' && @.demandeId == " + demande + ")].texte";
  }

  private static String nomDemandeur(long demande) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT u.prenom || ' ' || u.nom FROM demande d JOIN utilisateur u"
                    + " ON u.id = d.demandeur_id WHERE d.id = ?")) {
      ps.setLong(1, demande);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getString(1);
    }
  }

  private static boolean profilAPermission(String profil, String permission) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT fn_profil_a_permission((SELECT id FROM profil WHERE code = ?), ?)")) {
      ps.setString(1, profil);
      ps.setString(2, permission);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getBoolean(1);
    }
  }

  private static List<Short> instancesAttendues(long demande) throws SQLException {
    List<Short> l = new ArrayList<>();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT r.instance_id FROM unnest(fn_instances_requises(?)) AS r(instance_id)")) {
      ps.setLong(1, demande);
      ResultSet rs = ps.executeQuery();
      while (rs.next()) {
        l.add(rs.getShort(1));
      }
    }
    return l;
  }

  /** Avis favorable d'une instance, copie interne fictive, par le premier agent du service. */
  private static void avisInstance(Connection c, long demande, short instance) throws SQLException {
    try (PreparedStatement copie =
            c.prepareStatement(
                "INSERT INTO piece_jointe (demande_id, type_piece, nom_fichier, mime_type,"
                    + " taille_octets, empreinte_sha256, stockage_cle, depose_par, interne)"
                    + " SELECT ?, 'COPIE_AVIS_INSTANCE', 'avis.pdf', 'application/pdf', 1000,"
                    + " repeat('b', 64), 'tests/' || gen_random_uuid(), u.id, true"
                    + " FROM utilisateur u JOIN profil p ON p.id = u.profil_id"
                    + " WHERE p.code = 'GUICHET' ORDER BY u.id LIMIT 1 RETURNING id, depose_par");
        PreparedStatement avis =
            c.prepareStatement(
                "INSERT INTO avis_instance (demande_id, instance_id, favorable, date_avis, motif,"
                    + " piece_jointe_id, enregistre_par) VALUES (?, ?, true,"
                    + " fn_aujourdhui_conakry(), 'Avis de l''instance : dossier conforme.', ?, ?)")) {
      copie.setLong(1, demande);
      ResultSet p = copie.executeQuery();
      p.next();
      avis.setLong(1, demande);
      avis.setShort(2, instance);
      avis.setLong(3, p.getLong(1));
      avis.setLong(4, p.getLong(2));
      avis.executeUpdate();
    }
  }

  private static int pid(Connection c) throws SQLException {
    try (var st = c.createStatement();
        ResultSet rs = st.executeQuery("SELECT pg_backend_pid()")) {
      rs.next();
      return rs.getInt(1);
    }
  }

  private static boolean attendUnVerrou(Connection observateur, int pid) throws SQLException {
    try (PreparedStatement ps =
        observateur.prepareStatement(
            "SELECT wait_event_type = 'Lock' FROM pg_stat_activity WHERE pid = ?")) {
      ps.setInt(1, pid);
      ResultSet rs = ps.executeQuery();
      return rs.next() && rs.getBoolean(1);
    }
  }

  private static List<String> agents() {
    try {
      List<String> l = new ArrayList<>(filesEnBase().values());
      l.addAll(VARIANTES);
      l.add("COMPLEMENT_SANS_REPONSE");
      return l;
    } catch (SQLException e) {
      throw new IllegalStateException(e);
    }
  }

  private static ResourceBundle bundle(Locale locale) {
    return ResourceBundle.getBundle(
        "messages/notifications",
        locale,
        ResourceBundle.Control.getNoFallbackControl(ResourceBundle.Control.FORMAT_PROPERTIES));
  }

  private static Map<String, String> filesEnBase() throws SQLException {
    Map<String, String> m = new HashMap<>();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement("SELECT groupe, modele FROM file_a_traiter")) {
      ResultSet rs = ps.executeQuery();
      while (rs.next()) {
        m.put(rs.getString(1), rs.getString(2));
      }
    }
    return m;
  }

  private static String canaux(String modele) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT concat_ws(',', CASE WHEN sms THEN 'sms' END, CASE WHEN email THEN 'email'"
                    + " END, CASE WHEN interne THEN 'interne' END)"
                    + " FROM notification_evenement WHERE modele = ?")) {
      ps.setString(1, modele);
      ResultSet rs = ps.executeQuery();
      return rs.next() ? rs.getString(1) : null;
    }
  }

  /** Notifications reçues dans l'application par la persona pour ce dossier et cet événement. */
  private static int recues(String keycloakId, long demande, String modele) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT count(*) FROM notification n JOIN utilisateur u ON u.id = n.destinataire_id"
                    + " WHERE u.keycloak_id = ?::uuid AND n.demande_id = ? AND n.modele = ?"
                    + " AND n.canal = 'interne'")) {
      ps.setString(1, keycloakId);
      ps.setLong(2, demande);
      ps.setString(3, modele);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getInt(1);
    }
  }

  private static List<String> modelesRecus(String keycloakId, long demande) throws SQLException {
    List<String> l = new ArrayList<>();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT n.modele FROM notification n JOIN utilisateur u ON u.id = n.destinataire_id"
                    + " WHERE u.keycloak_id = ?::uuid AND n.demande_id = ?")) {
      ps.setString(1, keycloakId);
      ps.setLong(2, demande);
      ResultSet rs = ps.executeQuery();
      while (rs.next()) {
        l.add(rs.getString(1));
      }
    }
    return l;
  }

  private static boolean dansLaFile(long demande, String groupe, String profil)
      throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT EXISTS (SELECT 1 FROM demande_file df JOIN profil p ON p.id = df.profil_id"
                    + " WHERE df.demande_id = ? AND df.groupe = ? AND p.code = ?"
                    + " AND df.sortie_le IS NULL)")) {
      ps.setLong(1, demande);
      ps.setString(2, groupe);
      ps.setString(3, profil);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getBoolean(1);
    }
  }

  private static String numero(long demande) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement("SELECT numero FROM demande WHERE id = ?")) {
      ps.setLong(1, demande);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getString(1);
    }
  }

  /** Instructions exécutées dans une seule transaction, au nom de la persona (auteur). */
  private static void enTantQue(String keycloakId, String... instructions) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner()) {
      c.setAutoCommit(false);
      try (PreparedStatement ps =
              c.prepareStatement(
                  "SELECT set_config('emine.user_id', (SELECT id::text FROM utilisateur"
                      + " WHERE keycloak_id = ?::uuid), true)");
          var st = c.createStatement()) {
        ps.setString(1, keycloakId);
        ps.executeQuery();
        for (String sql : instructions) {
          st.execute(sql);
        }
        c.commit();
      } catch (SQLException e) {
        c.rollback();
        throw e;
      }
    }
  }

  private static void relancerComplements() throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement()) {
      st.execute("SELECT fn_relancer_complements()");
    }
  }

  /** Avis favorable de chaque profil requis, puis « avis rendu » (demande à l'instruction). */
  private static void avisTechniquesRendus(long demande) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO avis_decision (demande_id, auteur_id, nature, sens, motif)"
                    + " SELECT d.id, (SELECT u.id FROM utilisateur u WHERE u.profil_id ="
                    + " r.profil_id ORDER BY u.id LIMIT 1), 'avis', 'favorable',"
                    + " 'Avis favorable : dossier technique conforme.' FROM demande d,"
                    + " unnest(fn_avis_requis(d.id)) AS r(profil_id) WHERE d.id = ?")) {
      ps.setLong(1, demande);
      ps.executeUpdate();
    }
    DemandesDeTest.changerStatut(demande, "avis_rendu");
  }

  private ResultActions enregistrer(long id, String instance) throws Exception {
    return mvc.perform(
        multipart("/api/v1/demandes/" + id + "/avis-instances")
            .param("instance", instance)
            .param("favorable", "true")
            .param("dateAvis", AUJOURDHUI.toString())
            .param("motif", "Avis de l'instance consultée, séance du jour.")
            .file(new MockMultipartFile("fichier", "avis.pdf", "application/pdf", PDF))
            .with(guichet()));
  }

  private static RequestPostProcessor guichet() {
    return jeton(GUICHET, "GUICHET");
  }

  private static RequestPostProcessor sg() {
    return jeton(SECRETAIRE_GENERAL, "SECRETAIRE_GENERAL");
  }

  private static RequestPostProcessor ministre() {
    return jeton(MINISTRE, "MINISTRE");
  }
}
