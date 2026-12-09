package gn.gov.mines.emine.demande;

import static gn.gov.mines.emine.support.Personas.DNM;
import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.DemandesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.StockageEnMemoire;
import gn.gov.mines.emine.support.TestIntegration;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.util.List;
import java.util.UUID;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * US-01.9 (V61) : l'investisseur déclare son organisation ; la CPDM la vérifie avant tout dépôt à
 * son nom, aucune validation automatique ; une modification la remet à vérifier ; le permis
 * d'exploitation semi-industrielle exige la preuve d'un capital 100 % guinéen.
 */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class OrganisationTest extends TestIntegration {

  static final String URL = "/api/v1/organisations";
  static final JsonMapper JSON = JsonMapper.builder().build();
  static final byte[] PDF =
      "%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF".getBytes(StandardCharsets.US_ASCII);

  @Autowired MockMvc mvc;

  /** Investisseur sans organisation, créé pour ce test. */
  String investisseur;

  @BeforeAll
  void donnees() throws Exception {
    Personas.charger();
    investisseur = UUID.randomUUID().toString();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO utilisateur (profil_id, nom, prenom, email, telephone, keycloak_id,"
                    + " double_auth_actif) SELECT id, 'Test', 'Nouvel', ?, '+224620009999',"
                    + " ?::uuid, false FROM profil WHERE code = 'INVESTISSEUR'")) {
      ps.setString(1, "nouvel-" + System.nanoTime() + "@investisseur.test");
      ps.setString(2, investisseur);
      ps.executeUpdate();
    }
  }

  private String declaration(String raisonSociale, String actionnaires) {
    return "{\"raisonSociale\":\""
        + raisonSociale
        + "\",\"nif\":\"NIF-ORG-2001\",\"rccm\":\"RCCM-ORG-2001\",\"adresse\":\"Kaloum,"
        + " Conakry\",\"capitalSocial\":500000000,\"dirigeants\":[{\"nom\":\"Aminata"
        + " Fictive\",\"fonction\":\"Gérante\"}],\"actionnaires\":"
        + actionnaires
        + "}";
  }

  private ResultActions declarer(String corps) throws Exception {
    return mvc.perform(
        put(URL + "/mon")
            .with(jeton(investisseur, "INVESTISSEUR"))
            .contentType(MediaType.APPLICATION_JSON)
            .content(corps));
  }

  private long idOrganisation() throws Exception {
    return JSON.readTree(
            mvc.perform(get(URL + "/mon").with(jeton(investisseur, "INVESTISSEUR")))
                .andReturn()
                .getResponse()
                .getContentAsString())
        .path("organisation")
        .path("id")
        .asLong();
  }

  private ResultActions decider(String sub, String role, long id, String corps) throws Exception {
    return mvc.perform(
        post(URL + "/" + id + "/verification")
            .with(jeton(sub, role))
            .contentType(MediaType.APPLICATION_JSON)
            .content(corps));
  }

  private String statut() throws Exception {
    return JSON.readTree(
            mvc.perform(get(URL + "/mon").with(jeton(investisseur, "INVESTISSEUR")))
                .andReturn()
                .getResponse()
                .getContentAsString())
        .path("organisation")
        .path("statutVerification")
        .asText();
  }

  private static final String GN_100 =
      "[{\"nom\":\"Aminata Fictive\",\"nationalite\":\"GN\",\"partPourcent\":60},"
          + "{\"nom\":\"Boubacar Fictif\",\"nationalite\":\"GN\",\"partPourcent\":40}]";

  @Test
  void leParcoursDeLaDeclarationALaVerification() throws Exception {
    // Aucune organisation au départ.
    mvc.perform(get(URL + "/mon").with(jeton(investisseur, "INVESTISSEUR")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.organisation").doesNotExist());

    declarer(declaration("Mines Fictives SARL", GN_100))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.organisation.statutVerification").value("a_verifier"))
        .andExpect(jsonPath("$.organisation.totalPartsPourcent").value(100.0))
        .andExpect(jsonPath("$.organisation.partGuineennePourcent").value(100.0));
    long id = idOrganisation();

    // Seule la CPDM vérifie (pas la DNM, malgré le droit d'instruire).
    decider(DNM, "DNM", id, "{\"verifiee\":true}").andExpect(status().isForbidden());
    mvc.perform(get(URL).with(jeton(GUICHET, "GUICHET")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[?(@.id == " + id + ")]").exists());
    decider(GUICHET, "GUICHET", id, "{\"verifiee\":true}").andExpect(status().isNoContent());
    assertThat(statut()).isEqualTo("verifiee");

    // Un enregistrement sans changement garde la vérification ; une modification la remet à
    // vérifier.
    declarer(declaration("Mines Fictives SARL", GN_100)).andExpect(status().isOk());
    assertThat(statut()).isEqualTo("verifiee");
    declarer(declaration("Mines Fictives Nouvelle SARL", GN_100)).andExpect(status().isOk());
    assertThat(statut()).isEqualTo("a_verifier");

    // Refus : motif obligatoire ; l'investisseur corrige et soumet de nouveau.
    decider(GUICHET, "GUICHET", id, "{\"verifiee\":false}").andExpect(status().isBadRequest());
    decider(GUICHET, "GUICHET", id, "{\"verifiee\":false,\"motif\":\"Extrait RCCM illisible.\"}")
        .andExpect(status().isNoContent());
    assertThat(statut()).isEqualTo("refusee");
    declarer(declaration("Mines Fictives Nouvelle SARL", GN_100)).andExpect(status().isOk());
    assertThat(statut()).isEqualTo("a_verifier");
  }

  @Test
  void uneNouvellePieceRemetLOrganisationAVerifier() throws Exception {
    if (idOrganisation() == 0) {
      declarer(declaration("Mines Fictives SARL", GN_100)).andExpect(status().isOk());
    }
    long id = idOrganisation();
    decider(GUICHET, "GUICHET", id, "{\"verifiee\":true}").andExpect(status().isNoContent());
    mvc.perform(
            multipart(URL + "/mon/pieces")
                .file(new MockMultipartFile("fichier", "statuts.pdf", "application/pdf", PDF))
                .param("typePiece", "statuts")
                .with(jeton(investisseur, "INVESTISSEUR")))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.typePiece").value("statuts"));
    assertThat(statut()).isEqualTo("a_verifier");
    // La CPDM lit la pièce de l'organisation qu'elle vérifie.
    JsonNode piece =
        JSON.readTree(
                mvc.perform(get(URL + "/" + id).with(jeton(GUICHET, "GUICHET")))
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .path("pieces")
            .get(0);
    mvc.perform(
            get(URL + "/" + id + "/pieces/" + piece.path("id").asLong() + "/contenu")
                .with(jeton(GUICHET, "GUICHET")))
        .andExpect(status().isOk());
  }

  @Test
  void l_investisseurRetireUnePieceEtLOrganisationRepasseAVerifier() throws Exception {
    if (idOrganisation() == 0) {
      declarer(declaration("Mines Fictives SARL", GN_100)).andExpect(status().isOk());
    }
    long id = idOrganisation();
    mvc.perform(
            multipart(URL + "/mon/pieces")
                .file(new MockMultipartFile("fichier", "rccm.pdf", "application/pdf", PDF))
                .param("typePiece", "extrait_rccm")
                .with(jeton(investisseur, "INVESTISSEUR")))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.typeMime").value("application/pdf"));
    JsonNode pieces =
        JSON.readTree(
                mvc.perform(get(URL + "/" + id).with(jeton(GUICHET, "GUICHET")))
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .path("pieces");
    long pieceId = pieces.get(pieces.size() - 1).path("id").asLong();
    decider(GUICHET, "GUICHET", id, "{\"verifiee\":true}").andExpect(status().isNoContent());
    // La CPDM ne retire pas la pièce d'un investisseur.
    mvc.perform(delete(URL + "/mon/pieces/" + pieceId).with(jeton(GUICHET, "GUICHET")))
        .andExpect(status().isForbidden());
    mvc.perform(delete(URL + "/mon/pieces/" + pieceId).with(jeton(investisseur, "INVESTISSEUR")))
        .andExpect(status().isNoContent());
    assertThat(statut()).isEqualTo("a_verifier");
    // Une pièce déjà retirée n'existe plus.
    mvc.perform(delete(URL + "/mon/pieces/" + pieceId).with(jeton(investisseur, "INVESTISSEUR")))
        .andExpect(status().is4xxClientError());
  }

  /**
   * Repart d'une organisation sans pièce : les tests partagent la base, aucun ne dépend d'un autre.
   */
  private void retirerToutesLesPieces(long organisationId) throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "UPDATE organisation_piece SET deleted_at = now() WHERE organisation_id = ?"
                    + " AND deleted_at IS NULL")) {
      ps.setLong(1, organisationId);
      ps.executeUpdate();
    }
  }

  private void joindre(String type) throws Exception {
    mvc.perform(
            multipart(URL + "/mon/pieces")
                .file(new MockMultipartFile("fichier", type + ".pdf", "application/pdf", PDF))
                .param("typePiece", type)
                .with(jeton(investisseur, "INVESTISSEUR")))
        .andExpect(status().isCreated());
  }

  @Test
  void leDepotDuPesiExigeLOrganisationVerifieeEtLaPreuveDuCapital() throws Exception {
    declarer(declaration("Mines Fictives SARL", GN_100)).andExpect(status().isOk());
    long id = idOrganisation();
    retirerToutesLesPieces(id);
    joindre("statuts"); // une pièce jointe remet l'organisation à vérifier
    long demande = DemandesDeTest.brouillon(investisseur, "PSI");
    DemandesDeTest.piece(demande, "Programme de travaux");
    // Non vérifiée et sans pièces de l'organisation : le dépôt est refusé (DEM-004).
    ResultActions refus =
        mvc.perform(
            post("/api/v1/demandes/" + demande + "/depot")
                .with(jeton(investisseur, "INVESTISSEUR"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"declarationHonneur\":true}"));
    refus.andExpect(status().isUnprocessableContent());
    String corps = refus.andReturn().getResponse().getContentAsString();
    assertThat(corps)
        .contains("organisationNonVerifiee")
        .contains("extraitRccmOrganisation")
        .contains("capitalGuineen")
        .doesNotContain("statutsOrganisation");
    // La CPDM vérifie, mais la preuve du capital (trois pièces) manque encore.
    decider(GUICHET, "GUICHET", id, "{\"verifiee\":true}").andExpect(status().isNoContent());
    mvc.perform(
            post("/api/v1/demandes/" + demande + "/depot")
                .with(jeton(investisseur, "INVESTISSEUR"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"declarationHonneur\":true}"))
        .andExpect(status().isUnprocessableContent());
  }

  @Test
  void leDepotExigeLesStatutsEtLExtraitRccmDeLOrganisation() throws Exception {
    declarer(declaration("Mines Fictives SARL", GN_100)).andExpect(status().isOk());
    long id = idOrganisation();
    retirerToutesLesPieces(id);
    decider(GUICHET, "GUICHET", id, "{\"verifiee\":true}").andExpect(status().isNoContent());
    // Organisation vérifiée, mais aucune pièce : l'écran de dépôt les nomme avant le clic.
    mvc.perform(
            get(URL + "/mon/manques-depot")
                .param("typeDocument", "PRE")
                .with(jeton(investisseur, "INVESTISSEUR")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0]").value("statutsOrganisation"))
        .andExpect(jsonPath("$[1]").value("extraitRccmOrganisation"))
        .andExpect(jsonPath("$.length()").value(2));
    long demande = DemandesDeTest.brouillon(investisseur, "PRE");
    for (String piece : List.of("Programme de travaux", "Capacités financières", "Périmètre")) {
      DemandesDeTest.piece(demande, piece);
    }
    String refus =
        mvc.perform(
                post("/api/v1/demandes/" + demande + "/depot")
                    .with(jeton(investisseur, "INVESTISSEUR"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"declarationHonneur\":true}"))
            .andExpect(status().isUnprocessableContent())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(refus).contains("statutsOrganisation").contains("extraitRccmOrganisation");
    // Les deux pièces jointes (l'organisation repasse à vérifier) puis vérifiée : le dépôt passe.
    joindre("statuts");
    joindre("extrait_rccm");
    decider(GUICHET, "GUICHET", id, "{\"verifiee\":true}").andExpect(status().isNoContent());
    mvc.perform(
            get(URL + "/mon/manques-depot")
                .param("typeDocument", "PRE")
                .with(jeton(investisseur, "INVESTISSEUR")))
        .andExpect(jsonPath("$.length()").value(0));
    mvc.perform(
            post("/api/v1/demandes/" + demande + "/depot")
                .with(jeton(investisseur, "INVESTISSEUR"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"declarationHonneur\":true}"))
        .andExpect(status().isOk());
  }

  /**
   * La base refuse à un autre profil que la CPDM de vérifier une organisation, même hors de l'API.
   */
  /** Investisseur sans organisation (compte distinct, pour ne dépendre d'aucun autre test). */
  private String nouvelInvestisseur() throws Exception {
    String sub = UUID.randomUUID().toString();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO utilisateur (profil_id, nom, prenom, email, telephone, keycloak_id,"
                    + " double_auth_actif) SELECT id, 'Test', 'Notifie', ?, '+224620008888',"
                    + " ?::uuid, false FROM profil WHERE code = 'INVESTISSEUR'")) {
      ps.setString(1, "notifie-" + System.nanoTime() + "@investisseur.test");
      ps.setString(2, sub);
      ps.executeUpdate();
    }
    return sub;
  }

  /**
   * Toutes les notifications du compte, page après page : la vue « Toutes » met les actions « À
   * faire » en tête, une notification passée à « Traité » peut donc n'être plus sur la première
   * page quand le compte en a beaucoup (autres tests, jeu de démonstration).
   */
  private JsonNode notifications(String sub, String role) throws Exception {
    var tout = JSON.createArrayNode();
    for (int page = 1; ; page++) {
      JsonNode lue =
          JSON.readTree(
              mvc.perform(
                      get("/api/v1/notifications")
                          .param("page", String.valueOf(page))
                          .param("taille", "100")
                          .with(jeton(sub, role)))
                  .andExpect(status().isOk())
                  .andReturn()
                  .getResponse()
                  .getContentAsString());
      lue.path("elements").forEach(tout::add);
      if (page >= lue.path("totalPages").asInt(1)) {
        return tout;
      }
    }
  }

  /** Notifications d'un modèle pour cette organisation, de la plus récente à la plus ancienne. */
  private List<JsonNode> de(JsonNode elements, String modele, long organisation) {
    List<JsonNode> trouvees = new java.util.ArrayList<>();
    elements.forEach(
        n -> {
          if (modele.equals(n.path("modele").asText())
              && organisation == n.path("organisationId").asLong()) {
            trouvees.add(n);
          }
        });
    return trouvees;
  }

  /** Lignes écrites pour ce destinataire, ce modèle et ce canal (toutes langues, tous états). */
  private long ecrites(String sub, String modele, String canal) throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT count(*) FROM notification n JOIN utilisateur u ON u.id ="
                    + " n.destinataire_id WHERE u.keycloak_id = ?::uuid AND n.modele = ? AND"
                    + " n.canal = ?::canal_notification")) {
      ps.setString(1, sub);
      ps.setString(2, modele);
      ps.setString(3, canal);
      try (var r = ps.executeQuery()) {
        r.next();
        return r.getLong(1);
      }
    }
  }

  /**
   * US-01.10 : l'investisseur est prévenu de la décision de la CPDM (application et e-mail, pas de
   * SMS), avec le motif d'un refus ; les agents de la CPDM sont prévenus à chaque passage à « à
   * vérifier » (jamais l'auteur, jamais un autre service), et leur notification se lit dans l'état
   * réel : « Traité » dès que l'organisation est décidée (L-25).
   */
  @Test
  void lInvestisseurEtLaCpdmSontPrevenusDesPassagesDeLOrganisation() throws Exception {
    String autre = nouvelInvestisseur();
    long n = System.nanoTime() % 1_000_000;
    String raison = "Notifiée Fictive " + n + " SARL";
    String corps =
        declaration(raison, GN_100)
            .replace("NIF-ORG-2001", "NIF-NOTIF-" + n)
            .replace("RCCM-ORG-2001", "RCCM-NOTIF-" + n);
    mvc.perform(
            put(URL + "/mon")
                .with(jeton(autre, "INVESTISSEUR"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(corps))
        .andExpect(status().isOk());
    long id =
        JSON.readTree(
                mvc.perform(get(URL + "/mon").with(jeton(autre, "INVESTISSEUR")))
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .path("organisation")
            .path("id")
            .asLong();

    // Déclaration : la CPDM est prévenue (cloche seulement), pas l'auteur, pas la DNM.
    List<JsonNode> aVerifier = de(notifications(GUICHET, "GUICHET"), "ORGANISATION_A_VERIFIER", id);
    assertThat(aVerifier).hasSize(1);
    assertThat(aVerifier.get(0).path("titre").asText())
        .isEqualTo("Organisation à vérifier · " + raison);
    assertThat(aVerifier.get(0).path("etatAction").asText()).isEqualTo("a-faire");
    assertThat(aVerifier.get(0).path("texte").asText())
        .startsWith("À faire : vérifier l’organisation");
    assertThat(de(notifications(DNM, "DNM"), "ORGANISATION_A_VERIFIER", id)).isEmpty();
    assertThat(notifications(autre, "INVESTISSEUR").size()).isZero();

    // Refus : l'investisseur reçoit le motif ; la notification de la CPDM devient « Traité ».
    decider(GUICHET, "GUICHET", id, "{\"verifiee\":false,\"motif\":\"Extrait RCCM illisible.\"}")
        .andExpect(status().isNoContent());
    List<JsonNode> refus = de(notifications(autre, "INVESTISSEUR"), "ORGANISATION_REFUSEE", id);
    assertThat(refus).hasSize(1);
    assertThat(refus.get(0).path("texte").asText()).contains("Motif : Extrait RCCM illisible.");
    assertThat(refus.get(0).path("etatAction").isNull()).isTrue();
    // US-07.8 : corriger l'organisation reste à faire tant qu'elle est refusée.
    assertThat(refus.get(0).path("action").asText()).isEqualTo("corriger-organisation");
    assertThat(ecrites(autre, "ORGANISATION_REFUSEE", "email")).isEqualTo(1);
    assertThat(ecrites(autre, "ORGANISATION_REFUSEE", "sms")).isZero();
    assertThat(
            de(notifications(GUICHET, "GUICHET"), "ORGANISATION_A_VERIFIER", id)
                .get(0)
                .path("etatAction")
                .asText())
        .isEqualTo("traite");
    assertThat(de(notifications(GUICHET, "GUICHET"), "ORGANISATION_VERIFIEE", id)).isEmpty();

    // Nouvelle déclaration après le refus : la CPDM est prévenue de nouveau.
    mvc.perform(
            put(URL + "/mon")
                .with(jeton(autre, "INVESTISSEUR"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(corps.replace(raison, raison + " corrigée")))
        .andExpect(status().isOk());
    assertThat(de(notifications(GUICHET, "GUICHET"), "ORGANISATION_A_VERIFIER", id)).hasSize(2);

    assertThat(
            de(notifications(autre, "INVESTISSEUR"), "ORGANISATION_REFUSEE", id)
                .get(0)
                .path("action")
                .isNull())
        .isTrue();

    // Vérification : l'investisseur est prévenu.
    decider(GUICHET, "GUICHET", id, "{\"verifiee\":true}").andExpect(status().isNoContent());
    List<JsonNode> verifiee = de(notifications(autre, "INVESTISSEUR"), "ORGANISATION_VERIFIEE", id);
    assertThat(verifiee).hasSize(1);
    assertThat(verifiee.get(0).path("titre").asText())
        .isEqualTo("Organisation vérifiée · " + raison + " corrigée");
    assertThat(ecrites(autre, "ORGANISATION_VERIFIEE", "email")).isEqualTo(1);
    assertThat(ecrites(autre, "ORGANISATION_VERIFIEE", "sms")).isZero();
    assertThat(
            de(notifications(GUICHET, "GUICHET"), "ORGANISATION_A_VERIFIER", id).stream()
                .map(x -> x.path("etatAction").asText())
                .distinct()
                .toList())
        .containsExactly("traite");
  }

  @Test
  void laBaseRefuseLaVerificationParUnAutreQueLaCpdm() throws Exception {
    declarer(declaration("Mines Fictives SARL", GN_100)).andExpect(status().isOk());
    long id = idOrganisation();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner()) {
      try (PreparedStatement session =
          c.prepareStatement(
              "SELECT set_config('emine.user_id', id::text, false) FROM utilisateur"
                  + " WHERE keycloak_id = ?::uuid")) {
        session.setString(1, DNM);
        session.executeQuery();
      }
      try (PreparedStatement maj =
          c.prepareStatement(
              "UPDATE organisation SET statut_verification = 'verifiee' WHERE id = ?")) {
        maj.setLong(1, id);
        assertThatThrownBy(maj::executeUpdate).hasMessageContaining("Seule la CPDM");
      }
    }
  }
}
