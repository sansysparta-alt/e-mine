package gn.gov.mines.emine.shared;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.TestIntegration;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Year;
import java.util.Arrays;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** US-00.2 : toutes les migrations passent sur une base vide amorcée par db/bootstrap. */
class MigrationsTest extends TestIntegration {

  @Autowired Flyway flyway;
  @Autowired JdbcTemplate jdbc;

  @Test
  void lesMigrationsSontAppliquees() {
    List<String> versions =
        Arrays.stream(flyway.info().applied())
            .filter(MigrationInfo::isVersioned)
            .map(m -> m.getVersion().getVersion())
            .toList();
    assertThat(versions).containsSequence("1", "2", "3", "4", "5", "6", "7", "8", "9", "10");
    assertThat(flyway.info().pending()).isEmpty();
  }

  @Test
  void lesReferentielsSontCharges() {
    // 16 profils du cahier des charges, + Secrétaire général séparé du Ministre (V40).
    assertThat(compter("profil")).isEqualTo(17);
    // 15 documents initiaux + 13 fiches du décret D/2014/012 (V44).
    assertThat(compter("type_document")).isEqualTo(28);
    // 10 droits de la matrice, + approuver le catalogue (V18), valider un remboursement (V34) et
    // signaler un document (V39), consulter tous les dossiers (V40) et viser au parapheur (V51),
    // régler les délais internes de la DNM et de la CPDM (V60).
    assertThat(compter("permission")).isEqualTo(17);
    assertThat(compter("transition_statut")).isPositive();
    assertThat(compter("tarif")).isPositive();
  }

