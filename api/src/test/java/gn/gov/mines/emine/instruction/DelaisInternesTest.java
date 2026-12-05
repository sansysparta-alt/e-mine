package gn.gov.mines.emine.instruction;

import static gn.gov.mines.emine.support.Personas.ADMIN_TECH;
import static gn.gov.mines.emine.support.Personas.DIRECTEUR;
import static gn.gov.mines.emine.support.Personas.DNM;
import static gn.gov.mines.emine.support.Personas.GUICHET;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.TestIntegration;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;

/**
 * US-02.16 (décision L7-Q7, V60) : les délais internes de la DNM sont réglés par le Directeur ;
 * ceux de la CPDM par un agent du guichet désigné par l'administrateur (droit attribué, retirable,
 * tracé, sans nouveau profil). La somme des délais internes d'une fiche ne dépasse jamais son délai
 * légal. La base fait foi : les contrôles sont éprouvés hors de l'API.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class DelaisInternesTest extends TestIntegration {

  short fiche;
  int delaiLegal;

  @BeforeAll
  void donnees() throws Exception {
    Personas.charger();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement();
        ResultSet r =
            st.executeQuery(
                "SELECT id, delai_jours FROM type_document WHERE delai_jours >= 10 ORDER BY id"
                    + " LIMIT 1")) {
      r.next();
      fiche = r.getShort(1);
      delaiLegal = r.getInt(2);
    }
  }

  @Test
  void leDirecteurRegleLesDelaisDeLaDnmSansDepasserLeDelaiLegal() throws Exception {
    try (Connection c = session(DIRECTEUR)) {
      regler(c, "DNM", delaiLegal - 2);
      assertThat(valeur(c, "DNM")).isEqualTo(delaiLegal - 2);
      // La valeur reste en vigueur tant qu'une autre n'est pas réglée ; l'historique est conservé.
      assertThat(compter(c, "SELECT count(*) FROM delai_interne WHERE service = 'DNM'"))
          .isGreaterThanOrEqualTo(1);
    }
  }

  @Test
  void laSommeDesDelaisInternesNeDepasseJamaisLeDelaiLegal() throws Exception {
    try (Connection c = session(DIRECTEUR)) {
      regler(c, "DNM", delaiLegal - 1);
    }
    try (Connection c = session(ADMIN_TECH)) {
      attribuer(c, GUICHET);
    }
    try (Connection c = session(GUICHET)) {
      // DNM + CPDM = (légal - 1) + 2 > légal : refusé par la base.
      assertThatThrownBy(() -> regler(c, "CPDM", 2))
          .hasMessageContaining("supérieure au délai légal");
      regler(c, "CPDM", 1);
      assertThat(valeur(c, "CPDM")).isEqualTo(1);
    }
    try (Connection c = session(ADMIN_TECH)) {
      retirer(c, GUICHET);
    }
  }

  @Test
  void lAgentSansLeDroitNeRegleRienEtLeDroitRetireEstPerdu() throws Exception {
    try (Connection c = session(ADMIN_TECH)) {
      retirerSiPresent(c, GUICHET);
    }
    try (Connection c = session(GUICHET)) {
      assertThatThrownBy(() -> regler(c, "CPDM", 1)).hasMessageContaining("requis");
    }
    try (Connection c = session(ADMIN_TECH)) {
      attribuer(c, GUICHET);
    }
    try (Connection c = session(GUICHET)) {
      regler(c, "CPDM", 1);
      // Le droit attribué ne couvre pas la DNM.
      assertThatThrownBy(() -> regler(c, "DNM", 1)).hasMessageContaining("requis");
    }
    try (Connection c = session(ADMIN_TECH)) {
      retirer(c, GUICHET);
    }
    try (Connection c = session(GUICHET)) {
      assertThatThrownBy(() -> regler(c, "CPDM", 1)).hasMessageContaining("requis");
    }
  }

  @Test
  void leDroitNEstAttribueQuAUnAgentDuGuichetEtParLAdministrateur() throws Exception {
    try (Connection c = session(ADMIN_TECH)) {
      assertThatThrownBy(() -> attribuer(c, DNM)).hasMessageContaining("agent actif de la CPDM");
    }
    try (Connection c = session(DIRECTEUR)) {
      assertThatThrownBy(() -> attribuer(c, GUICHET)).hasMessageContaining("PARAMETRER");
    }
  }

  @Test
  void lAttributionEtLeRetraitSontTraces() throws Exception {
    try (Connection c = session(ADMIN_TECH)) {
      retirerSiPresent(c, GUICHET);
      long avant =
          compter(c, "SELECT count(*) FROM journal_audit WHERE table_nom = 'droit_attribue'");
      attribuer(c, GUICHET);
      retirer(c, GUICHET);
      assertThat(
              compter(c, "SELECT count(*) FROM journal_audit WHERE table_nom = 'droit_attribue'"))
          .isEqualTo(avant + 2);
    }
  }

  @Test
  void unReglageNeSeModifiePasNeSeSupprimePas() throws Exception {
    try (Connection c = session(DIRECTEUR)) {
      regler(c, "DNM", 1);
      assertThatThrownBy(
              () -> {
                try (var st = c.createStatement()) {
                  st.executeUpdate("UPDATE delai_interne SET jours = 2");
                }
              })
          .isInstanceOf(SQLException.class);
    }
  }

  // --- aides
  // --------------------------------------------------------------------------------------

  private Connection session(String keycloakId) throws SQLException {
    Connection c = BaseDeDonneesDeTest.connexionOwner();
    try (PreparedStatement p =
        c.prepareStatement(
            "SELECT set_config('emine.user_id', id::text, false) FROM utilisateur"
                + " WHERE keycloak_id = ?::uuid")) {
      p.setString(1, keycloakId);
      p.executeQuery();
    }
    return c;
  }

  private void regler(Connection c, String service, int jours) throws SQLException {
    try (PreparedStatement p =
        c.prepareStatement(
            "INSERT INTO delai_interne (type_document_id, service, jours, motif, fixe_par)"
                + " VALUES (?, ?, ?, 'Réglage de test des délais internes', 0)")) {
      p.setShort(1, fiche);
      p.setString(2, service);
      p.setInt(3, jours);
      p.executeUpdate();
    }
  }

  private int valeur(Connection c, String service) throws SQLException {
    try (PreparedStatement p = c.prepareStatement("SELECT fn_delai_interne(?, ?)")) {
      p.setShort(1, fiche);
      p.setString(2, service);
      ResultSet r = p.executeQuery();
      r.next();
      return r.getInt(1);
    }
  }

  private void attribuer(Connection c, String keycloakId) throws SQLException {
    try (PreparedStatement p =
        c.prepareStatement(
            "INSERT INTO droit_attribue (utilisateur_id, permission, motif, attribue_par)"
                + " SELECT id, 'REGLER_DELAIS_CPDM', 'Agent CPDM désigné pour les délais', 0"
                + " FROM utilisateur WHERE keycloak_id = ?::uuid")) {
      p.setString(1, keycloakId);
      p.executeUpdate();
    }
  }

  private void retirer(Connection c, String keycloakId) throws SQLException {
    try (PreparedStatement p =
        c.prepareStatement(
            "UPDATE droit_attribue SET motif_retrait = 'Fin de la désignation de l''agent'"
                + " WHERE retire_le IS NULL AND utilisateur_id ="
                + " (SELECT id FROM utilisateur WHERE keycloak_id = ?::uuid)")) {
      p.setString(1, keycloakId);
      assertThat(p.executeUpdate()).isEqualTo(1);
    }
  }

  private void retirerSiPresent(Connection c, String keycloakId) throws SQLException {
    try (PreparedStatement p =
        c.prepareStatement(
            "UPDATE droit_attribue SET motif_retrait = 'Remise à zéro avant le test'"
                + " WHERE retire_le IS NULL AND utilisateur_id ="
                + " (SELECT id FROM utilisateur WHERE keycloak_id = ?::uuid)")) {
      p.setString(1, keycloakId);
      p.executeUpdate();
    }
  }

  private long compter(Connection c, String requete) throws SQLException {
    try (var st = c.createStatement();
        ResultSet r = st.executeQuery(requete)) {
      r.next();
      return r.getLong(1);
    }
  }
}
