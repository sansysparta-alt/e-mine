package gn.gov.mines.emine.delivrance;

import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.MINISTRE;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.DemandesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.StockageEnMemoire;
import gn.gov.mines.emine.support.TestIntegration;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Actes publiés (L7-Q9, V63) : la notice d'un titre signé est publique, <b>sans aucune donnée
 * personnelle</b> du titulaire ni de l'investisseur, sans connexion ; un acte sans société, un type
 * non publié ou un document révoqué n'y figure pas.
 */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ActesPublicsTest extends TestIntegration {

  private static final JsonMapper JSON = JsonMapper.builder().build();

  /** Les seuls champs d'une notice : rien d'autre ne doit jamais sortir de l'API publique. */
  private static final Set<String> CHAMPS_NOTICE =
      new TreeSet<>(
          Set.of(
              "numero",
              "sigle",
              "libelleFr",
              "libelleEn",
              "societeTitulaire",
              "substanceFr",
              "substanceEn",
              "prefecture",
              "dateActe",
              "codeQr"));

  @Autowired MockMvc mvc;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  /** Dépose un PR au nom de la société de l'investisseur, le délivre, rend le code du QR. */
  private String documentDelivre(boolean auNomDeLaSociete) throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "UPDATE demande d SET organisation_id = CASE WHEN ? THEN u.organisation_id END,"
                    + " prefecture_id = (SELECT min(id) FROM prefecture),"
                    + " substance_id = (SELECT min(id) FROM substance)"
                    + " FROM utilisateur u WHERE u.id = d.demandeur_id AND d.id = ?")) {
      ps.setBoolean(1, auNomDeLaSociete);
      ps.setLong(2, id);
      ps.executeUpdate();
    }
    DemandesDeTest.pretePourLaDelivrance(id, MINISTRE, "FRAIS_DOSSIER", 3_000_000, 6_000_000L);
    JsonNode document =
        JSON.readTree(
            mvc.perform(
                    post("/api/v1/demandes/" + id + "/delivrance")
                        .with(jeton(MINISTRE, "MINISTRE")))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    String url = document.path("urlVerification").asString();
    return url.substring(url.lastIndexOf('/') + 1);
  }

  private JsonNode publies() throws Exception {
    return JSON.readTree(
        mvc.perform(get("/api/v1/actes-publies?taille=100"))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  private static JsonNode notice(JsonNode page, String code) {
    for (JsonNode n : page.path("elements")) {
      if (code.equals(n.path("codeQr").asString())) {
        return n;
      }
    }
    return null;
  }

  @Test
  void laNoticeEstPubliqueSansConnexionEtSansAucuneDonneePersonnelle() throws Exception {
    String code = documentDelivre(true);

    String corps = publies().toString();
    JsonNode n = notice(publies(), code);
    assertThat(n).as("la notice du PR délivré est publiée").isNotNull();
    assertThat(n.path("sigle").asString()).isEqualTo("PR");
    assertThat(n.path("societeTitulaire").asString()).isNotBlank();
    assertThat(n.path("dateActe").asString()).isNotBlank();

    // Seuls les champs de la notice : la liste exacte des noms de champs.
    List<String> champs = new ArrayList<>();
    n.propertyNames().forEach(champs::add);
    assertThat(new TreeSet<>(champs)).isEqualTo(CHAMPS_NOTICE);

    // Aucune donnée personnelle du demandeur ni de l'organisation, relues dans la base : ni nom,
    // prénom, e-mail, téléphone, ni NIF, RCCM, adresse, e-mail ou téléphone de la société.
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT u.nom, u.prenom, u.email::text, u.telephone, o.nif, o.rccm, o.adresse,"
                    + " o.email::text, o.telephone"
                    + " FROM utilisateur u JOIN organisation o ON o.id = u.organisation_id"
                    + " WHERE u.keycloak_id = ?::uuid")) {
      ps.setString(1, INVESTISSEUR);
      ResultSet rs = ps.executeQuery();
      assertThat(rs.next()).isTrue();
      for (int i = 1; i <= 9; i++) {
        String valeur = rs.getString(i);
        if (valeur != null && !valeur.isBlank()) {
          assertThat(corps)
              .as("donnée personnelle absente (colonne " + i + ")")
              .doesNotContain(valeur);
        }
      }
    }
    assertThat(corps).doesNotContain("@").doesNotContain("+224").doesNotContain("DEM-");
  }

  @Test
  void laFonctionPubliqueNeSaitRenvoyerQueLesChampsDeLaNotice() throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement("SELECT * FROM fn_actes_publies(NULL, 1, 0)")) {
      var meta = ps.executeQuery().getMetaData();
      List<String> colonnes = new ArrayList<>();
      for (int i = 1; i <= meta.getColumnCount(); i++) {
        colonnes.add(meta.getColumnLabel(i));
      }
      assertThat(colonnes)
          .containsExactly(
              "numero",
              "sigle",
              "libelle_fr",
              "libelle_en",
              "societe_titulaire",
              "substance_fr",
              "substance_en",
              "prefecture",
              "date_acte",
              "code_qr",
              "total");
    }
  }

  @Test
  void seulsLesTitresEtAutorisationsSontPublies_jamaisExplosifsNiSubstancesChimiquesNiCartes()
      throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT td.sigle FROM type_acte_publie t JOIN type_document td"
                    + " ON td.id = t.type_document_id")) {
      ResultSet rs = ps.executeQuery();
      Set<String> publies = new TreeSet<>();
      while (rs.next()) {
        publies.add(rs.getString(1));
      }
      assertThat(publies).contains("PR");
      assertThat(publies)
          .as("explosifs (aucune publication), substances chimiques, cartes personnelles")
          .doesNotContain("AEXP", "AEXP-A", "AEXP-D", "AEXP-B", "AUSC", "CP", "COR");
      assertThat(publies)
          .as("attestations, copies, extraits, cessions, agréments : pas des actes à publier")
          .doesNotContain("ARF", "AEX", "CES", "CCC", "EXC", "PME", "AGC");
    }
  }

  @Test
  void unActeSansSocieteTitulaireN_estPasPublie() throws Exception {
    String code = documentDelivre(false);
    assertThat(notice(publies(), code))
        .as("aucune société : pas de nom de personne physique publié")
        .isNull();
  }

  @Test
  void unDocumentRevoqueDisparaitDeLaListe() throws Exception {
    String code = documentDelivre(true);
    assertThat(notice(publies(), code)).isNotNull();
    long demande;
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement("SELECT demande_id FROM document_delivre WHERE code_qr = ?")) {
      ps.setString(1, code);
      ResultSet rs = ps.executeQuery();
      rs.next();
      demande = rs.getLong(1);
    }
    mvc.perform(
            post("/api/v1/demandes/" + demande + "/document/revocation")
                .with(jeton(MINISTRE, "MINISTRE"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"motif\":\"Fraude constatée par la brigade de Siguiri.\"}"))
        .andExpect(status().isOk());
    JsonNode apres = publies();
    assertThat(notice(apres, code)).isNull();
    assertThat(apres.toString()).as("le motif n'est pas public").doesNotContain("Siguiri");
  }

  @Test
  void leFiltreParTypeEtLaValidationDesParametres() throws Exception {
    String code = documentDelivre(true);
    JsonNode permis =
        JSON.readTree(
            mvc.perform(get("/api/v1/actes-publies?type=pr&taille=100"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(notice(permis, code)).as("filtre PR (insensible à la casse)").isNotNull();
    JsonNode chimiques =
        JSON.readTree(
            mvc.perform(get("/api/v1/actes-publies?type=AUSC"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(chimiques.path("total").asLong()).as("AUSC n'est jamais publié").isZero();
    mvc.perform(get("/api/v1/actes-publies?taille=7")).andExpect(status().isBadRequest());
    mvc.perform(get("/api/v1/actes-publies?type=%3Cscript%3E")).andExpect(status().isBadRequest());
  }
}
