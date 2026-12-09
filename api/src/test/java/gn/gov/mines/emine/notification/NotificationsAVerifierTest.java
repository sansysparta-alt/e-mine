package gn.gov.mines.emine.notification;

import static gn.gov.mines.emine.support.Personas.FISCAL;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.notification.application.ServiceEnvoiNotifications;
import gn.gov.mines.emine.paiement.domaine.RegleEcarts;
import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.DemandesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.StockageEnMemoire;
import gn.gov.mines.emine.support.TestIntegration;
import java.nio.charset.StandardCharsets;
import java.sql.Array;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Lot N1 (V67) : le Responsable fiscal est prévenu de ce que « À vérifier » attend sans qu'un
 * paiement passe « à vérifier » (V66 couvre ce cas) : un récapitulatif par relevé importé, avec le
 * nombre de lignes à décider (référence inconnue, double virement ou second écart, virement tardif,
 * retour bancaire), et chaque complément de paiement non rapproché à l'échéance, une fois.
 * Application et e-mail, jamais l'auteur de l'action, « À faire » puis « Traité » selon l'état
 * réel.
 */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class NotificationsAVerifierTest extends TestIntegration {

  private static final String TRAITE = "Traité : cette action n’est plus attendue";
  private static final String RELEVE = "RELEVE_A_DECIDER";
  private static final String ECHU = "COMPLEMENT_ECHU";

  @Autowired MockMvc mvc;
  @Autowired ServiceEnvoiNotifications envoi;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  /**
   * Garde-fou : les décisions que la notification annonce pour une ligne (V67) sont celles de la
   * règle unique de l'API, pour chaque nature de ligne dont le paiement n'attend pas de décision.
   */
  @Test
  void lesDecisionsAnnonceesPourUneLigneSontCellesDeRegleEcarts() throws Exception {
    for (String nature :
        List.of(
            "inconnue", "tardif", "doublon", "retour", "superieur", "inferieur", "complement")) {
      List<String> attendues =
          RegleEcarts.pourLigne(nature, false, false).stream().map(Enum::name).toList();
      assertThat(decisionsEnBase(nature)).as(nature).containsExactlyElementsOf(attendues);
    }
  }

  /**
   * Un seul récapitulatif par relevé, qui compte les lignes sans paiement passé « à vérifier » ; le
   * montant inférieur reste signalé par sa propre notification (V66), jamais deux fois.
   */
  @Test
  void unRecapitulatifParReleveSansDoublonAvecLesPaiementsAVerifier() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String ref = virement(demande);
    DemandesDeTest.changerStatutPaiement(ref, "en_attente");
    String banque = "Banque fictive " + UUID.randomUUID().toString().substring(0, 8);
    long releve =
        releve(
            banque,
            ligne("VIR " + ref, 4_000_000L, 'C'), // inférieur : V66, paiement à vérifier
            ligne("VIR " + ref, 5_000_000L, 'C'), // second écart, paiement déjà à vérifier
            // Référence inconnue, sans virement en cours de ce montant : rien à associer.
            ligne("VIR SANS REFERENCE " + banque, 250_013L, 'C'),
            ligne("RETOUR VIR " + banque, 1_000L, 'D')); // retour bancaire
    assertThat(notifierReleve(releve)).isEqualTo(agentsQuiEncaissent());
    // Une seconde demande de récapitulatif (import rejoué) n'écrit rien.
    assertThat(notifierReleve(releve)).isZero();

    assertThat(recapitulatifs(FISCAL, releve, "interne")).isEqualTo(1);
    assertThat(recapitulatifs(FISCAL, releve, "email")).isEqualTo(1);
    assertThat(recapitulatifs(FISCAL, releve, "sms")).isZero();
    assertThat(recues(FISCAL, demande, "PAIEMENT_A_CONTROLER")).isEqualTo(1);

    JsonNode recap = recapitulatif(banque);
    assertThat(recap.path("titre").asString())
        .isEqualTo("Relevé bancaire\u00a0: 3 lignes à décider");
    assertThat(recap.path("texte").asString())
        // Premier paragraphe (celui de la liste) : les seules décisions possibles.
        .startsWith(
            "À faire\u00a0: proposer le remboursement ou classer sans suite avec un motif.\n\n")
        .contains("Le relevé " + banque + " du 28/11/2026 contient 3 lignes")
        .contains("signalés à part, un par un");

    // Toutes les lignes récapitulées décidées : « Traité ».
    classerLignes(releve);
    assertThat(recapitulatif(banque).path("texte").asString()).startsWith(TRAITE);
  }

  /**
   * Accords et décisions selon le relevé : un retour bancaire seul se classe ; un relevé dont les
   * écarts font tous passer leur paiement « à vérifier » n'a pas de récapitulatif (V66 suffit).
   */
  @Test
  void leRecapitulatifSAccordeEtNAnnonceQueLesDecisionsPossibles() throws Exception {
    String banque = "Banque fictive " + UUID.randomUUID().toString().substring(0, 8);
    long retour = releve(banque, ligne("RETOUR VIR " + banque, 2_000L, 'D'));
    assertThat(notifierReleve(retour)).isEqualTo(agentsQuiEncaissent());
    JsonNode recap = recapitulatif(banque);
    assertThat(recap.path("titre").asString())
        .isEqualTo("Relevé bancaire\u00a0: 1 ligne à décider");
    assertThat(recap.path("texte").asString())
        .startsWith("À faire\u00a0: classer sans suite avec un motif.\n\n")
        .contains("contient 1 ligne que")
        // Aucun montant différent dans ce relevé : la phrase qui en parle n'apparaît pas.
        .doesNotContain("signalés à part");

    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String ref = virement(demande);
    DemandesDeTest.changerStatutPaiement(ref, "en_attente");
    long superieur = releve(banque + " bis", ligne("VIR " + ref, 6_000_000L, 'C'));
    assertThat(notifierReleve(superieur)).isZero();
    assertThat(recapitulatifs(FISCAL, superieur, "interne")).isZero();
    assertThat(recues(FISCAL, demande, "PAIEMENT_A_CONTROLER")).isEqualTo(1);
  }

  /**
   * « Associer » n'est annoncé que si un virement en cours du même montant existe, et sans le
   * promettre ; sans montant différent dans le relevé, rien n'en est dit.
   */
  @Test
  void associerNEstAnnonceQueSiUnVirementEnCoursDuMemeMontantExiste() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    virement(demande, 7_770_013L);
    String banque = "Banque fictive " + UUID.randomUUID().toString().substring(0, 8);
    long releve = releve(banque, ligne("VIR SANS REFERENCE " + banque, 7_770_013L, 'C'));
    assertThat(notifierReleve(releve)).isEqualTo(agentsQuiEncaissent());
    assertThat(recapitulatif(banque).path("texte").asString())
        .startsWith(
            "À faire\u00a0: associer au virement en cours du même montant s’il y en a un, ou classer"
                + " sans suite avec un motif.\n\n")
        .doesNotContain("signalés à part");

    // Même ligne, aucun virement en cours de ce montant : seul le classement est annoncé.
    String autre = "Banque fictive " + UUID.randomUUID().toString().substring(0, 8);
    long sansVirement = releve(autre, ligne("VIR SANS REFERENCE " + autre, 7_770_029L, 'C'));
    assertThat(notifierReleve(sansVirement)).isEqualTo(agentsQuiEncaissent());
    assertThat(recapitulatif(autre).path("texte").asString())
        .startsWith("À faire\u00a0: classer sans suite avec un motif.\n\n")
        .doesNotContain("associer");
  }

  /**
   * Import par l'API : l'agent qui importe voit le résultat à l'écran et n'est pas prévenu ; les
   * autres agents qui encaissent reçoivent le récapitulatif.
   */
  @Test
  void lAuteurDeLImportNEstPasPrevenuLesAutresAgentsQuiEncaissentLeSont() throws Exception {
    String collegue = UUID.randomUUID().toString();
    executer(
        "INSERT INTO utilisateur (profil_id, nom, prenom, email, telephone, keycloak_id)"
            + " SELECT id, 'Fictif', 'Collègue', 'fiscal."
            + collegue
            + "@exemple.test', '+224600000016', '"
            + collegue
            + "'::uuid FROM profil WHERE code = 'FISCAL'");
    try {
      String libelle = "VIR SANS REFERENCE " + collegue;
      String csv = "date_operation;libelle;montant_gnf;sens\n26/11/2026;" + libelle + ";1500;C\n";
      String corps =
          mvc.perform(
                  multipart("/api/v1/releves")
                      .file(
                          new MockMultipartFile(
                              "fichier",
                              "releve.csv",
                              "text/csv",
                              csv.getBytes(StandardCharsets.UTF_8)))
                      .with(fiscal()))
              .andExpect(status().isCreated())
              .andReturn()
              .getResponse()
              .getContentAsString();
      long releve = JSON.readTree(corps).path("id").asLong();
      assertThat(recapitulatifs(FISCAL, releve, "interne")).isZero();
      assertThat(recapitulatifs(collegue, releve, "interne")).isEqualTo(1);
      assertThat(recapitulatifs(collegue, releve, "email")).isEqualTo(1);
    } finally {
      // Agent de test retiré des destinataires des autres tests.
      executer("UPDATE utilisateur SET statut = 'suspendu' WHERE keycloak_id = '" + collegue + "'");
    }
  }

  /**
   * Complément non rapproché à l'échéance : signalé une seule fois par la tâche horaire, avec la
   * seule décision possible (rejet motivé) ou l'attente ; « Traité » une fois le paiement rejeté.
   */
  @Test
  void leComplementNonRecuALEcheanceEstSignaleUneSeuleFois() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String ref = virement(demande);
    DemandesDeTest.changerStatutPaiement(ref, "en_attente");
    executer(
        "UPDATE paiement SET statut = 'a_verifier', montant_recu_gnf = 4000000 WHERE reference = '"
            + ref
            + "'",
        "UPDATE paiement SET statut = 'complement_attendu', complement_echeance = now()"
            + " + interval '7 days', motif_complement = 'Montant reçu inférieur.'"
            + " WHERE reference = '"
            + ref
            + "'");
    // Échéance pas encore passée : rien.
    envoi.alerterComplementsEchus();
    assertThat(recues(FISCAL, demande, ECHU)).isZero();

    executer(
        "UPDATE paiement SET complement_echeance = now() - interval '1 day' WHERE reference = '"
            + ref
            + "'");
    assertThat(envoi.alerterComplementsEchus()).isPositive();
    envoi.alerterComplementsEchus();
    assertThat(recues(FISCAL, demande, ECHU)).isEqualTo(1);
    assertThat(canaux(FISCAL, demande, ECHU)).containsExactlyInAnyOrder("email", "interne");

    String textes = "$.elements[?(@.modele == '" + ECHU + "' && @.demandeId == " + demande + ")]";
    mvc.perform(get("/api/v1/notifications").param("taille", "50").with(fiscal()))
        .andExpect(jsonPath(textes + ".titre", hasItem("Complément non rapproché · " + ref)))
        .andExpect(
            jsonPath(
                textes + ".texte",
                hasItem(
                    allOf(
                        // Prudent : non rapproché ne veut pas dire non versé.
                        startsWith(
                            "À faire\u00a0: vérifier les lignes de relevé, puis rejeter le paiement"
                                + " avec un motif ou attendre le reste. La plateforme ne rejette rien"
                                + " d’elle-même.\n\n"),
                        containsString("Aucun complément n’est rapproché à ce jour"),
                        containsString("reste attendu 1 000 000 GNF"),
                        containsString("montant reçu 4 000 000 GNF"),
                        containsString("Vérifiez les lignes de relevé avant de rejeter.")))));

    executer(
        "UPDATE paiement SET statut = 'rejete', motif_rejet = 'Complément non versé dans le délai.'"
            + " WHERE reference = '"
            + ref
            + "'");
    mvc.perform(get("/api/v1/notifications").param("taille", "50").with(fiscal()))
        .andExpect(jsonPath(textes + ".texte", everyItem(startsWith(TRAITE))));
  }

  /**
   * Le reste figure peut-être sur un relevé, en ligne non décidée (V30 : versement « tardif » sur
   * la référence initiale) : la notification invite à décider d'abord cette ligne et ne propose pas
   * le rejet du paiement.
   */
  @Test
  void uneLigneDeReleveNonDecideeSurLePaiementPasseAvantToutRejet() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String ref = virement(demande);
    DemandesDeTest.changerStatutPaiement(ref, "en_attente");
    executer(
        "UPDATE paiement SET statut = 'a_verifier', montant_recu_gnf = 4000000 WHERE reference = '"
            + ref
            + "'",
        "UPDATE paiement SET statut = 'complement_attendu', complement_echeance = now()"
            + " - interval '1 day', motif_complement = 'Montant reçu inférieur.'"
            + " WHERE reference = '"
            + ref
            + "'");
    String banque = "Banque fictive " + UUID.randomUUID().toString().substring(0, 8);
    releve(banque, ligne("VIR RESTE " + ref, 1_000_000L, 'C'));

    envoi.alerterComplementsEchus();
    assertThat(recues(FISCAL, demande, ECHU)).isEqualTo(1);
    String textes = "$.elements[?(@.modele == '" + ECHU + "' && @.demandeId == " + demande + ")]";
    mvc.perform(get("/api/v1/notifications").param("taille", "50").with(fiscal()))
        .andExpect(
            jsonPath(
                textes + ".titre", hasItem("Complément\u00a0: ligne de relevé à décider · " + ref)))
        .andExpect(
            jsonPath(
                textes + ".texte",
                hasItem(
                    allOf(
                        startsWith(
                            "À faire\u00a0: décider d’abord la ligne de relevé qui porte sur ce"
                                + " paiement ou son complément. Elle peut correspondre au reste"
                                + " attendu\u00a0: ne rejetez le paiement qu’après cette décision.\n\n"),
                        containsString("a peut-être été versé"),
                        not(containsString("rejeter le paiement avec un motif"))))));
  }

  /**
   * V68 : un virement portant la référence initiale d'un paiement en attente de complément est un
   * complément probable, jamais « tardif ». Le récapitulatif annonce le rattachement s'il couvre le
   * reste, sinon seulement le remboursement ou le classement ; aucun « paiement à vérifier » en
   * plus (le paiement ne change pas de statut).
   */
  @Test
  void unComplementProbableAnnonceLeRattachementSeulementSIlCouvreLeReste() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String ref = complementAttendu(demande);
    int signales = recues(FISCAL, demande, "PAIEMENT_A_CONTROLER");
    String banque = "Banque fictive " + UUID.randomUUID().toString().substring(0, 8);
    long releve = releve(banque, ligne("VIR RESTE " + ref, 1_000_000L, 'C'));
    assertThat(natureLigne(releve)).isEqualTo("complement");
    assertThat(DemandesDeTest.statutPaiement(ref)).isEqualTo("complement_attendu");
    assertThat(notifierReleve(releve)).isEqualTo(agentsQuiEncaissent());
    assertThat(recapitulatif(banque).path("texte").asString())
        .startsWith(
            "À faire\u00a0: rattacher à son paiement le versement qui couvre le reste d’un"
                + " complément attendu, proposer le remboursement ou classer sans suite avec un"
                + " motif, selon la ligne.\n\n");
    assertThat(recues(FISCAL, demande, "PAIEMENT_A_CONTROLER")).isEqualTo(signales);

    // Versement inférieur au reste : aucun rattachement annoncé.
    long autreDemande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String autre = complementAttendu(autreDemande);
    String banque2 = "Banque fictive " + UUID.randomUUID().toString().substring(0, 8);
    long partiel = releve(banque2, ligne("VIR RESTE " + autre, 400_000L, 'C'));
    assertThat(natureLigne(partiel)).isEqualTo("complement");
    assertThat(notifierReleve(partiel)).isEqualTo(agentsQuiEncaissent());
    assertThat(recapitulatif(banque2).path("texte").asString())
        .startsWith(
            "À faire\u00a0: proposer le remboursement ou classer sans suite avec un motif.\n\n");
  }

  // --- Outils ---------------------------------------------------------------------------------

  /** Virement de 5 000 000 GNF reçu à 4 000 000 GNF, complément demandé (reste 1 000 000 GNF). */
  private static String complementAttendu(long demande) throws SQLException {
    String ref = virement(demande);
    DemandesDeTest.changerStatutPaiement(ref, "en_attente");
    executer(
        "UPDATE paiement SET statut = 'a_verifier', montant_recu_gnf = 4000000 WHERE reference = '"
            + ref
            + "'",
        "UPDATE paiement SET statut = 'complement_attendu', complement_echeance = now()"
            + " + interval '7 days', motif_complement = 'Montant reçu inférieur.'"
            + " WHERE reference = '"
            + ref
            + "'");
    return ref;
  }

  private static String natureLigne(long releve) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement("SELECT nature FROM ligne_releve WHERE releve_id = ?")) {
      ps.setLong(1, releve);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getString(1);
    }
  }

  private static final JsonMapper JSON = JsonMapper.builder().build();

  /** Récapitulatif du relevé de cette banque dans la liste du Responsable fiscal. */
  private JsonNode recapitulatif(String banque) throws Exception {
    String corps =
        mvc.perform(get("/api/v1/notifications").param("taille", "50").with(fiscal()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    for (JsonNode e : JSON.readTree(corps).path("elements")) {
      if (RELEVE.equals(e.path("modele").asString())
          && e.path("texte").asString().contains(banque)) {
        return e;
      }
    }
    throw new AssertionError("Aucun récapitulatif pour " + banque);
  }

  private record Ligne(String libelle, long montant, char sens) {}

  private static Ligne ligne(String libelle, long montant, char sens) {
    return new Ligne(libelle, montant, sens);
  }

  /** Relevé importé sans auteur (connexion du propriétaire), puis rapproché (V30). */
  private static long releve(String banque, Ligne... lignes) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner()) {
      long id;
      try (PreparedStatement ps =
          c.prepareStatement(
              "INSERT INTO releve_bancaire (banque, date_releve, format_fichier, nom_fichier,"
                  + " empreinte_sha256, importe_par) SELECT ?, DATE '2026-11-28', 'CSV',"
                  + " 'releve.csv', encode(sha256(convert_to(?, 'UTF8')), 'hex'), u.id"
                  + " FROM utilisateur u WHERE u.keycloak_id = ?::uuid RETURNING id")) {
        ps.setString(1, banque);
        ps.setString(2, banque + UUID.randomUUID());
        ps.setString(3, FISCAL);
        ResultSet rs = ps.executeQuery();
        rs.next();
        id = rs.getLong(1);
      }
      int numero = 1;
      for (Ligne l : lignes) {
        try (PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO ligne_releve (releve_id, numero_ligne, date_operation, libelle,"
                    + " montant_gnf, sens) VALUES (?, ?, DATE '2026-11-28', ?, ?, ?)")) {
          ps.setLong(1, id);
          ps.setInt(2, numero++);
          ps.setString(3, l.libelle());
          ps.setLong(4, l.montant());
          ps.setString(5, String.valueOf(l.sens()));
          ps.executeUpdate();
        }
      }
      try (PreparedStatement ps = c.prepareStatement("SELECT fn_rapprocher_releve(?)")) {
        ps.setLong(1, id);
        ps.executeQuery();
      }
      return id;
    }
  }

  /**
   * Nombre de destinataires d'un récapitulatif : les agents actifs qui encaissent. D'autres tests
   * peuvent en laisser en base (DroitsTest crée un compte par profil) : le résultat ne dépend pas
   * de leur ordre.
   */
  private static int agentsQuiEncaissent() throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT count(*) FROM utilisateur u JOIN profil p ON p.id = u.profil_id"
                    + " WHERE p.est_interne AND u.statut = 'actif' AND u.deleted_at IS NULL"
                    + " AND fn_profil_a_permission(p.id, 'ENCAISSER')")) {
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getInt(1);
    }
  }

  private static int notifierReleve(long releve) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement("SELECT fn_notifier_releve_a_decider(?)")) {
      ps.setLong(1, releve);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getInt(1);
    }
  }

  private static void classerLignes(long releve) throws SQLException {
    executer(
        "UPDATE ligne_releve l SET decision = 'classe', motif = 'Ligne classée pour le test.',"
            + " traitee_le = now(), traitee_par = (SELECT id FROM utilisateur WHERE keycloak_id ="
            + " '"
            + FISCAL
            + "'::uuid) WHERE l.releve_id = "
            + releve
            + " AND l.decision IS NULL AND l.nature NOT IN ('inferieur', 'superieur')");
  }

  private static List<String> decisionsEnBase(String nature) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement("SELECT fn_decisions_ligne_releve(?)")) {
      ps.setString(1, nature);
      ResultSet rs = ps.executeQuery();
      rs.next();
      Array a = rs.getArray(1);
      return Arrays.asList((String[]) a.getArray());
    }
  }

  /** Récapitulatifs du relevé reçus par la persona sur ce canal. */
  private static int recapitulatifs(String keycloakId, long releve, String canal)
      throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT count(*) FROM notification n JOIN utilisateur u ON u.id = n.destinataire_id"
                    + " WHERE u.keycloak_id = ?::uuid AND n.modele = 'RELEVE_A_DECIDER'"
                    + " AND n.contenu ->> 'releve_id' = ? AND n.canal::text = ?")) {
      ps.setString(1, keycloakId);
      ps.setString(2, Long.toString(releve));
      ps.setString(3, canal);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getInt(1);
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

  private static List<String> canaux(String keycloakId, long demande, String modele)
      throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT string_agg(n.canal::text, ',' ORDER BY n.canal::text) FROM notification n"
                    + " JOIN utilisateur u ON u.id = n.destinataire_id WHERE u.keycloak_id ="
                    + " ?::uuid AND n.demande_id = ? AND n.modele = ?")) {
      ps.setString(1, keycloakId);
      ps.setLong(2, demande);
      ps.setString(3, modele);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return List.of(rs.getString(1).split(","));
    }
  }

  /** Virement des frais du dossier, référence valable 7 jours. */
  private static String virement(long demande) throws SQLException {
    return virement(demande, 5_000_000L);
  }

  /** Virement en cours (initié) de ce montant, référence valable 7 jours. */
  private static String virement(long demande, long montant) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO paiement (demande_id, objet, moyen, montant_gnf, payeur_id,"
                    + " date_expiration) SELECT ?, 'FRAIS_DOSSIER', 'VIREMENT', ?,"
                    + " demandeur_id, now() + interval '7 days' FROM demande WHERE id = ?"
                    + " RETURNING reference")) {
      ps.setLong(1, demande);
      ps.setLong(2, montant);
      ps.setLong(3, demande);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getString(1);
    }
  }

  private static void executer(String... instructions) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement()) {
      for (String sql : instructions) {
        st.execute(sql);
      }
    }
  }

  private static org.springframework.test.web.servlet.request.RequestPostProcessor fiscal() {
    return jeton(FISCAL, "FISCAL");
  }
}
