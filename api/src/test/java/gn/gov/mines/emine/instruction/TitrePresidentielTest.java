package gn.gov.mines.emine.instruction;

import static gn.gov.mines.emine.support.Personas.DNM;
import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR_2;
import static gn.gov.mines.emine.support.Personas.MINISTRE;
import static gn.gov.mines.emine.support.Personas.SECRETAIRE_GENERAL;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import java.sql.ResultSet;
import java.time.LocalDate;
import java.time.ZoneId;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * US-02.12 (décret D/2014/012, décisions L7, réponses du porteur du 02/12/2026) : un titre attribué
 * par décret présidentiel (PEI, PESI, CM). Après les avis et la transmission du Secrétaire général,
 * la CPDM enregistre la délibération du Conseil des ministres puis le décret (numéro, date, copie)
 * ; la plateforme délivre une notice d'enregistrement scellée par son cachet, jamais au nom du
 * Président ; la vérification publique renvoie au décret ; seul le décret d'abrogation enregistré
 * rend la notice non valide. Aucune décision automatique, tout est tracé.
 */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class TitrePresidentielTest extends TestIntegration {

  private static final byte[] PDF =
      "%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n".getBytes(StandardCharsets.US_ASCII);

  private static final JsonMapper JSON = JsonMapper.builder().build();

  /** Dates à l'heure de Conakry (L-18). */
  private static final LocalDate AUJOURDHUI = LocalDate.now(ZoneId.of("Africa/Conakry"));

  private static final java.time.format.DateTimeFormatter JJ_MM_AAAA =
      java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");

  @Autowired MockMvc mvc;
  @Autowired StockageEnMemoire stockage;

  /** Agent fictif de la Brigade anti-fraude (signalement d'une notice). */
  private final String brigade = java.util.UUID.randomUUID().toString();

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO utilisateur (profil_id, nom, prenom, email, telephone, keycloak_id)"
                    + " SELECT id, 'Fictif', 'Brigade', ?, '+224600000015', ?::uuid FROM profil"
                    + " WHERE code = 'BRIGADE'")) {
      ps.setString(1, "brigade." + brigade + "@exemple.test");
      ps.setString(2, brigade);
      ps.executeUpdate();
    }
  }

  @Test
  void conseilDesMinistresPuisDecretPuisNoticeScelleeParLaPlateformePuisAbrogation()
      throws Exception {
    long id = transmisParLeSecretaireGeneral("PEI");

    // Plus de décision « favorable » rendue par un profil : le titre est attribué par décret.
    mvc.perform(get(chemin(id, "/decision")).with(guichet()))
        .andExpect(jsonPath("$.parDecret").value(true))
        .andExpect(jsonPath("$.peutDecider").value(false))
        .andExpect(jsonPath("$.signataire").value("Président de la République"));
    mvc.perform(
            post(chemin(id, "/decision"))
                .with(ministre())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"favorable\":true}"))
        .andExpect(status().isForbidden());
    // La garde tient en base, quel que soit le chemin.
    assertThatThrownBy(() -> DemandesDeTest.changerStatut(id, "decision"))
        .hasMessageContaining("décret non enregistré");

    // Le dossier entre dans la file de la CPDM, qui porte le signataire au catalogue (D4).
    mvc.perform(get(chemin(id, "")).with(guichet()))
        .andExpect(jsonPath("$.etapeCircuit").value("conseil-ministres"))
        .andExpect(jsonPath("$.aTraiterParMoi").value(true));
    mvc.perform(get("/api/v1/demandes/a-traiter").with(guichet()))
        .andExpect(jsonPath("$.groupes[*].cle", hasItem("conseil-ministres")));
    mvc.perform(get(chemin(id, "/titre-presidentiel")).with(guichet()))
        .andExpect(jsonPath("$.decretRequis").value(true))
        .andExpect(jsonPath("$.pretPourConseil").value(true))
        .andExpect(jsonPath("$.peutConseil").value(true))
        .andExpect(jsonPath("$.peutDecret").value(false))
        .andExpect(jsonPath("$.peutRejeter").value(false));

    // Seule la CPDM enregistre ; le décret attend la délibération ; copie et motif obligatoires.
    conseil(id, true, jeton(DNM, "DNM"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("DEM-017"));
    decret(id, "D/2026/001/PRG/SGG", AUJOURDHUI, guichet())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DEM-019"));
    mvc.perform(
            multipart(chemin(id, "/titre-presidentiel/conseil-ministres"))
                .param("adopte", "true")
                .param("dateActe", AUJOURDHUI.plusDays(1).toString())
                .param("motif", "Projet de décret adopté en séance.")
                .file(new MockMultipartFile("fichier", "cm.pdf", "application/pdf", PDF))
                .with(guichet()))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"));

    conseil(id, true, guichet()).andExpect(status().isCreated());
    conseil(id, true, guichet()).andExpect(status().isConflict());
    mvc.perform(get(chemin(id, "")).with(guichet()))
        .andExpect(jsonPath("$.etapeCircuit").value("decret"));
    mvc.perform(get(chemin(id, "/titre-presidentiel")).with(guichet()))
        .andExpect(jsonPath("$.conseilAdopte").value(true))
        .andExpect(jsonPath("$.conseilCopieNom").value("cm.pdf"))
        .andExpect(jsonPath("$.peutDecret").value(true));

    String numeroDecret = "D/2026/" + id + "/PRG/SGG";
    decret(id, numeroDecret, AUJOURDHUI, guichet()).andExpect(status().isOk());
    assertThat(DemandesDeTest.statutEtMotif(id)[0]).isIn("decision", "droits_payes");
    mvc.perform(get(chemin(id, "/decision")).with(guichet()))
        .andExpect(jsonPath("$.decisionFavorable").value(true))
        .andExpect(
            jsonPath("$.decisionMotif")
                .value(org.hamcrest.Matchers.containsString("Décret n° " + numeroDecret)));

    // L'investisseur suit le Conseil des ministres et le décret dans sa frise.
    mvc.perform(get(chemin(id, "/suivi")).with(investisseur()))
        .andExpect(
            jsonPath(
                "$.etapes[*].cle",
                contains(
                    "depot",
                    "paiement-frais",
                    "controle",
                    "instruction",
                    "avis-instances",
                    "visa",
                    "conseil-ministres",
                    "decision",
                    "paiement-droits",
                    "signe")))
        .andExpect(jsonPath("$.etapes[6].etat").value("faite"))
        .andExpect(jsonPath("$.etapes[7].etat").value("faite"));
    mvc.perform(get(chemin(id, "/titre-presidentiel")).with(investisseur()))
        .andExpect(status().isForbidden());

    // Droits payés : la CPDM délivre la notice, scellée par le cachet de la plateforme.
    if ("decision".equals(DemandesDeTest.statutEtMotif(id)[0])) {
      DemandesDeTest.payer(id, "DROITS", droits(id));
    }
    mvc.perform(get(chemin(id, "")).with(guichet()))
        .andExpect(jsonPath("$.aTraiterParMoi").value(true));
    mvc.perform(get(chemin(id, "/delivrance")).with(guichet()))
        .andExpect(jsonPath("$.notice").value(true))
        .andExpect(jsonPath("$.peutDelivrer").value(true));
    mvc.perform(get(chemin(id, "/delivrance")).with(ministre()))
        .andExpect(jsonPath("$.peutDelivrer").value(false));
    String reponse =
        mvc.perform(post(chemin(id, "/delivrance")).with(guichet()))
            .andExpect(status().isOk())
            .andExpect(
                jsonPath("$.signataire").value("Cachet électronique de la plateforme e-mine"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    JsonNode document = JSON.readTree(reponse);
    String numero = document.path("numero").asString();
    byte[] pdf = stockage.objet("emine-documents", "documents/" + numero + ".pdf");
    try (PDDocument doc = Loader.loadPDF(pdf)) {
      String texte = new PDFTextStripper().getText(doc).replaceAll("\\s+", " ");
      assertThat(texte)
          .contains("Notice d’enregistrement du titre")
          .contains("N° " + numeroDecret + " du " + AUJOURDHUI.format(JJ_MM_AAAA))
          .contains("Cachet électronique de la plateforme e-mine");
      // L'empreinte peut passer à la ligne : comparée sans espaces.
      assertThat(texte.replace(" ", "")).contains(sha256(PDF));
    }

    // Vérification publique : la notice renvoie au décret.
    String code = document.path("urlVerification").asString().replaceAll(".*/", "");
    mvc.perform(get("/api/v1/verification/" + code))
        .andExpect(jsonPath("$.statut").value("AUTHENTIQUE"))
        .andExpect(jsonPath("$.decretNumero").value(numeroDecret))
        .andExpect(jsonPath("$.decretDate").value(AUJOURDHUI.toString()))
        .andExpect(jsonPath("$.signataire").value("Cachet électronique de la plateforme e-mine"));

    // Copie jointe : le titulaire et les agents téléchargent la copie du décret avec la notice ;
    // personne d'autre (RLS), jamais la page publique.
    mvc.perform(get(chemin(id, "/document")).with(investisseur()))
        .andExpect(jsonPath("$.scelleParLaPlateforme").value(true))
        .andExpect(jsonPath("$.copieDecretNom").value("decret.pdf"));
    mvc.perform(get(chemin(id, "/document/copie-decret")).with(investisseur()))
        .andExpect(status().isOk())
        .andExpect(
            result -> assertThat(result.getResponse().getContentAsByteArray()).isEqualTo(PDF));
    mvc.perform(get(chemin(id, "/document/copie-decret")).with(guichet()))
        .andExpect(status().isOk());
    mvc.perform(
            get(chemin(id, "/document/copie-decret")).with(jeton(INVESTISSEUR_2, "INVESTISSEUR")))
        .andExpect(status().isNotFound());
    // Les autres copies internes (avis, délibération) restent invisibles du titulaire.
    mvc.perform(get(chemin(id, "/titre-presidentiel/conseil-ministres/copie")).with(investisseur()))
        .andExpect(status().isForbidden());

    // Signalement de la Brigade : la CPDM le classe ; elle ne peut pas annuler la notice.
    mvc.perform(
            post(chemin(id, "/document/signalements"))
                .with(jeton(brigade, "BRIGADE"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"motif\":\"Notice présentée par un tiers, à vérifier.\"}"))
        .andExpect(status().isCreated());
    String etatSignalements =
        mvc.perform(get(chemin(id, "/document/signalements")).with(guichet()))
            .andExpect(jsonPath("$.peutAnnuler").value(false))
            .andExpect(jsonPath("$.signalements[0].aTraiterParMoi").value(true))
            .andExpect(jsonPath("$.signalements[0].annulable").value(false))
            .andReturn()
            .getResponse()
            .getContentAsString();
    long signalement =
        JSON.readTree(etatSignalements).path("signalements").get(0).path("id").asLong();
    mvc.perform(
            post("/api/v1/signalements/" + signalement + "/decision")
                .with(guichet())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"decision\":\"ANNULER\",\"motif\":\"Notice contestée par la Brigade.\"}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DOC-013"));

    // Jamais annulée par la plateforme, ni par son « signataire » du catalogue.
    mvc.perform(
            post(chemin(id, "/document/revocation"))
                .with(guichet())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"motif\":\"Annulation demandée par erreur.\"}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DOC-013"));
    assertThatThrownBy(
            () -> {
              try (Connection c = BaseDeDonneesDeTest.connexionOwner();
                  PreparedStatement ps =
                      c.prepareStatement(
                          "UPDATE document_delivre SET statut = 'non_valide',"
                              + " motif_invalidation = 'Essai' WHERE demande_id = ?")) {
                ps.setLong(1, id);
                ps.executeUpdate();
              }
            })
        .hasMessageContaining("décret d'abrogation");

    // Décret d'abrogation enregistré par la CPDM : la notice devient non valide.
    abroger(id, numeroDecret, jeton(DNM, "DNM")).andExpect(status().isForbidden());
    abroger(id, "D/2026/" + (id + 1) + "/PRG/SGG", guichet()).andExpect(status().isCreated());
    mvc.perform(get("/api/v1/verification/" + code))
        .andExpect(jsonPath("$.statut").value("NON_VALIDE"))
        .andExpect(jsonPath("$.abrogationNumero").value("D/2026/" + (id + 1) + "/PRG/SGG"));
    mvc.perform(get(chemin(id, "/document")).with(investisseur()))
        .andExpect(jsonPath("$.valide").value(false))
        .andExpect(
            jsonPath("$.revoqueAutorite")
                .value(org.hamcrest.Matchers.startsWith("Président de la République (décret n° ")));
    // Le titulaire garde la copie du décret d'attribution après l'abrogation.
    mvc.perform(get(chemin(id, "/document/copie-decret")).with(investisseur()))
        .andExpect(status().isOk());

    // Tout est tracé.
    assertThat(journal(id)).isEqualTo(3);
  }

  @Test
  void projetNonAdopteParLeConseilDesMinistresNOuvreQueLeRejetMotive() throws Exception {
    long id = transmisParLeSecretaireGeneral("PSI");
    conseil(id, false, guichet()).andExpect(status().isCreated());
    mvc.perform(get(chemin(id, "/titre-presidentiel")).with(guichet()))
        .andExpect(jsonPath("$.peutDecret").value(false))
        .andExpect(jsonPath("$.peutRejeter").value(true));
    decret(id, "D/2026/002/PRG/SGG", AUJOURDHUI, guichet())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DEM-019"));
    mvc.perform(
            post(chemin(id, "/titre-presidentiel/rejet"))
                .with(guichet())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"motif\":\"Projet de décret non adopté en Conseil des ministres.\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.statut").value("rejetee"));
  }

  @Test
  void unDocumentDuMinistreNePassePasParLeDecret() throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    DemandesDeTest.changerStatut(id, "recevable");
    DemandesDeTest.avisRendus(id);
    mvc.perform(get(chemin(id, "/titre-presidentiel")).with(guichet()))
        .andExpect(jsonPath("$.decretRequis").value(false))
        .andExpect(jsonPath("$.peutConseil").value(false));
    conseil(id, true, guichet())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DEM-019"));
    mvc.perform(get("/api/v1/demandes/a-traiter").with(ministre()))
        .andExpect(jsonPath("$.groupes[*].cle", not(hasItem("conseil-ministres"))));
  }

  /**
   * Titre décidé avant V55 (décision favorable sans décret, rien de délivré) : il n'est ni à signer
   * ni dans les notices ; la CPDM enregistre le décret, puis délivre la notice (V56).
   */
  @Test
  void unTitreDecideAvantLeDecretEstRegulariseParLaCpdm() throws Exception {
    long id = transmisParLeSecretaireGeneral("PEI");
    decideSansDecret(id);
    DemandesDeTest.payer(id, "DROITS", droits(id));
    assertThat(DemandesDeTest.statutEtMotif(id)[0]).isEqualTo("droits_payes");

    mvc.perform(get(chemin(id, "")).with(guichet()))
        .andExpect(jsonPath("$.etapeCircuit").value("decret"))
        .andExpect(jsonPath("$.parDecret").value(true))
        .andExpect(jsonPath("$.avisARendreParMoi").value(false))
        .andExpect(jsonPath("$.aTraiterParMoi").value(true));
    assertThat(files(id)).containsExactly("decret");
    // Listes de « À traiter » alignées sur les files (V56) : « Décrets attendus », pas les notices.
    mvc.perform(
            get("/api/v1/demandes")
                .param("groupe", "decret")
                .param("taille", "100")
                .with(guichet()))
        .andExpect(jsonPath("$.elements[*].id", hasItem((int) id)));
    mvc.perform(
            get("/api/v1/demandes")
                .param("groupe", "notice")
                .param("taille", "100")
                .with(guichet()))
        .andExpect(jsonPath("$.elements[*].id", not(hasItem((int) id))));
    mvc.perform(get(chemin(id, "/delivrance")).with(guichet()))
        .andExpect(jsonPath("$.peutDelivrer").value(false));
    mvc.perform(get(chemin(id, "/delivrance")).with(ministre()))
        .andExpect(jsonPath("$.peutDelivrer").value(false));
    mvc.perform(get(chemin(id, "/titre-presidentiel")).with(guichet()))
        .andExpect(jsonPath("$.aRegulariser").value(true))
        .andExpect(jsonPath("$.peutDecret").value(true))
        .andExpect(jsonPath("$.peutConseil").value(false));

    decret(id, "D/2025/" + id + "/PRG/SGG", AUJOURDHUI, guichet())
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.statut").value("droits_payes"));
    mvc.perform(get(chemin(id, "")).with(guichet()))
        .andExpect(jsonPath("$.etapeCircuit").isEmpty());
    assertThat(files(id)).containsExactly("notice");
    mvc.perform(
            get("/api/v1/demandes")
                .param("groupe", "notice")
                .param("taille", "100")
                .with(guichet()))
        .andExpect(jsonPath("$.elements[*].id", hasItem((int) id)));
    mvc.perform(
            get("/api/v1/demandes")
                .param("groupe", "decret")
                .param("taille", "100")
                .with(guichet()))
        .andExpect(jsonPath("$.elements[*].id", not(hasItem((int) id))));
    mvc.perform(get(chemin(id, "/delivrance")).with(guichet()))
        .andExpect(jsonPath("$.peutDelivrer").value(true));
    mvc.perform(post(chemin(id, "/delivrance")).with(guichet())).andExpect(status().isOk());
    assertThat(files(id)).isEmpty();
  }

  /** Files « à traiter » ouvertes pour la demande (V52). */
  private static java.util.List<String> files(long demande) throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT DISTINCT groupe FROM demande_file WHERE demande_id = ?"
                    + " AND sortie_le IS NULL ORDER BY groupe")) {
      ps.setLong(1, demande);
      ResultSet rs = ps.executeQuery();
      java.util.List<String> groupes = new java.util.ArrayList<>();
      while (rs.next()) {
        groupes.add(rs.getString(1));
      }
      return groupes;
    }
  }

  /**
   * Décision favorable rendue sans décret, comme avant V55 (garde de V55 levée le temps de la
   * reprise).
   */
  private static void decideSansDecret(long id) throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement()) {
      c.setAutoCommit(false);
      st.execute("ALTER TABLE demande DISABLE TRIGGER trg_demande_decision_decret");
      st.execute("UPDATE demande SET statut = 'decision' WHERE id = " + id);
      st.execute(
          "INSERT INTO avis_decision (demande_id, auteur_id, nature, sens, motif)"
              + " SELECT "
              + id
              + ", u.id, 'decision', 'favorable', 'Décision rendue avant V55.'"
              + " FROM utilisateur u WHERE u.keycloak_id = '"
              + MINISTRE
              + "'::uuid");
      st.execute("SET CONSTRAINTS ALL IMMEDIATE");
      st.execute("ALTER TABLE demande ENABLE TRIGGER trg_demande_decision_decret");
      c.commit();
    }
  }

  /** PEI ou PESI : déposé, frais payés, recevable, avis rendus et transmis par le SG. */
  private long transmisParLeSecretaireGeneral(String code) throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, code);
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    DemandesDeTest.changerStatut(id, "recevable");
    DemandesDeTest.avisTechniquesRendus(id);
    DemandesDeTest.avisInstances(id, true);
    mvc.perform(post(chemin(id, "/parapheur/transmission")).with(sg()))
        .andExpect(status().isNoContent());
    return id;
  }

  private ResultActions conseil(long id, boolean adopte, RequestPostProcessor qui)
      throws Exception {
    return mvc.perform(
        multipart(chemin(id, "/titre-presidentiel/conseil-ministres"))
            .param("adopte", String.valueOf(adopte))
            .param("dateActe", AUJOURDHUI.toString())
            .param("motif", "Délibération du Conseil des ministres, séance du jour.")
            .file(new MockMultipartFile("fichier", "cm.pdf", "application/pdf", PDF))
            .with(qui));
  }

  private ResultActions decret(long id, String numero, LocalDate date, RequestPostProcessor qui)
      throws Exception {
    return mvc.perform(
        multipart(chemin(id, "/titre-presidentiel/decret"))
            .param("numero", numero)
            .param("dateActe", date.toString())
            .file(new MockMultipartFile("fichier", "decret.pdf", "application/pdf", PDF))
            .with(qui));
  }

  private ResultActions abroger(long id, String numero, RequestPostProcessor qui) throws Exception {
    return mvc.perform(
        multipart(chemin(id, "/titre-presidentiel/abrogation"))
            .param("numero", numero)
            .param("dateActe", AUJOURDHUI.toString())
            .param("motif", "Titre abrogé par décret pour manquement aux obligations.")
            .file(new MockMultipartFile("fichier", "abrogation.pdf", "application/pdf", PDF))
            .with(qui));
  }

  private long droits(long id) throws Exception {
    String r =
        mvc.perform(get(chemin(id, "/decision")).with(guichet()))
            .andReturn()
            .getResponse()
            .getContentAsString();
    return JSON.readTree(r).path("droitsGnf").asLong();
  }

  /** Empreinte de la copie jointe du décret, portée par la notice. */
  private static String sha256(byte[] contenu) throws Exception {
    return java.util.HexFormat.of()
        .formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(contenu));
  }

  private static int journal(long demande) throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT count(*) FROM journal_audit WHERE table_nom = 'acte_presidentiel'"
                    + " AND (nouvelles_valeurs->>'demande_id')::bigint = ?")) {
      ps.setLong(1, demande);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getInt(1);
    }
  }

  private static String chemin(long id, String suite) {
    return "/api/v1/demandes/" + id + suite;
  }

  private static RequestPostProcessor guichet() {
    return jeton(GUICHET, "GUICHET");
  }

  private static RequestPostProcessor ministre() {
    return jeton(MINISTRE, "MINISTRE");
  }

  private static RequestPostProcessor sg() {
    return jeton(SECRETAIRE_GENERAL, "SECRETAIRE_GENERAL");
  }

  private static RequestPostProcessor investisseur() {
    return jeton(INVESTISSEUR, "INVESTISSEUR");
  }
}
