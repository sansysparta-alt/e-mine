package gn.gov.mines.emine.delivrance;

import static gn.gov.mines.emine.support.Personas.DIRECTEUR;
import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.MINISTRE;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * US-06.6 : le Directeur ou la Brigade révoque un document délivré avec un motif obligatoire ;
 * effet immédiat (« non valide »), révocation définitive, tracée au journal d'audit ; les autres
 * profils ne le peuvent pas.
 */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RevocationTest extends TestIntegration {

  @Autowired MockMvc mvc;

  private String brigade;

  /** Titre officiel du directeur des personas (seed) : l'autorité affichée à l'usager. */
  private static final String TITRE_ATTENDU = "Directeur national des Mines";

  private static final String TITRE_ATTENDU_EN = "National Director of Mines";

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
    brigade = UUID.randomUUID().toString();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO utilisateur (profil_id, nom, prenom, email, telephone, keycloak_id)"
                    + " SELECT id, 'Fictif', 'Brigade', ?, '+224600000014', ?::uuid FROM profil"
                    + " WHERE code = 'BRIGADE'")) {
      ps.setString(1, "brigade." + brigade + "@exemple.test");
      ps.setString(2, brigade);
      ps.executeUpdate();
    }
  }

  /** US-06.8 : le signataire du document (Directeur national pour une carrière) l'annule. */
  @Test
  void leSignataireAnnuleLeDocumentQuiDevientNonValideEtTraceAuJournal() throws Exception {
    long id = documentDelivre();
    revoquer(id, "  Fraude constatée sur l'étude de faisabilité.  ", directeur())
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.valide").value(false))
        .andExpect(
            jsonPath("$.motifInvalidation").value("Fraude constatée sur l'étude de faisabilité."));
    mvc.perform(
            get("/api/v1/demandes/" + id + "/document").with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(jsonPath("$.valide").value(false));
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT u.keycloak_id::text FROM journal_audit j JOIN utilisateur u"
                    + " ON u.id = j.utilisateur_id WHERE j.table_nom = 'document_delivre'"
                    + " AND j.operation = 'U' AND j.nouvelles_valeurs->>'demande_id' = ?")) {
      ps.setString(1, String.valueOf(id));
      ResultSet rs = ps.executeQuery();
      assertThat(rs.next()).as("révocation journalisée").isTrue();
      assertThat(rs.getString(1)).isEqualTo(DIRECTEUR);
    }
  }

  /**
   * US-06.8, décision V1-11 : la Brigade signale, sans effet sur le document (la vérification
   * publique reste « authentique ») ; le signalement arrive chez le signataire, qui annule.
   */
  @Test
  void laBrigadeSignaleEtLeSignataireAnnuleLaRevocationEstDefinitiveDoc006() throws Exception {
    long id = documentDelivre();
    revoquer(id, "Document présenté lors d'un contrôle frauduleux.", brigadier())
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("PERM-001"));
    mvc.perform(get("/api/v1/demandes/" + id + "/document/signalements").with(brigadier()))
        .andExpect(jsonPath("$.peutSignaler").value(true))
        .andExpect(jsonPath("$.peutAnnuler").value(false));
    signaler(id, "Document présenté lors d'un contrôle frauduleux.")
        .andExpect(status().isCreated());
    mvc.perform(get("/api/v1/demandes/" + id + "/document").with(directeur()))
        .andExpect(jsonPath("$.valide").value(true));

    long avant = aDecider();
    assertThat(avant).isPositive();
    mvc.perform(get("/api/v1/demandes/" + id + "/document/signalements").with(directeur()))
        .andExpect(jsonPath("$.peutAnnuler").value(true))
        .andExpect(jsonPath("$.signalements[0].statut").value("ouvert"))
        .andExpect(jsonPath("$.signalements[0].aTraiterParMoi").value(true))
        .andExpect(
            jsonPath("$.signalements[0].motif")
                .value("Document présenté lors d'un contrôle frauduleux."));
    long signalement = premierSignalement(id);
    // Un autre profil ne décide pas à la place du signataire.
    decider(
            signalement,
            "ANNULER",
            "Fraude confirmée par le contrôle.",
            jeton(MINISTRE, "MINISTRE"))
        .andExpect(status().isForbidden());
    decider(signalement, "ANNULER", "Fraude confirmée par le contrôle.", directeur())
        .andExpect(status().isNoContent());
    assertThat(aDecider()).isEqualTo(avant - 1);
    mvc.perform(get("/api/v1/demandes/" + id + "/document").with(directeur()))
        .andExpect(jsonPath("$.valide").value(false))
        .andExpect(jsonPath("$.motifInvalidation").value("Fraude confirmée par le contrôle."));
    mvc.perform(get("/api/v1/demandes/" + id + "/document/signalements").with(directeur()))
        .andExpect(jsonPath("$.signalements[0].statut").value("annule"))
        .andExpect(jsonPath("$.signalements[0].decidePar").isNotEmpty());
    revoquer(id, "Seconde révocation du même document.", directeur())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DOC-006"));
  }

  @Test
  void leSignataireClasseUnSignalementEtLeDocumentResteValide() throws Exception {
    long id = documentDelivre();
    signaler(id, "Doute sur la signature, à confirmer.").andExpect(status().isCreated());
    long signalement = premierSignalement(id);
    decider(signalement, "CLASSER", "court", directeur()).andExpect(status().isBadRequest());
    decider(signalement, "CLASSER", "Signature vérifiée auprès du registre.", directeur())
        .andExpect(status().isNoContent());
    mvc.perform(get("/api/v1/demandes/" + id + "/document").with(directeur()))
        .andExpect(jsonPath("$.valide").value(true));
    decider(signalement, "ANNULER", "Décision déjà prise sur ce signalement.", directeur())
        .andExpect(status().isConflict());
    // Seule la Brigade signale.
    mvc.perform(
            post("/api/v1/demandes/" + id + "/document/signalements")
                .with(directeur())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"motif\":\"Le signataire ne se signale pas.\"}"))
        .andExpect(status().isForbidden());
  }

  /**
   * Lot 6-bis, P1.1 : la Brigade n'instruit pas. L'API lui refuse les actions d'instruction, sa
   * file « À traiter » est vide, et elle suit ses propres signalements (en cours, traités).
   */
  @Test
  void laBrigadeNAgitJamaisSurUnDossierEtSuitSesSignalements() throws Exception {
    long id = documentDelivre();
    mvc.perform(
            post("/api/v1/demandes/" + id + "/recevabilite")
                .with(brigadier())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"recevable\":true,\"francaisAtteste\":true}"))
        .andExpect(status().isForbidden());
    mvc.perform(get("/api/v1/demandes/a-traiter").with(brigadier()))
        .andExpect(jsonPath("$.total").value(0));
    mvc.perform(get("/api/v1/signalements/mes").with(jeton(GUICHET, "GUICHET")))
        .andExpect(status().isForbidden());

    long enCoursAvant = mesSignalements("en-cours").path("enCours").asLong();
    signaler(id, "Numéro de document absent du registre.").andExpect(status().isCreated());
    var enCours = mesSignalements("en-cours");
    assertThat(enCours.path("enCours").asLong()).isEqualTo(enCoursAvant + 1);
    assertThat(enCours.path("elements").get(0).path("aTraiterParMoi").asBoolean()).isFalse();
    long traitesAvant = enCours.path("traites").asLong();
    decider(premierSignalement(id), "CLASSER", "Document vérifié auprès du registre.", directeur())
        .andExpect(status().isNoContent());
    var traites = mesSignalements("traites");
    assertThat(traites.path("traites").asLong()).isEqualTo(traitesAvant + 1);
    assertThat(traites.path("enCours").asLong()).isEqualTo(enCoursAvant);
    assertThat(traites.path("elements").get(0).path("statut").asText()).isEqualTo("classe");
  }

  /** La base refuse à la Brigade toute modification d'un dossier, même hors de l'API (V39). */
  @Test
  void laBaseRefuseALaBrigadeDeModifierUnDossier() throws Exception {
    long id = documentDelivre();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner()) {
      try (PreparedStatement session =
          c.prepareStatement(
              "SELECT set_config('emine.user_id', id::text, false),"
                  + " set_config('emine.interne', 'true', false) FROM utilisateur"
                  + " WHERE keycloak_id = ?::uuid")) {
        session.setString(1, brigade);
        session.executeQuery();
      }
      try (PreparedStatement maj =
          c.prepareStatement("UPDATE demande SET updated_at = now() WHERE id = ?")) {
        maj.setLong(1, id);
        org.assertj.core.api.Assertions.assertThatThrownBy(maj::executeUpdate)
            .hasMessageContaining("n'agit pas");
      }
    }
  }

  /** La base refuse aussi l'annulation par un autre que le signataire (V35). */
  @Test
  void laBaseRefuseLAnnulationParUnAutreQueLeSignataire() throws Exception {
    long id = documentDelivre();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner()) {
      try (PreparedStatement session =
          c.prepareStatement(
              "SELECT set_config('emine.user_id', id::text, false) FROM utilisateur"
                  + " WHERE keycloak_id = ?::uuid")) {
        // Le Ministre signe, mais pas ce document (autorisation de carrière du Directeur).
        session.setString(1, MINISTRE);
        session.executeQuery();
      }
      try (PreparedStatement maj =
          c.prepareStatement(
              "UPDATE document_delivre SET statut = 'non_valide', motif_invalidation ="
                  + " 'Annulation hors du circuit.' WHERE demande_id = ?")) {
        maj.setLong(1, id);
        org.assertj.core.api.Assertions.assertThatThrownBy(maj::executeUpdate)
            .hasMessageContaining("seul son signataire");
      }
    }
  }

  @Test
  void lesAutresProfilsNePeuventPasRevoquerPerm001() throws Exception {
    long id = documentDelivre();
    for (RequestPostProcessor qui :
        new RequestPostProcessor[] {
          // Le Ministre ne signe pas une autorisation de carrière : il ne l'annule pas.
          jeton(MINISTRE, "MINISTRE"),
          brigadier(),
          jeton(GUICHET, "GUICHET"),
          jeton(INVESTISSEUR, "INVESTISSEUR")
        }) {
      revoquer(id, "Tentative de révocation non autorisée.", qui)
          .andExpect(status().isForbidden())
          .andExpect(jsonPath("$.code").value("PERM-001"));
    }
  }

  @Test
  void leMotifEstObligatoireVal001() throws Exception {
    long id = documentDelivre();
    revoquer(id, "  court ", directeur())
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"))
        .andExpect(jsonPath("$.details.champs[0].champ").value("motif"));
    mvc.perform(get("/api/v1/demandes/" + id + "/document").with(directeur()))
        .andExpect(jsonPath("$.valide").value(true));
  }

  @Test
  void laRevocationEstDateeNotifieeEtVisiblePartoutDeLaMemeFacon() throws Exception {
    long id = documentDelivre();
    revoquer(id, "Titre obtenu sur une fausse déclaration.", directeur())
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.revoqueLe").isNotEmpty())
        // L'autorité exacte (titre du signataire de la fiche), jamais « le Ministère ».
        .andExpect(jsonPath("$.revoqueAutorite").value(TITRE_ATTENDU))
        .andExpect(jsonPath("$.revoqueAutoriteEn").value(TITRE_ATTENDU_EN));
    var usager = jeton(INVESTISSEUR, "INVESTISSEUR");
    // « Mes demandes » et « Documents délivrés » disent la même chose.
    mvc.perform(get("/api/v1/demandes/" + id).with(usager))
        .andExpect(jsonPath("$.statut").value("delivree"))
        .andExpect(jsonPath("$.documentRevoque").value(true));
    String numero = numeroDemande(id);
    mvc.perform(
            get("/api/v1/documents-delivres")
                .param("validite", "revoques")
                .param("recherche", numero)
                .with(usager))
        .andExpect(jsonPath("$.elements.length()").value(1))
        .andExpect(jsonPath("$.elements[0].valide").value(false))
        .andExpect(jsonPath("$.elements[0].revoqueLe").isNotEmpty())
        .andExpect(jsonPath("$.elements[0].revoqueAutorite").value(TITRE_ATTENDU))
        .andExpect(
            jsonPath("$.elements[0].motifRevocation")
                .value("Titre obtenu sur une fausse déclaration."))
        .andExpect(jsonPath("$.compteurs.tous").value(1))
        .andExpect(jsonPath("$.compteurs.revoques").value(1))
        .andExpect(jsonPath("$.compteurs.valides").value(0));
    mvc.perform(
            get("/api/v1/documents-delivres")
                .param("validite", "valides")
                .param("recherche", numero)
                .with(usager))
        .andExpect(jsonPath("$.elements.length()").value(0))
        .andExpect(jsonPath("$.total").value(0));
    // Le fichier téléchargé porte la mention « REVOQUE ».
    mvc.perform(get("/api/v1/demandes/" + id + "/document/contenu").with(usager))
        .andExpect(
            org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                .string(
                    "Content-Disposition", org.hamcrest.Matchers.containsString("-REVOQUE.pdf")));
    // L'usager est notifié : espace en ligne et e-mail, pas de SMS (aucune action attendue).
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT string_agg(canal::text, ',' ORDER BY canal::text),"
                    + " max(contenu->>'motif') FROM notification"
                    + " WHERE demande_id = ? AND modele = 'DOCUMENT_REVOQUE'")) {
      ps.setLong(1, id);
      ResultSet rs = ps.executeQuery();
      assertThat(rs.next()).isTrue();
      assertThat(rs.getString(1)).isEqualTo("email,interne");
      assertThat(rs.getString(2)).isEqualTo("Titre obtenu sur une fausse déclaration.");
    }
  }

  @Test
  void unFiltreDeValiditeInconnuEstRefuseVal001() throws Exception {
    mvc.perform(
            get("/api/v1/documents-delivres")
                .param("validite", "expires")
                .with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"));
  }

  @Test
  void lEspaceEnLigneNeSeDesactivePas() throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "UPDATE notification_evenement SET interne = false WHERE modele = 'DOCUMENT_REVOQUE'")) {
      org.assertj.core.api.Assertions.assertThatThrownBy(ps::executeUpdate)
          .hasMessageContaining("notification_evenement_interne_obligatoire");
    }
  }

  private static String numeroDemande(long id) throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement("SELECT numero FROM demande WHERE id = ?")) {
      ps.setLong(1, id);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getString(1);
    }
  }

  /** Autorisation de carrière délivrée, signée par le Directeur national (catalogue, D4). */
  private long documentDelivre() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "ACT");
    DemandesDeTest.pretePourLaDelivrance(id, DIRECTEUR, "FRAIS_DOSSIER", 1_000_000, null);
    mvc.perform(post("/api/v1/demandes/" + id + "/delivrance").with(directeur()))
        .andExpect(status().isOk());
    return id;
  }

  private ResultActions signaler(long id, String motif) throws Exception {
    return mvc.perform(
        post("/api/v1/demandes/" + id + "/document/signalements")
            .with(brigadier())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"motif\":\"" + motif + "\"}"));
  }

  private ResultActions decider(long id, String decision, String motif, RequestPostProcessor qui)
      throws Exception {
    return mvc.perform(
        post("/api/v1/signalements/" + id + "/decision")
            .with(qui)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"decision\":\"" + decision + "\",\"motif\":\"" + motif + "\"}"));
  }

  private long premierSignalement(long id) throws Exception {
    return tools.jackson.databind.json.JsonMapper.builder()
        .build()
        .readTree(
            mvc.perform(get("/api/v1/demandes/" + id + "/document/signalements").with(directeur()))
                .andReturn()
                .getResponse()
                .getContentAsString())
        .path("signalements")
        .get(0)
        .path("id")
        .asLong();
  }

  private long aDecider() throws Exception {
    return tools.jackson.databind.json.JsonMapper.builder()
        .build()
        .readTree(
            mvc.perform(get("/api/v1/signalements/a-decider").with(directeur()))
                .andReturn()
                .getResponse()
                .getContentAsString())
        .path("total")
        .asLong();
  }

  private tools.jackson.databind.JsonNode mesSignalements(String etat) throws Exception {
    return tools.jackson.databind.json.JsonMapper.builder()
        .build()
        .readTree(
            mvc.perform(get("/api/v1/signalements/mes?etat=" + etat).with(brigadier()))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
  }

  private RequestPostProcessor brigadier() {
    return jeton(brigade, "BRIGADE");
  }

  private ResultActions revoquer(long id, String motif, RequestPostProcessor qui) throws Exception {
    return mvc.perform(
        post("/api/v1/demandes/" + id + "/document/revocation")
            .with(qui)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"motif\":\"" + motif.replace("\"", "\\\"") + "\"}"));
  }

  private static RequestPostProcessor directeur() {
    return jeton(DIRECTEUR, "DIRECTEUR");
  }
}
