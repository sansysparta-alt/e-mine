package gn.gov.mines.emine.notification;

import static gn.gov.mines.emine.support.Personas.FISCAL;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.DemandesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.StockageEnMemoire;
import gn.gov.mines.emine.support.TestIntegration;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Lot N1 (V71, US-07.9) : dès qu'un virement est déclaré, le Responsable fiscal est prévenu, sans
 * attendre. Une seule notification ouverte par destinataire, dont le compteur suit chaque
 * déclaration, rapprochement, rejet ou expiration ; « Traité » quand plus aucun virement n'attend ;
 * jamais l'auteur de l'action ; application et e-mail, sans SMS.
 */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class VirementsARapprocherTest extends TestIntegration {

  private static final String MODELE = "VIREMENTS_A_RAPPROCHER";
  private static final String TRAITE = "Traité";
  private static final JsonMapper JSON = JsonMapper.builder().build();

  @Autowired MockMvc mvc;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  /** Point de départ commun : plus aucun virement déclaré en base, toutes les alertes refermées. */
  @BeforeEach
  void toutRapprocher() throws SQLException {
    executer(
        "UPDATE paiement SET statut = 'echoue' WHERE moyen = 'VIREMENT' AND statut = 'en_attente'");
    assertThat(virementsEnAttente()).isZero();
  }

  /**
   * Trois déclarations, puis une quatrième : une seule notification ouverte, jamais une par
   * virement, avec le bon compteur ; un seul e-mail, pas de SMS.
   */
  @Test
  void lesDeclarationsSontGroupeesDansUneSeuleNotificationAuCompteurTenuAJour() throws Exception {
    int emailsAvant = lignes(FISCAL, "email");
    int smsAvant = lignes(FISCAL, "sms");
    List<String> refs = new ArrayList<>();
    for (int i = 0; i < 3; i++) {
      refs.add(declarer());
    }
    assertThat(ouvertes(FISCAL)).isEqualTo(1);
    assertThat(compteur(FISCAL)).isEqualTo(3);
    assertThat(lignes(FISCAL, "interne")).isGreaterThanOrEqualTo(1);
    assertThat(lignes(FISCAL, "email")).isEqualTo(emailsAvant + 1);
    assertThat(lignes(FISCAL, "sms")).isEqualTo(smsAvant);

    declarer();
    assertThat(ouvertes(FISCAL)).isEqualTo(1);
    assertThat(compteur(FISCAL)).isEqualTo(4);
    // Le courriel d'ouverture n'est pas renvoyé à chaque déclaration.
    assertThat(lignes(FISCAL, "email")).isEqualTo(emailsAvant + 1);

    JsonNode n = dansLaListe();
    assertThat(n.path("titre").asString()).isEqualTo("4 virements déclarés à rapprocher");
    assertThat(n.path("texte").asString())
        .startsWith(
            "À faire : importer le relevé bancaire pour rapprocher les virements"
                + " déclarés.\n\n")
        .contains("4 virements déclarés par des demandeurs attendent le rapprochement");
  }

  /**
   * Rapprochement, rejet ou expiration font baisser le compteur ; au dernier, « Traité » et la
   * notification se referme ; une nouvelle déclaration en ouvre une autre.
   */
  @Test
  void leCompteurBaisseEtLaNotificationPasseEnTraiteQuandPlusRienNAttend() throws Exception {
    String a = declarer();
    String b = declarer();
    String c = declarer();
    assertThat(compteur(FISCAL)).isEqualTo(3);

    DemandesDeTest.changerStatutPaiement(a, "paye"); // rapproché
    assertThat(compteur(FISCAL)).isEqualTo(2);
    DemandesDeTest.changerStatutPaiement(b, "expire"); // référence expirée
    assertThat(compteur(FISCAL)).isEqualTo(1);
    assertThat(dansLaListe().path("titre").asString()).isEqualTo("1 virement déclaré à rapprocher");
    assertThat(dansLaListe().path("texte").asString())
        .contains("1 virement déclaré par un demandeur attend");

    DemandesDeTest.changerStatutPaiement(c, "echoue"); // rejeté
    assertThat(ouvertes(FISCAL)).isZero();
    JsonNode traitee = dansLaListe();
    assertThat(traitee.path("texte").asString()).startsWith(TRAITE);
    assertThat(traitee.path("titre").asString()).isEqualTo("Virements déclarés : tous rapprochés");

    long avant = notificationsDuModele(FISCAL);
    declarer();
    assertThat(ouvertes(FISCAL)).isEqualTo(1);
    assertThat(notificationsDuModele(FISCAL)).isEqualTo(avant + 1);
    assertThat(dansLaListe().path("texte").asString()).startsWith("À faire");
  }

  /** L'auteur de l'action n'est jamais prévenu ; un collègue qui encaisse l'est. */
  @Test
  void jamaisLAuteurDeLActionMaisSesCollegues() throws Exception {
    String collegue = UUID.randomUUID().toString();
    executer(
        "INSERT INTO utilisateur (profil_id, nom, prenom, email, telephone, keycloak_id)"
            + " SELECT id, 'Fictif', 'Collègue', 'fiscal."
            + collegue
            + "@exemple.test', '+224600000017', '"
            + collegue
            + "'::uuid FROM profil WHERE code = 'FISCAL'");
    try {
      long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
      String ref = virementInitie(demande);
      try (Connection c = BaseDeDonneesDeTest.connexionOwner()) {
        c.setAutoCommit(false);
        try (var st = c.createStatement()) {
          st.execute(
              "SELECT set_config('emine.user_id', (SELECT id::text FROM utilisateur WHERE"
                  + " keycloak_id = '"
                  + FISCAL
                  + "'::uuid), true)");
          st.execute("UPDATE paiement SET statut = 'en_attente' WHERE reference = '" + ref + "'");
        }
        c.commit();
      }
      assertThat(ouvertes(FISCAL)).isZero();
      assertThat(ouvertes(collegue)).isEqualTo(1);
      assertThat(compteur(collegue)).isEqualTo(1);
    } finally {
      executer("UPDATE utilisateur SET statut = 'suspendu' WHERE keycloak_id = '" + collegue + "'");
    }
  }

  /**
   * Le rapprochement d'un relevé fait passer un virement « en attente » puis « payé » dans la même
   * transaction : rien n'est annoncé.
   */
  @Test
  void unVirementRapprocheDansLaMemeTransactionNAnnonceRien() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String ref = virementInitie(demande);
    long releve = releve("Banque fictive " + UUID.randomUUID().toString().substring(0, 8), ref);
    assertThat(releve).isPositive();
    assertThat(DemandesDeTest.statutPaiement(ref)).isEqualTo("paye");
    assertThat(ouvertes(FISCAL)).isZero();
  }

  /** Événement réglable sur l'écran des canaux : application et e-mail, jamais de SMS. */
  @Test
  void lEvenementEstReglableApplicationEtCourrielSansSms() throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT sms, email, interne, destinataire FROM notification_evenement WHERE"
                    + " modele = ?")) {
      ps.setString(1, MODELE);
      ResultSet rs = ps.executeQuery();
      assertThat(rs.next()).isTrue();
      assertThat(rs.getBoolean(1)).isFalse();
      assertThat(rs.getBoolean(2)).isTrue();
      assertThat(rs.getBoolean(3)).isTrue();
      assertThat(rs.getString(4)).isEqualTo("agent");
    }
  }

  /** Carte du tableau de bord : nombre et déclaration du plus ancien ; réservé à ENCAISSER. */
  @Test
  void lApiDonneLeNombreEtLAncienneteDuPlusAncien() throws Exception {
    mvc.perform(get("/api/v1/encaissements/virements-a-rapprocher").with(fiscal()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.nombre").value(0))
        .andExpect(jsonPath("$.plusAncienDeclareLe").doesNotExist());

    declarer();
    declarer();
    // Paiement passé « en attente » sans justificatif joint : la date de dernière modification sert
    // de repli à la date de déclaration.
    String corps =
        mvc.perform(get("/api/v1/encaissements/virements-a-rapprocher").with(fiscal()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    JsonNode v = JSON.readTree(corps);
    assertThat(v.path("nombre").asLong()).isEqualTo(2);
    assertThat(v.path("plusAncienDeclareLe").asString()).isNotBlank();

    mvc.perform(
            get("/api/v1/encaissements/virements-a-rapprocher")
                .with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(status().isForbidden());
  }

  // --- Outils ---------------------------------------------------------------------------------

  /** Virement déclaré : initié, puis « en attente ». */
  private static String declarer() throws SQLException {
    String ref = virementInitie(DemandesDeTest.deposee(INVESTISSEUR, "PEI"));
    DemandesDeTest.changerStatutPaiement(ref, "en_attente");
    return ref;
  }

  private static String virementInitie(long demande) throws SQLException {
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

  /** Relevé importé (connexion du propriétaire) avec une ligne qui paie ce virement, rapproché. */
  private static long releve(String banque, String reference) throws SQLException {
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
      try (PreparedStatement ps =
          c.prepareStatement(
              "INSERT INTO ligne_releve (releve_id, numero_ligne, date_operation, libelle,"
                  + " montant_gnf, sens) VALUES (?, 1, DATE '2026-11-28', ?, 5000000, 'C')")) {
        ps.setLong(1, id);
        ps.setString(2, "VIR " + reference);
        ps.executeUpdate();
      }
      try (PreparedStatement ps = c.prepareStatement("SELECT fn_rapprocher_releve(?)")) {
        ps.setLong(1, id);
        ps.executeQuery();
      }
      return id;
    }
  }

  private static long virementsEnAttente() throws SQLException {
    return lireLong(
        "SELECT count(*) FROM paiement WHERE moyen = 'VIREMENT' AND statut = 'en_attente'");
  }

  /** Notifications ouvertes (application) de la persona pour l'événement. */
  private static int ouvertes(String keycloakId) throws SQLException {
    return (int)
        lireLong(
            "SELECT count(*) FROM notification n JOIN utilisateur u ON u.id = n.destinataire_id"
                + " WHERE u.keycloak_id = '"
                + keycloakId
                + "'::uuid AND n.modele = '"
                + MODELE
                + "' AND n.canal = 'interne' AND COALESCE(n.contenu ->> 'ferme', 'false') <>"
                + " 'true'");
  }

  /** Compteur de la notification ouverte. */
  private static long compteur(String keycloakId) throws SQLException {
    return lireLong(
        "SELECT (n.contenu ->> 'nombre')::bigint FROM notification n JOIN utilisateur u ON u.id ="
            + " n.destinataire_id WHERE u.keycloak_id = '"
            + keycloakId
            + "'::uuid AND n.modele = '"
            + MODELE
            + "' AND n.canal = 'interne' AND COALESCE(n.contenu ->> 'ferme', 'false') <> 'true'");
  }

  private static int lignes(String keycloakId, String canal) throws SQLException {
    return (int)
        lireLong(
            "SELECT count(*) FROM notification n JOIN utilisateur u ON u.id = n.destinataire_id"
                + " WHERE u.keycloak_id = '"
                + keycloakId
                + "'::uuid AND n.modele = '"
                + MODELE
                + "' AND n.canal::text = '"
                + canal
                + "'");
  }

  private static long notificationsDuModele(String keycloakId) throws SQLException {
    return lignes(keycloakId, "interne");
  }

  private static long lireLong(String sql) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement()) {
      ResultSet rs = st.executeQuery(sql);
      return rs.next() ? rs.getLong(1) : 0;
    }
  }

  /** La plus récente notification de l'événement dans la liste du Responsable fiscal. */
  private JsonNode dansLaListe() throws Exception {
    String corps =
        mvc.perform(get("/api/v1/notifications").param("taille", "50").with(fiscal()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    for (JsonNode e : JSON.readTree(corps).path("elements")) {
      if (MODELE.equals(e.path("modele").asString())) {
        return e;
      }
    }
    throw new AssertionError("Aucune notification " + MODELE);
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
