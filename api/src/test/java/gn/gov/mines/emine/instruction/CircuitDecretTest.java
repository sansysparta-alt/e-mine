package gn.gov.mines.emine.instruction;

import static gn.gov.mines.emine.support.Personas.DIRECTEUR;
import static gn.gov.mines.emine.support.Personas.DNM;
import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.MINISTRE;
import static gn.gov.mines.emine.support.Personas.SECRETAIRE_GENERAL;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.emptyOrNullString;
import static org.hamcrest.Matchers.equalTo;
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
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.LocalDate;
import java.time.ZoneId;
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
 * US-02.13 et partie « avis » de B2 (décision L7-Q8) : avis des instances consultées sans compte
 * (Comité technique des titres, Commission nationale des Mines, Service juridique), enregistrés par
 * le service instructeur avec leur copie ; parapheur du Secrétaire général pour les documents du
 * Ministre ou du Président ; avis conforme du Comité technique.
 */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class CircuitDecretTest extends TestIntegration {

  private static final byte[] PDF =
      "%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n".getBytes(StandardCharsets.US_ASCII);

  /** Dates à l'heure de Conakry (L-18). */
  private static final LocalDate AUJOURDHUI = LocalDate.now(ZoneId.of("Africa/Conakry"));

  @Autowired MockMvc mvc;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  @Test
  void leCatalogueDuDecretDemandeLesAvisDesInstancesEtLeParapheurSelonLeSignataire()
      throws Exception {
    mvc.perform(get("/api/v1/types-documents/PEI"))
        .andExpect(status().isOk())
        .andExpect(
            jsonPath(
                "$.avisInstances[*].code",
                contains("COMITE_TECHNIQUE", "COMMISSION_NATIONALE", "SERVICE_JURIDIQUE")))
        .andExpect(jsonPath("$.avisInstances[0].conforme").value(true))
        .andExpect(jsonPath("$.visaSecretaireGeneral").value(true));
    // Permis de recherche : signé par le Ministre, Service juridique activé.
    mvc.perform(get("/api/v1/types-documents/PRE"))
        .andExpect(
            jsonPath("$.avisInstances[*].code", contains("COMITE_TECHNIQUE", "SERVICE_JURIDIQUE")))
        .andExpect(jsonPath("$.visaSecretaireGeneral").value(true));
    // AECP : Commission nationale, document du Ministre.
    mvc.perform(get("/api/v1/types-documents/ACP"))
        .andExpect(
            jsonPath(
                "$.avisInstances[*].code",
                contains("COMITE_TECHNIQUE", "COMMISSION_NATIONALE", "SERVICE_JURIDIQUE")));
    // Document du Directeur national des Mines : Comité technique seulement, pas de parapheur.
    mvc.perform(get("/api/v1/types-documents/ACT"))
        .andExpect(jsonPath("$.avisInstances[*].code", contains("COMITE_TECHNIQUE")))
        .andExpect(jsonPath("$.visaSecretaireGeneral").value(false));
    // Autres services du Ministère : pas de Comité technique.
    mvc.perform(get("/api/v1/types-documents/COR"))
        .andExpect(jsonPath("$.avisInstances").isEmpty())
        .andExpect(jsonPath("$.visaSecretaireGeneral").value(false));
  }

  @Test
  void permisDeRecherchePrepareParLaCpdmAvisEnregistresParLaCpdmVisaDuSgPuisDecisionDuMinistre()
      throws Exception {
    long id = aLInstruction("PRE");

    // La décision attend les avis des instances.
    DemandesDeTest.avisTechniquesRendus(id);
    mvc.perform(get(chemin(id, "/decision")).with(ministre()))
        .andExpect(jsonPath("$.aDecider").value(false))
        .andExpect(jsonPath("$.peutDecider").value(false));
    decider(id, true, ministre())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DEM-013"));

    mvc.perform(get(chemin(id, "/circuit")).with(guichet()))
        .andExpect(status().isOk())
        .andExpect(
            jsonPath("$.instances[*].code", contains("COMITE_TECHNIQUE", "SERVICE_JURIDIQUE")))
        .andExpect(jsonPath("$.serviceInstructeur").value("CPDM"))
        .andExpect(jsonPath("$.peutEnregistrer").value(true))
        .andExpect(jsonPath("$.parapheur").value("en-attente-avis"));
    mvc.perform(get(chemin(id, "")).with(guichet()))
        .andExpect(jsonPath("$.etapeCircuit").value("avis-instances"))
        // Sigle officiel de la fiche du dépôt, affiché à la place du code (L7-Q4).
        .andExpect(jsonPath("$.sigle").value("PR"))
        // Libellé de la fiche du dépôt : sert aux listes quand la fiche a été retirée du catalogue.
        .andExpect(jsonPath("$.libelleDocument", not(emptyOrNullString())))
        .andExpect(jsonPath("$.libelleDocument", not(equalTo("PR"))))
        .andExpect(jsonPath("$.aTraiterParMoi").value(true))
        // Le guichet enregistre l'avis des instances : ce n'est pas un avis technique à rendre.
        .andExpect(jsonPath("$.avisARendreParMoi").value(false))
        .andExpect(jsonPath("$.parDecret").value(false));
    // L'avis du Service juridique pour le PR est enregistré par la CPDM, pas par la DNM.
    enregistrer(id, "SERVICE_JURIDIQUE", true, jeton(DNM, "DNM"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("DEM-016"));
    // Le demandeur ne lit pas le circuit interne.
    mvc.perform(get(chemin(id, "/circuit")).with(investisseur()))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("PERM-001"));
    // Copie obligatoire, motif obligatoire, date jamais dans le futur.
    mvc.perform(
            multipart(chemin(id, "/avis-instances"))
                .param("instance", "COMITE_TECHNIQUE")
                .param("favorable", "true")
                .param("dateAvis", AUJOURDHUI.toString())
                .param("motif", "Court")
                .file(new MockMultipartFile("fichier", "avis.pdf", "application/pdf", PDF))
                .with(guichet()))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"));
    mvc.perform(
            multipart(chemin(id, "/avis-instances"))
                .param("instance", "COMITE_TECHNIQUE")
                .param("favorable", "true")
                .param("dateAvis", AUJOURDHUI.plusDays(1).toString())
                .param("motif", "Avis favorable du comité sur le programme.")
                .file(new MockMultipartFile("fichier", "avis.pdf", "application/pdf", PDF))
                .with(guichet()))
        .andExpect(status().isBadRequest());

    enregistrer(id, "COMITE_TECHNIQUE", true, guichet()).andExpect(status().isCreated());
    enregistrer(id, "COMITE_TECHNIQUE", true, guichet())
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("DEM-016"));
    // Avant le dernier avis, le Secrétaire général ne peut rien viser.
    mvc.perform(post(chemin(id, "/parapheur/transmission")).with(sg()))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DEM-014"));
    enregistrer(id, "SERVICE_JURIDIQUE", true, guichet()).andExpect(status().isCreated());

    mvc.perform(get(chemin(id, "/circuit")).with(sg()))
        .andExpect(jsonPath("$.parapheur").value("au-parapheur"))
        .andExpect(jsonPath("$.peutViser").value(true))
        .andExpect(jsonPath("$.instances[0].enregistre").value(true))
        .andExpect(jsonPath("$.instances[0].copieNom").value("avis.pdf"))
        .andExpect(jsonPath("$.instances[0].dateAvis").value(AUJOURDHUI.toString()));
    aTraiter(sg()).andExpect(jsonPath("$.groupes[*].cle", hasItem("au-parapheur")));
    mvc.perform(get(chemin(id, "")).with(sg()))
        .andExpect(jsonPath("$.etapeCircuit").value("visa"))
        .andExpect(jsonPath("$.aTraiterParMoi").value(true));
    // Le signataire ne décide qu'après la transmission.
    decider(id, true, ministre())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DEM-014"));
    // Le SG ne transmet pas par un autre profil ; il ne signe rien.
    mvc.perform(post(chemin(id, "/parapheur/transmission")).with(guichet()))
        .andExpect(status().isForbidden());
    decider(id, true, sg()).andExpect(status().isForbidden());

    // Renvoi motivé au service instructeur, puis nouvelle présentation.
    mvc.perform(
            post(chemin(id, "/parapheur/renvoi"))
                .with(sg())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"motif\":\"Copie de l'avis juridique illisible.\"}"))
        .andExpect(status().isNoContent());
    mvc.perform(get(chemin(id, "/circuit")).with(guichet()))
        .andExpect(jsonPath("$.parapheur").value("renvoye"))
        .andExpect(jsonPath("$.peutPresenter").value(true))
        .andExpect(jsonPath("$.visas[0].action").value("renvoyee"))
        .andExpect(jsonPath("$.visas[0].motif").value("Copie de l'avis juridique illisible."));
    mvc.perform(get(chemin(id, "")).with(guichet()))
        .andExpect(jsonPath("$.etapeCircuit").value("renvoi"))
        .andExpect(jsonPath("$.aTraiterParMoi").value(true));
    mvc.perform(post(chemin(id, "/parapheur/transmission")).with(sg()))
        .andExpect(status().isConflict());
    mvc.perform(post(chemin(id, "/parapheur/presentation")).with(guichet()))
        .andExpect(status().isNoContent());
    mvc.perform(post(chemin(id, "/parapheur/transmission")).with(sg()))
        .andExpect(status().isNoContent());
    mvc.perform(get(chemin(id, "/circuit")).with(guichet()))
        .andExpect(jsonPath("$.parapheur").value("transmis"))
        .andExpect(jsonPath("$.peutEnregistrer").value(false));

    // La décision reste celle du Ministre.
    mvc.perform(get(chemin(id, "/decision")).with(ministre()))
        .andExpect(jsonPath("$.peutDecider").value(true))
        .andExpect(jsonPath("$.favorablePossible").value(true));
    decider(id, true, ministre())
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.statut").value("decision"));

    // L'investisseur suit les étapes dans sa frise, sans le sens ni la copie des avis.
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
                    "decision",
                    "paiement-droits",
                    "signe")))
        .andExpect(jsonPath("$.etapes[4].etat").value("faite"))
        .andExpect(jsonPath("$.etapes[5].etat").value("faite"))
        .andExpect(jsonPath("$.etapes[5].date").isNotEmpty());
    mvc.perform(get(chemin(id, "/avis-instances/COMITE_TECHNIQUE/copie")).with(investisseur()))
        .andExpect(status().isForbidden());
    mvc.perform(get(chemin(id, "/pieces")).with(investisseur()))
        .andExpect(jsonPath("$[*].typePiece", not(hasItem("COPIE_AVIS_INSTANCE"))));
    assertThat(copiesVisiblesPar(id, INVESTISSEUR)).isZero();
    // Tout est tracé : avis et visas au journal d'audit.
    assertThat(journal("avis_instance", id)).isEqualTo(2);
    assertThat(journal("visa_secretaire_general", id)).isEqualTo(3);
  }

  @Test
  void avisConformeDefavorableDuComiteTechniqueNOuvreQueLeRejetMotive() throws Exception {
    // AECT : instruite par la DNM, signée par le Directeur national des Mines (pas de parapheur).
    long id = aLInstruction("ACT");
    DemandesDeTest.avisTechniquesRendus(id);
    enregistrer(id, "COMITE_TECHNIQUE", false, guichet())
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("DEM-016"));
    enregistrer(id, "COMITE_TECHNIQUE", false, jeton(DNM, "DNM")).andExpect(status().isCreated());
    mvc.perform(get(chemin(id, "/circuit")).with(jeton(DNM, "DNM")))
        .andExpect(jsonPath("$.parapheur").value("sans-objet"))
        .andExpect(jsonPath("$.avisConformeDefavorable").value(true));
    mvc.perform(get(chemin(id, "/decision")).with(directeur()))
        .andExpect(jsonPath("$.peutDecider").value(true))
        .andExpect(jsonPath("$.favorablePossible").value(false));
    decider(id, true, directeur())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DEM-015"));
    // La garde tient aussi en base, quel que soit le chemin.
    assertThatThrownBy(() -> DemandesDeTest.changerStatut(id, "decision"))
        .hasMessageContaining("avis conforme");
    mvc.perform(
            post(chemin(id, "/decision"))
                .with(directeur())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"favorable\":false,\"motif\":\"Avis défavorable du Comité technique.\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.statut").value("rejetee"));
  }

  @Test
  void unDossierDuDirecteurNePassePasParLeParapheur() throws Exception {
    long id = aLInstruction("ACT");
    DemandesDeTest.avisTechniquesRendus(id);
    enregistrer(id, "COMITE_TECHNIQUE", true, jeton(DNM, "DNM")).andExpect(status().isCreated());
    mvc.perform(post(chemin(id, "/parapheur/transmission")).with(sg()))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DEM-014"));
    decider(id, true, directeur()).andExpect(status().isOk());
  }

  @Test
  void uneDemandeDeposeeAvantLaNouvelleFicheGardeLeCircuitDeSonDepot() throws Exception {
    long id = aLInstruction("PRE");
    // Fiche du dépôt sans avis d'instance ni parapheur (version précédente de la fiche) : la fiche
    // d'une demande déposée est figée par trigger, levé ici en propriétaire pour ce seul test.
    // Les deux critères comptent : une autre classe de test (NotificationsAgentsTest) pose sur la
    // même base une copie de fiche PRE sans instance mais avec parapheur, de numéro plus élevé.
    try (Connection c = BaseDeDonneesDeTest.connexionOwner()) {
      c.setAutoCommit(false);
      try (var st = c.createStatement();
          PreparedStatement ps =
              c.prepareStatement(
                  "UPDATE demande SET version_document_id = (SELECT v.id FROM version_document v"
                      + " WHERE v.type_document_id = demande.type_document_id"
                      + " AND cardinality(v.avis_instances) = 0"
                      + " AND NOT v.visa_secretaire_general ORDER BY v.numero DESC LIMIT 1)"
                      + " WHERE id = ?")) {
        st.execute("ALTER TABLE demande DISABLE TRIGGER trg_demande_avant");
        ps.setLong(1, id);
        ps.executeUpdate();
        st.execute("ALTER TABLE demande ENABLE TRIGGER trg_demande_avant");
        c.commit();
      } catch (Exception e) {
        c.rollback();
        throw e;
      }
    }
    DemandesDeTest.avisTechniquesRendus(id);
    mvc.perform(get(chemin(id, "/circuit")).with(guichet()))
        .andExpect(jsonPath("$.instances").isEmpty())
        .andExpect(jsonPath("$.peutEnregistrer").value(false));
    decider(id, true, ministre()).andExpect(status().isOk());
  }

  /** Demande déposée par l'investisseur, frais payés, déclarée recevable (hors API). */
  private long aLInstruction(String code) throws Exception {
    long id = DemandesDeTest.deposee(INVESTISSEUR, code);
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 1_000_000);
    DemandesDeTest.changerStatut(id, "recevable");
    return id;
  }

  private ResultActions enregistrer(
      long id, String instance, boolean favorable, RequestPostProcessor qui) throws Exception {
    return mvc.perform(
        multipart(chemin(id, "/avis-instances"))
            .param("instance", instance)
            .param("favorable", String.valueOf(favorable))
            .param("dateAvis", AUJOURDHUI.toString())
            .param("motif", "Avis de l'instance consultée, séance du jour.")
            .file(new MockMultipartFile("fichier", "avis.pdf", "application/pdf", PDF))
            .with(qui));
  }

  private ResultActions decider(long id, boolean favorable, RequestPostProcessor qui)
      throws Exception {
    return mvc.perform(
        post(chemin(id, "/decision"))
            .with(qui)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"favorable\":" + favorable + "}"));
  }

  private ResultActions aTraiter(RequestPostProcessor qui) throws Exception {
    return mvc.perform(get("/api/v1/demandes/a-traiter").with(qui));
  }

  private static int copiesVisiblesPar(long demande, String keycloakId) throws Exception {
    try (Connection c =
            DriverManager.getConnection(
                BaseDeDonneesDeTest.demarrer().getJdbcUrl(),
                "emine_app",
                BaseDeDonneesDeTest.MDP_APP);
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT set_config('emine.user_id', (SELECT id::text FROM utilisateur"
                    + " WHERE keycloak_id = ?::uuid), false), set_config('emine.interne', 'off',"
                    + " false)")) {
      ps.setString(1, keycloakId);
      ps.executeQuery();
      try (PreparedStatement q =
          c.prepareStatement(
              "SELECT (SELECT count(*) FROM piece_jointe WHERE demande_id = ? AND interne)"
                  + " + (SELECT count(*) FROM avis_instance WHERE demande_id = ?)")) {
        q.setLong(1, demande);
        q.setLong(2, demande);
        ResultSet rs = q.executeQuery();
        rs.next();
        return rs.getInt(1);
      }
    }
  }

  private static int journal(String table, long demande) throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT count(*) FROM journal_audit WHERE table_nom = ?"
                    + " AND (nouvelles_valeurs->>'demande_id')::bigint = ?")) {
      ps.setString(1, table);
      ps.setLong(2, demande);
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

  private static RequestPostProcessor directeur() {
    return jeton(DIRECTEUR, "DIRECTEUR");
  }

  private static RequestPostProcessor sg() {
    return jeton(SECRETAIRE_GENERAL, "SECRETAIRE_GENERAL");
  }

  private static RequestPostProcessor investisseur() {
    return jeton(INVESTISSEUR, "INVESTISSEUR");
  }
}
