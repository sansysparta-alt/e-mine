package gn.gov.mines.emine.catalogue;

import static gn.gov.mines.emine.support.Personas.ADMIN_TECH;
import static gn.gov.mines.emine.support.Personas.MINISTRE;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.TestIntegration;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

/**
 * US-02.3 et US-02.4 (V19) : un tarif a une date d'effet et une version ; seule une version
 * approuvée par le Ministre s'applique, à sa date d'effet ; les objets payés d'un document ne
 * changent pas ; l'application n'écrit plus les tarifs directement. Document AEX (frais 400 000,
 * droits 800 000), que les autres tests n'utilisent pas ; barème restauré à la fin.
 */
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class TarifsTest extends TestIntegration {

  private static final String AEX = "/api/v1/fiches-documents/AEX";
  private static final LocalDate AUJOURDHUI = LocalDate.now(ZoneId.of("Africa/Conakry"));

  @Autowired MockMvc mvc;
  @Autowired JdbcTemplate jdbc;
  final JsonMapper json = JsonMapper.builder().build();

  @BeforeAll
  void donnees() throws Exception {
    Personas.charger();
  }

  @AfterAll
  void restaurer() throws Exception {
    var r =
        proposer(bareme(400_000L, 800_000L, null, AUJOURDHUI, "Retour au barème initial"))
            .andReturn()
            .getResponse();
    if (r.getStatus() == 201) {
      approuver(json.readTree(r.getContentAsString()).get("numero").asInt());
    }
  }

  @Test
  @Order(1)
  void laDateDEffetEstAujourdhuiOuPlusTard() throws Exception {
    proposer(
            bareme(
                400_000L, 900_000L, null, AUJOURDHUI.minusDays(1), "Droits portés à 900 000 GNF"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"))
        .andExpect(jsonPath("$.details.champs[0].champ").value("dateEffet"));
  }

  @Test
  @Order(2)
  void lesObjetsPayesNeChangentPas() throws Exception {
    proposer(bareme(400_000L, 800_000L, 50_000L, AUJOURDHUI, "Ajout d'une attestation"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details.champs[0].champ").value("tarifs"));
    proposer(bareme(400_000L, null, null, AUJOURDHUI, "Suppression des droits"))
        .andExpect(jsonPath("$.details.champs[0].champ").value("tarifs"));
  }

  @Test
  @Order(3)
  void leNouveauTarifNeSAppliqueQuApresLApprobation() throws Exception {
    int n = numero(proposer(bareme(400_000L, 900_000L, null, AUJOURDHUI, "Arrêté de test n°1")));
    mvc.perform(get(AEX).with(jeton(MINISTRE, "MINISTRE")))
        .andExpect(
            jsonPath("$.proposition.changements[?(@.champ == 'droitsGnf')].apres").value("900000"))
        .andExpect(jsonPath("$.proposition.dateEffet").value(AUJOURDHUI.toString()));
    mvc.perform(get("/api/v1/types-documents/AEX"))
        .andExpect(jsonPath("$.tarifs.droitsGnf").value(800_000));

    approuver(n);
    mvc.perform(get("/api/v1/types-documents/AEX"))
        .andExpect(jsonPath("$.tarifs.droitsGnf").value(900_000))
        .andExpect(jsonPath("$.tarifs.fraisDossierGnf").value(400_000));
    // Une version de tarif pour le seul montant changé, au nom du Ministre, datée.
    assertThat(versionsTarif("DROITS")).hasSize(2);
    assertThat(versionsTarif("FRAIS_DOSSIER")).hasSize(1);
    assertThat(versionsTarif("DROITS").get(1)).contains("Ministre").contains("fiche v" + n);
  }

  @Test
  @Order(4)
  void uneFicheApprouveeADateFutureEstProgrammeeEtNeChangeRienAvantSaDate() throws Exception {
    LocalDate plusTard = AUJOURDHUI.plusDays(10);
    int n = numero(proposer(bareme(450_000L, 900_000L, null, plusTard, "Frais au 1er du mois")));
    approuver(n);
    // Le tarif et la fiche en vigueur restent ceux d'aujourd'hui (US-02.15).
    mvc.perform(get("/api/v1/types-documents/AEX"))
        .andExpect(jsonPath("$.tarifs.fraisDossierGnf").value(400_000));
    mvc.perform(get(AEX).with(jeton(ADMIN_TECH, "ADMIN_TECH")))
        .andExpect(jsonPath("$.enVigueur.fraisDossierGnf").value(400_000))
        .andExpect(jsonPath("$.programmee.numero").value(n))
        .andExpect(jsonPath("$.programmee.statut").value("programmee"))
        .andExpect(jsonPath("$.programmee.dateEffet").value(plusTard.toString()))
        .andExpect(jsonPath("$.programmee.fraisDossierGnf").value(450_000))
        .andExpect(jsonPath("$.tarifsAVenir").isEmpty());
    // La fonction du jour ne fait rien tant que la date n'est pas arrivée.
    assertThat(appliquerLesFichesProgrammees()).isZero();
  }

  @Test
  @Order(5)
  void uneVersionPlusRecenteSeProgrammeApresLaPrecedente() throws Exception {
    LocalDate plusTard = AUJOURDHUI.plusDays(10);
    // Proposée « pour aujourd'hui » : retenue au plus tôt après la version déjà programmée.
    int n =
        numero(proposer(bareme(420_000L, 900_000L, null, AUJOURDHUI, "Frais revus à la baisse")));
    approuver(n);
    mvc.perform(get(AEX).with(jeton(ADMIN_TECH, "ADMIN_TECH")))
        .andExpect(jsonPath("$.programmee.numero").value(n))
        .andExpect(jsonPath("$.programmee.dateEffet").value(plusTard.toString()))
        .andExpect(jsonPath("$.enVigueur.fraisDossierGnf").value(400_000));
  }

  @Test
  @Order(6)
  void lesVersionsProgrammeesSAppliquentDansLOrdreLeJourDeLeurDate() throws Exception {
    // Le jour d'effet arrive : on ramène la date des deux versions à aujourd'hui (reprise de test).
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement()) {
      st.execute("ALTER TABLE version_document DISABLE TRIGGER USER");
      st.execute(
          "UPDATE version_document SET date_effet = fn_aujourdhui_conakry()"
              + " WHERE statut = 'programmee'"
              + " AND type_document_id = (SELECT id FROM type_document WHERE code = 'AEX')");
      st.execute("ALTER TABLE version_document ENABLE TRIGGER USER");
    }
    assertThat(appliquerLesFichesProgrammees()).isEqualTo(2);
    // Appliquer deux fois ne change rien (idempotent).
    assertThat(appliquerLesFichesProgrammees()).isZero();
    mvc.perform(get("/api/v1/types-documents/AEX"))
        .andExpect(jsonPath("$.tarifs.fraisDossierGnf").value(420_000));
    mvc.perform(get(AEX).with(jeton(ADMIN_TECH, "ADMIN_TECH")))
        .andExpect(jsonPath("$.programmee").doesNotExist())
        .andExpect(jsonPath("$.enVigueur.fraisDossierGnf").value(420_000))
        .andExpect(jsonPath("$.enVigueur.statut").value("publiee"));
    assertThat(versionsTarif("FRAIS_DOSSIER")).hasSize(3);
  }

  @Test
  @Order(7)
  void lApplicationNEcritPlusLesTarifsDirectement() {
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "INSERT INTO tarif (type_document_id, objet, montant_gnf, date_effet, version,"
                        + " valide_par) SELECT id, 'DROITS', 1, current_date, 99, 'x'"
                        + " FROM type_document WHERE code = 'AEX'"))
        .rootCause()
        .hasMessageContaining("permission denied");
  }

  private ResultActions proposer(Map<String, Object> p) throws Exception {
    return mvc.perform(
        post(AEX + "/versions")
            .with(jeton(ADMIN_TECH, "ADMIN_TECH"))
            .contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(p)));
  }

  private void approuver(int numero) throws Exception {
    mvc.perform(
            post(AEX + "/versions/" + numero + "/approbation").with(jeton(MINISTRE, "MINISTRE")))
        .andExpect(status().isNoContent());
  }

  private int numero(ResultActions r) throws Exception {
    return json.readTree(
            r.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString())
        .get("numero")
        .asInt();
  }

  private static Map<String, Object> bareme(
      Long frais, Long droits, Long attestation, LocalDate effet, String motif) {
    Map<String, Object> p = new HashMap<>();
    p.put("libelleFr", "Autorisation d'exportation");
    p.put("pieces", List.of("Certificat d'expertise", "Déclaration en douane"));
    p.put("delaiJours", 3);
    p.put("instruitPar", "DNM + Fiscalité");
    // Intitulé en vigueur (R10) : la version publiée reste conforme au décret pour les autres
    // tests.
    p.put("signataire", "Directeur national des Mines");
    p.put("avis", List.of("DNM"));
    p.put("actif", true);
    p.put("fraisDossierGnf", frais);
    p.put("droitsGnf", droits);
    p.put("attestationGnf", attestation);
    p.put("dateEffet", effet == null ? null : effet.toString());
    p.put("motif", motif);
    return p;
  }

  private static int appliquerLesFichesProgrammees() throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement();
        ResultSet rs = st.executeQuery("SELECT fn_appliquer_fiches_programmees()")) {
      rs.next();
      return rs.getInt(1);
    }
  }

  private static List<String> versionsTarif(String objet) throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT t.valide_par FROM tarif t JOIN type_document td ON td.id ="
                    + " t.type_document_id WHERE td.code = 'AEX' AND t.objet = ?::objet_paiement"
                    + " ORDER BY t.version")) {
      ps.setString(1, objet);
      ResultSet rs = ps.executeQuery();
      List<String> l = new java.util.ArrayList<>();
      while (rs.next()) {
        l.add(rs.getString(1));
      }
      return l;
    }
  }
}