  @Test
  void aucuneDonneeFictiveDansLesMigrations() throws SQLException {
    // La base est partagée par toute la suite : on ne compte que les lignes écrites par Flyway.
    // installed_on (sans fuseau) est écrit par Flyway à l'heure de la JVM : on l'interprète
    // dans ce fuseau, et non dans celui de la session de test (heure de Conakry).
    String parLesMigrations =
        " WHERE created_at <= (SELECT max(installed_on) AT TIME ZONE '"
            + java.time.ZoneId.systemDefault().getId()
            + "' FROM flyway_schema_history)";
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      for (String table : List.of("organisation", "utilisateur", "titre", "demande", "paiement")) {
        ResultSet rs = st.executeQuery("SELECT count(*) FROM " + table + parLesMigrations);
        rs.next();
        assertThat(rs.getInt(1)).as(table).isZero();
      }
      ResultSet rs =
          // Compteurs créés par les autres tests de la suite (base partagée) : demandes, paiements,
          // reçus, remboursements (V32) et documents délivrés (un compteur par code du catalogue,
          // V10, puis par sigle, V49).
          st.executeQuery(
              "SELECT count(*) FROM compteur WHERE cle NOT IN ('DEM', 'PAY', 'REC', 'RMB')"
                  + " AND cle NOT IN (SELECT code FROM type_document)"
                  + " AND cle NOT IN (SELECT sigle FROM version_document)");
      rs.next();
      assertThat(rs.getInt(1)).as("compteurs amorcés").isZero();
    }
  }

  @Test
  void lApplicationSeConnecteEnEmineAppNonProprietaire() {
    assertThat(jdbc.queryForObject("SELECT current_user", String.class)).isEqualTo("emine_app");
    assertThat(
            jdbc.queryForObject(
                "SELECT tableowner FROM pg_tables WHERE tablename = 'demande'", String.class))
        .isEqualTo("emine_owner");
  }

  @Test
  void v2NumeroDeDemandeSurSixChiffres() throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      c.setAutoCommit(false);
      long utilisateur = creerUtilisateur(st, "v2.numero@exemple.test");
      ResultSet rs =
          st.executeQuery(
              "INSERT INTO demande (type_document_id, demandeur_id, statut) SELECT id, "
                  + utilisateur
                  + ", 'deposee' FROM type_document WHERE code = 'PEI' RETURNING numero");
      rs.next();
      assertThat(rs.getString(1)).matches("DEM-" + Year.now().getValue() + "-\\d{6}");
      c.rollback();
    }
  }

  @Test
  void v5UnBrouillonNAPasDeNumeroLeDepotEnAttribueUn() throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      c.setAutoCommit(false);
      long utilisateur = creerUtilisateur(st, "v5.numero@exemple.test");
      ResultSet rs =
          st.executeQuery(
              "INSERT INTO demande (type_document_id, demandeur_id) SELECT id, "
                  + utilisateur
                  + " FROM type_document WHERE code = 'PEI' RETURNING id, numero");
      rs.next();
      long id = rs.getLong(1);
      assertThat(rs.getString(2)).isNull();
      rs =
          st.executeQuery(
              "UPDATE demande SET statut = 'deposee' WHERE id = "
                  + id
                  + " RETURNING numero, date_depot IS NOT NULL");
      rs.next();
      assertThat(rs.getString(1)).matches("DEM-" + Year.now().getValue() + "-\\d{6}");
      assertThat(rs.getBoolean(2)).isTrue();
      c.rollback();
    }
  }

  @Test
  void v49LaBaseNumeroteLesDocumentsDelivresParSigleEtParAnnee() throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      c.setAutoCommit(false);
      long signataire = creerUtilisateur(st, "v49.signataire@exemple.test");
      String insertion =
          "INSERT INTO document_delivre (type_document_id, signataire_id, signature_hsm,"
              + " horodatage, empreinte_sha256) SELECT id, "
              + signataire
              + ", 'test', now(), repeat('a', 64) FROM type_document WHERE code = '%s'"
              + " RETURNING numero";
      String annee = String.valueOf(Year.now().getValue());
      String premier = premiereValeur(st, insertion.formatted("PSI"));
      String second = premiereValeur(st, insertion.formatted("PSI"));
      assertThat(premier).matches("PESI-" + annee + "-\\d{4}");
      assertThat(Integer.parseInt(second.substring(10)))
          .isEqualTo(Integer.parseInt(premier.substring(10)) + 1);
      // Sigle à suffixe : le numéro garde le tiret du sigle.
      assertThat(premiereValeur(st, insertion.formatted("EXA")))
          .matches("AEXP-A-" + annee + "-\\d{4}");
      c.rollback();
    }
  }

  @Test
  void v49UnDocumentPrendLeSigleDeLaVersionGardeeParSaDemande() throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      c.setAutoCommit(false);
      long demandeur = creerUtilisateur(st, "v49.demandeur@exemple.test");
      long signataire = creerUtilisateur(st, "v49.signataire2@exemple.test");
      // Version de la fiche PRE antérieure au décret (V44) : son sigle était encore le code.
      String ancienne =
          premiereValeur(
              st,
              "SELECT v.id FROM version_document v JOIN type_document td"
                  + " ON td.id = v.type_document_id WHERE td.code = 'PRE' AND v.sigle = 'PRE'"
                  + " ORDER BY v.id LIMIT 1");
      String demande =
          premiereValeur(
              st,
              "INSERT INTO demande (type_document_id, demandeur_id, version_document_id)"
                  + " SELECT id, "
                  + demandeur
                  + ", "
                  + ancienne
                  + " FROM type_document WHERE code = 'PRE' RETURNING id");
      String numero =
          premiereValeur(
              st,
              "INSERT INTO document_delivre (type_document_id, demande_id, signataire_id,"
                  + " signature_hsm, horodatage, empreinte_sha256) SELECT id, "
                  + demande
                  + ", "
                  + signataire
                  + ", 'test', now(), repeat('a', 64) FROM type_document WHERE code = 'PRE'"
                  + " RETURNING numero");
      assertThat(numero).matches("PRE-" + Year.now().getValue() + "-\\d{4}");
      c.rollback();
    }
  }

  @Test
  void v49UnSigleNeReprendPasLePrefixeDesDemandesEtDesPaiements() throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      c.setAutoCommit(false);
      assertThatThrownBy(
              () -> st.execute("UPDATE type_document SET sigle = 'PAY' WHERE code = 'PSI'"))
          .hasMessageContaining("type_document_sigle_reserve_check");
      c.rollback();
    }
  }

  private static String premiereValeur(Statement st, String sql) throws SQLException {
    ResultSet rs = st.executeQuery(sql);
    rs.next();
    return rs.getString(1);
  }

  @Test
  void v2UnNumeroSurTroisChiffresEstRefuse() throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      c.setAutoCommit(false);
      long utilisateur = creerUtilisateur(st, "v2.refus@exemple.test");
      assertThatThrownBy(
              () ->
                  st.execute(
                      "INSERT INTO demande (numero, type_document_id, demandeur_id)"
                          + " SELECT 'DEM-2026-001', id, "
                          + utilisateur
                          + " FROM type_document WHERE code = 'PEX'"))
          .hasMessageContaining("demande_numero_check");
      c.rollback();
    }
  }

  @Test
  void v3UtilisateurLieAKeycloakSansMotDePasse() throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        Statement st = c.createStatement()) {
      c.setAutoCommit(false);
      long id = creerUtilisateur(st, "v3.keycloak@exemple.test");
      ResultSet rs =
          st.executeQuery(
              "SELECT keycloak_id IS NOT NULL, mot_de_passe_hash IS NULL FROM utilisateur"
                  + " WHERE id = "
                  + id);
      rs.next();
      assertThat(rs.getBoolean(1)).isTrue();
      assertThat(rs.getBoolean(2)).isTrue();
      c.rollback();
    }
  }

  private long creerUtilisateur(Statement st, String email) throws SQLException {
    ResultSet rs =
        st.executeQuery(
            "INSERT INTO utilisateur (profil_id, nom, prenom, email, telephone, keycloak_id)"
                + " SELECT id, 'Test', 'Migration', '"
                + email
                + "', '+224600000000', gen_random_uuid() FROM profil"
                + " WHERE code = 'INVESTISSEUR' RETURNING id");
    rs.next();
    return rs.getLong(1);
  }

  private int compter(String table) {
    return jdbc.queryForObject("SELECT count(*) FROM " + table, Integer.class);
  }
}
