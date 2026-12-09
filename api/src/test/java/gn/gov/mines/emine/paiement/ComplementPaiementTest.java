package gn.gov.mines.emine.paiement;

import static gn.gov.mines.emine.support.Personas.FISCAL;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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
import java.sql.SQLException;
import java.util.concurrent.atomic.AtomicInteger;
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
 * US-04.12 : pour un paiement au montant inférieur, le Responsable fiscal demande le complément au
 * lieu de rejeter. Le paiement initial n'est pas rejeté ; le demandeur paie le reste par le circuit
 * normal ; la recette est comptée une seule fois, à la date du complément ; le complément a son
 * propre reçu, qui renvoie au paiement initial.
 */
@AutoConfigureMockMvc
@Import(StockageEnMemoire.Config.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class ComplementPaiementTest extends TestIntegration {

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final byte[] PDF =
      "%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n".getBytes(StandardCharsets.US_ASCII);
  private static final String EN_TETE = "date_operation;libelle;montant_gnf;sens\n";
  private static final AtomicInteger UNIQUE = new AtomicInteger();
  private static final String MOTIF = "Montant reçu inférieur aux frais de dossier dus.";

  @Autowired MockMvc mvc;

  @BeforeAll
  void personas() throws Exception {
    Personas.charger();
  }

  @Test
  void leComplementEstDemandeSansRejeterPuisPayeEtLaRecetteCompteeUneFois() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial = virementDeclare(demande);
    long montantDu = montantDu(initial);
    long ligne = ligneImportee("18/11/2026;VIR " + initial + ";" + (montantDu - 1_000_000) + ";C");
    assertThat(decisions(ligne)).containsExactly("COMPLETER", "REJETER");

    // Motif obligatoire, communiqué au demandeur.
    decider(ligne, "{\"decision\":\"COMPLETER\"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details.champs[0].champ").value("motif"));
    decider(ligne, "{\"decision\":\"COMPLETER\",\"motif\":\"" + MOTIF + "\"}")
        .andExpect(status().isNoContent());

    assertThat(DemandesDeTest.statutPaiement(initial)).isEqualTo("complement_attendu");
    assertThat(DemandesDeTest.notifications(demande, "PAIEMENT_COMPLEMENT")).isPositive();
    assertThat(DemandesDeTest.notifications(demande, "PAIEMENT_REJETE")).isZero();
    mvc.perform(get("/api/v1/paiements/" + initial).with(investisseur()))
        .andExpect(jsonPath("$.statut").value("complement_attendu"))
        .andExpect(jsonPath("$.resteAPayerGnf").value(1_000_000))
        .andExpect(jsonPath("$.motifComplement").value(MOTIF))
        .andExpect(jsonPath("$.complementEcheance").isNotEmpty());
    // La demande revient dans « Ce que je dois faire » ; seul le reste est à payer.
    mvc.perform(get("/api/v1/demandes/" + demande).with(investisseur()))
        .andExpect(jsonPath("$.aTraiterParMoi").value(true))
        .andExpect(jsonPath("$.fraisPayes").value(false));
    mvc.perform(get("/api/v1/demandes/" + demande + "/paiements/a-payer").with(investisseur()))
        .andExpect(jsonPath("$.montantGnf").value(1_000_000))
        .andExpect(jsonPath("$.complement.reference").value(initial))
        .andExpect(jsonPath("$.complement.resteGnf").value(1_000_000));
    // Rien n'est compté comme recette tant que le complément n'est pas payé.
    assertThat(lignesJournal("2026-11-18", initial)).isZero();

    // Le demandeur paie le reste par le circuit normal.
    String complement = virementDeclare(demande);
    mvc.perform(get("/api/v1/paiements/" + complement).with(investisseur()))
        .andExpect(jsonPath("$.montantGnf").value(1_000_000))
        .andExpect(jsonPath("$.complementDe").value(initial));
    long ligneComplement = ligneImportee("20/11/2026;VIR " + complement + ";1000000;C");
    assertThat(statutLigne(ligneComplement)).isEqualTo("rapprochee");

    assertThat(DemandesDeTest.statutPaiement(complement)).isEqualTo("paye");
    assertThat(DemandesDeTest.statutPaiement(initial)).isEqualTo("paye");
    mvc.perform(get("/api/v1/paiements/" + initial).with(investisseur()))
        .andExpect(jsonPath("$.montantRecuGnf").value(montantDu))
        .andExpect(jsonPath("$.recuNumero").isNotEmpty())
        .andExpect(jsonPath("$.datePaiement").value(org.hamcrest.Matchers.startsWith("2026-11-2")));
    mvc.perform(get("/api/v1/demandes/" + demande).with(investisseur()))
        .andExpect(jsonPath("$.fraisPayes").value(true));
    // Une seule recette, celle du paiement initial au montant dû, datée du complément.
    assertThat(lignesJournal("2026-11-20", initial)).isEqualTo(1);
    assertThat(lignesJournal("2026-11-20", complement)).isZero();
    // Lot 6-bis : l'initial dit ce qu'il a reçu d'abord et par quoi il a été soldé.
    mvc.perform(get("/api/v1/paiements/" + initial).with(investisseur()))
        .andExpect(jsonPath("$.solde.recuAvantComplementGnf").value(montantDu - 1_000_000))
        .andExpect(jsonPath("$.solde.complementReference").value(complement))
        .andExpect(jsonPath("$.solde.complementMoyen").value("VIREMENT"))
        .andExpect(jsonPath("$.solde.complementGnf").value(1_000_000))
        // Le plafond de remboursement n'est donné qu'aux agents.
        .andExpect(jsonPath("$.plafondRemboursement").doesNotExist());
    mvc.perform(get("/api/v1/paiements/" + complement).with(investisseur()))
        .andExpect(jsonPath("$.solde").doesNotExist());
    // Le journal détaille les deux moyens de la ligne unique.
    JsonNode ligneJournal = ligneJournal("2026-11-20", initial);
    assertThat(ligneJournal.path("montantGnf").asLong()).isEqualTo(montantDu);
    assertThat(ligneJournal.path("complementMoyen").asString()).isEqualTo("VIREMENT");
    assertThat(ligneJournal.path("complementGnf").asLong()).isEqualTo(1_000_000);
    // Plafond de remboursement calculé sur la demande, tous paiements confondus.
    mvc.perform(get("/api/v1/paiements/" + initial).with(fiscal()))
        .andExpect(jsonPath("$.plafondRemboursement.recuGnf").value(montantDu))
        .andExpect(jsonPath("$.plafondRemboursement.engageGnf").value(0))
        .andExpect(jsonPath("$.plafondRemboursement.restantGnf").value(montantDu));
    mvc.perform(
            post("/api/v1/paiements/" + initial + "/remboursements")
                .with(fiscal())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"montantGnf\":500000,\"explication\":\"Trop-perçu constaté au rapprochement.\"}"))
        .andExpect(status().isCreated());
    mvc.perform(get("/api/v1/paiements/" + initial).with(fiscal()))
        .andExpect(jsonPath("$.plafondRemboursement.engageGnf").value(500_000))
        .andExpect(jsonPath("$.plafondRemboursement.restantGnf").value(montantDu - 500_000));
    mvc.perform(
            post("/api/v1/paiements/" + initial + "/remboursements")
                .with(fiscal())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"montantGnf\":"
                        + montantDu
                        + ",\"explication\":\"Au-delà de ce qui reste à rembourser.\"}"))
        .andExpect(status().isBadRequest())
        .andExpect(
            jsonPath("$.details.champs[0].message")
                .value(
                    org.hamcrest.Matchers.containsString("500" + "\u00a0000 GNF déjà remboursés")));

    // Le complément a son propre reçu.
    mvc.perform(get("/api/v1/paiements/" + complement + "/recu").with(investisseur()))
        .andExpect(status().isOk());
    mvc.perform(get("/api/v1/paiements/" + initial + "/recu").with(investisseur()))
        .andExpect(status().isOk());
  }

  @Test
  void laBaseRefuseUnComplementQuiNeRegleePasExactementLeReste() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial = virementDeclare(demande);
    long montantDu = montantDu(initial);
    long ligne = ligneImportee("18/11/2026;VIR " + initial + ";" + (montantDu - 500_000) + ";C");
    decider(ligne, "{\"decision\":\"COMPLETER\",\"motif\":\"" + MOTIF + "\"}")
        .andExpect(status().isNoContent());

    assertThatThrownBy(() -> complementDirect(initial, demande, 400_000))
        .isInstanceOf(SQLException.class)
        .hasMessageContaining("Aucun complément");
  }

  @Test
  void echeanceDepasseeLeResponsableFiscalPeutRejeterEtLaSommeEstProposeeAuRemboursement()
      throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial = virementDeclare(demande);
    long montantDu = montantDu(initial);
    long recu = montantDu - 2_000_000;
    long ligne = ligneImportee("18/11/2026;VIR " + initial + ";" + recu + ";C");
    decider(ligne, "{\"decision\":\"COMPLETER\",\"motif\":\"" + MOTIF + "\"}")
        .andExpect(status().isNoContent());
    // Avant l'échéance : rien à décider.
    assertThat(elementPaiement(initial)).isNull();

    echeancePassee(initial);
    JsonNode e = elementPaiement(initial);
    assertThat(e.path("nature").asString()).isEqualTo("complement_echu");
    assertThat(e.path("decisions").get(0).asString()).isEqualTo("REJETER");
    assertThat(e.path("decisions")).hasSize(1);

    mvc.perform(
            post("/api/v1/encaissements/paiements/" + initial + "/decision")
                .with(fiscal())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"decision\":\"REJETER\",\"motif\":\"Complément non versé dans le délai indiqué.\"}"))
        .andExpect(status().isNoContent());
    assertThat(DemandesDeTest.statutPaiement(initial)).isEqualTo("rejete");
    assertThat(remboursementPropose(initial)).isEqualTo(recu);
  }

  /**
   * Décision du porteur du 09/12/2026 (V68) : le reste viré avec la référence INITIALE n'est plus «
   * tardif » mais un complément probable. Rien d'automatique : le Responsable fiscal le rattache
   * lui-même, le paiement est soldé comme pour un complément reçu, et la référence ouverte pour le
   * reste est annulée (un virement qui la porterait encore arriverait « tardif », remboursable).
   */
  @Test
  void leResteVireAvecLaReferenceInitialeSeRattacheALaMainSansDoubleEncaissement()
      throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial = virementDeclare(demande);
    long montantDu = montantDu(initial);
    long premiere =
        ligneImportee("18/11/2026;VIR " + initial + ";" + (montantDu - 1_000_000) + ";C");
    decider(premiere, "{\"decision\":\"COMPLETER\",\"motif\":\"" + MOTIF + "\"}")
        .andExpect(status().isNoContent());
    // Le demandeur ouvre un virement pour le reste (nouvelle référence)…
    String reste = virementDeclare(demande);
    int confirmations = DemandesDeTest.notifications(demande, "PAIEMENT_CONFIRME");

    // … mais vire avec la référence initiale.
    long ligne = ligneImportee("21/11/2026;VIR RESTE " + initial + ";1000000;C");
    assertThat(statutLigne(ligne)).isEqualTo("ecart");
    JsonNode element = elementLigne(ligne);
    assertThat(element.path("nature").asString()).isEqualTo("complement");
    assertThat(element.path("ecartGnf").asLong()).isZero();
    assertThat(element.path("resteAttenduGnf").asLong()).isEqualTo(1_000_000);
    assertThat(element.path("complementOuvert").asString()).isEqualTo(reste);
    assertThat(decisions(ligne)).containsExactly("RATTACHER", "REMBOURSER", "CLASSER");
    // Rien d'automatique : le paiement attend toujours son complément.
    assertThat(DemandesDeTest.statutPaiement(initial)).isEqualTo("complement_attendu");

    decider(ligne, "{\"decision\":\"RATTACHER\"}").andExpect(status().isNoContent());

    assertThat(DemandesDeTest.statutPaiement(initial)).isEqualTo("paye");
    assertThat(DemandesDeTest.statutPaiement(reste)).isEqualTo("annule");
    assertThat(valeur("SELECT decision FROM ligne_releve WHERE id = ?", ligne))
        .isEqualTo("rattache");
    assertThat(valeur("SELECT traitee_par::text FROM ligne_releve WHERE id = ?", ligne))
        .isNotNull();
    assertThat(DemandesDeTest.notifications(demande, "PAIEMENT_CONFIRME"))
        .isGreaterThan(confirmations);
    mvc.perform(get("/api/v1/paiements/" + initial).with(investisseur()))
        .andExpect(jsonPath("$.montantRecuGnf").value(montantDu))
        .andExpect(jsonPath("$.recuNumero").isNotEmpty())
        .andExpect(
            jsonPath("$.datePaiement").value(org.hamcrest.Matchers.startsWith("2026-11-21")));
    mvc.perform(get("/api/v1/demandes/" + demande).with(investisseur()))
        .andExpect(jsonPath("$.fraisPayes").value(true));
    assertThat(lignesJournal("2026-11-21", initial)).isEqualTo(1);
    // Déjà décidée : une seconde décision est refusée.
    decider(ligne, "{\"decision\":\"RATTACHER\"}").andExpect(status().is4xxClientError());

    // Un virement qui porterait encore la référence annulée est « tardif » (remboursable).
    long tardif = ligneImportee("22/11/2026;VIR " + reste + ";1000000;C");
    assertThat(elementLigne(tardif).path("nature").asString()).isEqualTo("tardif");
    assertThat(DemandesDeTest.statutPaiement(initial)).isEqualTo("paye");
  }

  /**
   * Montant différent du reste : seules les règles existantes. Inférieur : aucune règle de second
   * complément partiel, pas de rattachement (rembourser ou classer). Supérieur : rattaché comme un
   * paiement validé au montant supérieur, l'excédent est proposé au remboursement. Somme déjà reçue
   * sur la référence du reste : pas de rattachement (double encaissement).
   */
  @Test
  void unMontantDifferentDuResteSuitLesReglesExistantes() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial = complementDemande(demande, 1_000_000);
    long inferieure = ligneImportee("21/11/2026;VIR " + initial + ";400000;C");
    assertThat(elementLigne(inferieure).path("ecartGnf").asLong()).isEqualTo(-600_000);
    assertThat(decisions(inferieure)).containsExactly("REMBOURSER", "CLASSER");
    decider(inferieure, "{\"decision\":\"RATTACHER\"}").andExpect(status().is4xxClientError());
    assertThat(DemandesDeTest.statutPaiement(initial)).isEqualTo("complement_attendu");
    decider(inferieure, "{\"decision\":\"REMBOURSER\"}").andExpect(status().isNoContent());
    assertThat(remboursementPropose(initial)).isEqualTo(400_000);

    long autre = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial2 = complementDemande(autre, 1_000_000);
    long montantDu = montantDu(initial2);
    long superieure = ligneImportee("21/11/2026;VIR " + initial2 + ";1500000;C");
    assertThat(decisions(superieure)).containsExactly("RATTACHER", "REMBOURSER", "CLASSER");
    decider(
            superieure,
            "{\"decision\":\"RATTACHER\",\"motif\":\"Reste viré avec l’ancienne référence.\"}")
        .andExpect(status().isNoContent());
    assertThat(DemandesDeTest.statutPaiement(initial2)).isEqualTo("paye");
    mvc.perform(get("/api/v1/paiements/" + initial2).with(investisseur()))
        .andExpect(jsonPath("$.montantRecuGnf").value(montantDu + 500_000));
    assertThat(remboursementPropose(initial2)).isEqualTo(500_000);

    long troisieme = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial3 = complementDemande(troisieme, 1_000_000);
    String reste = virementDeclare(troisieme);
    ligneImportee("21/11/2026;VIR " + reste + ";900000;C"); // reste reçu, montant inférieur
    assertThat(DemandesDeTest.statutPaiement(reste)).isEqualTo("a_verifier");
    long surInitial = ligneImportee("22/11/2026;VIR " + initial3 + ";1000000;C");
    assertThat(decisions(surInitial)).containsExactly("REMBOURSER", "CLASSER");
  }

  /**
   * Concurrence (V68) : un paiement du reste inséré pendant qu'une autre transaction solde (ou
   * rejette) le paiement initial attend la fin de celle-ci, puis est refusé (PAY-019) : la base
   * relit le paiement initial sous verrou. Deux vraies transactions.
   */
  @Test
  void unPaiementDuResteNePeutPasNaitrePendantUnRattachement() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial = complementDemande(demande, 1_000_000);
    try (Connection rattachement = BaseDeDonneesDeTest.connexionOwner()) {
      rattachement.setAutoCommit(false);
      solderSansValider(rattachement, initial);
      var insertion =
          java.util.concurrent.CompletableFuture.supplyAsync(
              () -> {
                try {
                  complementDirect(initial, demande, 1_000_000);
                  return "insere";
                } catch (SQLException e) {
                  return e.getMessage();
                }
              });
      attendreUnVerrou();
      assertThat(insertion).isNotDone();
      rattachement.commit();
      assertThat(insertion.get(30, java.util.concurrent.TimeUnit.SECONDS))
          .contains("Aucun complément");
    }
    assertThat(paiementsDuReste(initial)).isZero();
  }

  /**
   * Concurrence (V68) : le demandeur qui choisit son moyen pendant que le Responsable fiscal solde
   * le paiement initial attend la fin de la décision, puis lit l'état validé : « déjà payé »
   * (PAY-001), jamais un paiement du reste ou du montant total créé à côté.
   */
  @Test
  void leChoixDuMoyenAttendLaDecisionEnCoursPuisLitLEtatValide() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial = complementDemande(demande, 1_000_000);
    try (Connection rattachement = BaseDeDonneesDeTest.connexionOwner()) {
      rattachement.setAutoCommit(false);
      solderSansValider(rattachement, initial);
      var choix =
          java.util.concurrent.CompletableFuture.supplyAsync(
              () -> {
                try {
                  return mvc.perform(
                          post("/api/v1/demandes/" + demande + "/paiements")
                              .with(investisseur())
                              .contentType(MediaType.APPLICATION_JSON)
                              .content("{\"moyen\":\"VIREMENT\"}"))
                      .andReturn()
                      .getResponse()
                      .getContentAsString();
                } catch (Exception e) {
                  return e.toString();
                }
              });
      attendreUnVerrou();
      assertThat(choix).isNotDone();
      rattachement.commit();
      assertThat(choix.get(30, java.util.concurrent.TimeUnit.SECONDS)).contains("PAY-001");
    }
    assertThat(paiementsDuReste(initial)).isZero();
    assertThat(
            valeur(
                "SELECT count(*)::text FROM paiement WHERE demande_id = ? AND statut = 'initie'",
                demande))
        .isEqualTo("0");
  }

  /**
   * Un complément échu avec une ligne « complément probable » non décidée ne propose pas le rejet
   * seul : la ligne se décide d'abord (l'API refuse aussi la décision directe).
   */
  @Test
  void unComplementEchuNeSeRejetteQuApresLaDecisionSurSaLigne() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial = complementDemande(demande, 1_000_000);
    long ligne = ligneImportee("21/11/2026;VIR " + initial + ";400000;C");
    echeancePassee(initial);
    assertThat(elementPaiement(initial)).isNull();
    mvc.perform(
            post("/api/v1/encaissements/paiements/" + initial + "/decision")
                .with(fiscal())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"decision\":\"REJETER\",\"motif\":\"Complément non versé dans le délai.\"}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("PAY-013"));
    assertThat(DemandesDeTest.statutPaiement(initial)).isEqualTo("complement_attendu");

    decider(ligne, "{\"decision\":\"CLASSER\",\"motif\":\"Versement sans rapport avec le reste.\"}")
        .andExpect(status().isNoContent());
    assertThat(elementPaiement(initial).path("decisions").get(0).asString()).isEqualTo("REJETER");
  }

  /**
   * Demande rejetée avec remboursement des frais prévu : l'excédent déjà proposé au rattachement
   * est déduit, jamais proposé deux fois (comme une proposition faite à la main, R7).
   */
  @Test
  void auRejetDeLaDemandeLExcedentDejaProposeEstDeduit() throws Exception {
    long demande = DemandesDeTest.deposee(INVESTISSEUR, "PEI");
    String initial = complementDemande(demande, 1_000_000);
    long montantDu = montantDu(initial);
    long ligne = ligneImportee("21/11/2026;VIR " + initial + ";1500000;C");
    decider(ligne, "{\"decision\":\"RATTACHER\"}").andExpect(status().isNoContent());
    executer(
        "INSERT INTO version_regle_remboursement (version, statut, rembourser_si_rejet,"
            + " date_effet, motif, decidee_le) VALUES ("
            + (900_000 + UNIQUE.incrementAndGet())
            + ", 'retiree', true, DATE '2026-01-01', 'Règle de test : frais remboursés sur rejet',"
            + " now())",
        // Règle du dépôt figée par trigger : reprise ponctuelle, dans une seule transaction.
        "BEGIN",
        "ALTER TABLE demande DISABLE TRIGGER trg_demande_regle_remboursement",
        "UPDATE demande SET regle_remboursement_version = (SELECT max(version) FROM"
            + " version_regle_remboursement WHERE statut = 'retiree' AND version >= 900000)"
            + " WHERE id = "
            + demande,
        "ALTER TABLE demande ENABLE TRIGGER trg_demande_regle_remboursement",
        "COMMIT",
        "UPDATE demande SET statut = 'rejetee', motif_rejet = 'Dossier non conforme au cahier des"
            + " charges' WHERE id = "
            + demande);
    assertThat(
            valeur(
                "SELECT string_agg(r.motif || '=' || r.montant_gnf, ',' ORDER BY r.id)"
                    + " FROM remboursement r JOIN paiement p ON p.id = r.paiement_id"
                    + " WHERE p.demande_id = ?",
                demande))
        .isEqualTo("excedent=500000,rejet_demande=" + montantDu);
  }

  // --- Outils -----------------------------------------------------------------------------

  /** Solde le paiement initial dans une transaction laissée ouverte (verrou tenu). */
  private static void solderSansValider(Connection c, String initial) throws SQLException {
    try (PreparedStatement ps =
        c.prepareStatement(
            "UPDATE paiement SET statut = 'paye', montant_recu_gnf = montant_gnf,"
                + " date_paiement = now() WHERE reference = ?")) {
      ps.setString(1, initial);
      assertThat(ps.executeUpdate()).isEqualTo(1);
    }
  }

  /** Attend qu'une autre transaction soit bloquée sur un verrou (10 s au plus). */
  private static void attendreUnVerrou() throws Exception {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner()) {
      for (int i = 0; i < 200; i++) {
        try (var st = c.createStatement();
            ResultSet rs = st.executeQuery("SELECT count(*) FROM pg_locks WHERE NOT granted")) {
          rs.next();
          if (rs.getInt(1) > 0) {
            return;
          }
        }
        Thread.sleep(50);
      }
    }
    throw new AssertionError("Aucune transaction n'attend de verrou");
  }

  private static long paiementsDuReste(String initial) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT count(*) FROM paiement c JOIN paiement i ON i.id = c.complement_de"
                    + " WHERE i.reference = ?")) {
      ps.setString(1, initial);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getLong(1);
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

  /** Virement déclaré reçu avec {@code manque} GNF de moins, complément demandé. */
  private String complementDemande(long demande, long manque) throws Exception {
    String initial = virementDeclare(demande);
    long montantDu = montantDu(initial);
    long ligne = ligneImportee("18/11/2026;VIR " + initial + ";" + (montantDu - manque) + ";C");
    decider(ligne, "{\"decision\":\"COMPLETER\",\"motif\":\"" + MOTIF + "\"}")
        .andExpect(status().isNoContent());
    return initial;
  }

  private JsonNode elementLigne(long ligne) throws Exception {
    for (JsonNode e : file().path("elements")) {
      if (e.path("ligneId").asLong() == ligne) {
        return e;
      }
    }
    throw new AssertionError("Ligne " + ligne + " absente de la file à vérifier");
  }

  private long ligneImportee(String ligneCsv) throws Exception {
    String csv = EN_TETE + ligneCsv + "\n";
    String corps =
        mvc.perform(
                multipart("/api/v1/releves")
                    .file(
                        new MockMultipartFile(
                            "fichier",
                            "complement" + UNIQUE.incrementAndGet() + ".csv",
                            "text/csv",
                            csv.getBytes(StandardCharsets.UTF_8)))
                    .with(fiscal()))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString();
    long releve = JSON.readTree(corps).path("id").asLong();
    JsonNode lignes =
        JSON.readTree(
            mvc.perform(get("/api/v1/releves/" + releve + "/lignes").with(fiscal()))
                .andReturn()
                .getResponse()
                .getContentAsString());
    return lignes.path("elements").get(0).path("id").asLong();
  }

  private JsonNode file() throws Exception {
    return JSON.readTree(
        mvc.perform(get("/api/v1/encaissements/a-verifier?taille=100").with(fiscal()))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  private java.util.List<String> decisions(long ligne) throws Exception {
    for (JsonNode e : file().path("elements")) {
      if (e.path("ligneId").asLong() == ligne) {
        java.util.List<String> d = new java.util.ArrayList<>();
        e.path("decisions").forEach(n -> d.add(n.asString()));
        return d;
      }
    }
    throw new AssertionError("Ligne " + ligne + " absente de la file à vérifier");
  }

  private JsonNode elementPaiement(String reference) throws Exception {
    for (JsonNode e : file().path("elements")) {
      if ("paiement".equals(e.path("type").asString())
          && reference.equals(e.path("referencePaiement").asString())) {
        return e;
      }
    }
    return null;
  }

  private ResultActions decider(long ligne, String corps) throws Exception {
    return mvc.perform(
        post("/api/v1/encaissements/lignes/" + ligne + "/decision")
            .with(fiscal())
            .contentType(MediaType.APPLICATION_JSON)
            .content(corps));
  }

  private JsonNode ligneJournal(String jour, String reference) throws Exception {
    JsonNode page =
        JSON.readTree(
            mvc.perform(
                    get("/api/v1/encaissements/journal?taille=100&du=" + jour + "&au=" + jour)
                        .with(fiscal()))
                .andReturn()
                .getResponse()
                .getContentAsString());
    for (JsonNode l : page.path("elements")) {
      if (reference.equals(l.path("reference").asString())) {
        return l;
      }
    }
    throw new AssertionError("Ligne absente du journal : " + reference);
  }

  private long lignesJournal(String jour, String reference) throws Exception {
    JsonNode page =
        JSON.readTree(
            mvc.perform(
                    get("/api/v1/encaissements/journal?taille=100&du=" + jour + "&au=" + jour)
                        .with(fiscal()))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    long n = 0;
    for (JsonNode l : page.path("elements")) {
      if (reference.equals(l.path("reference").asString())) {
        n++;
      }
    }
    return n;
  }

  private long montantDu(String reference) throws Exception {
    return JSON.readTree(
            mvc.perform(get("/api/v1/paiements/" + reference).with(investisseur()))
                .andReturn()
                .getResponse()
                .getContentAsString())
        .path("montantGnf")
        .asLong();
  }

  private String virementDeclare(long demande) throws Exception {
    String ref =
        JSON.readTree(
                mvc.perform(
                        post("/api/v1/demandes/" + demande + "/paiements")
                            .with(investisseur())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"moyen\":\"VIREMENT\"}"))
                    .andExpect(status().isCreated())
                    .andReturn()
                    .getResponse()
                    .getContentAsString())
            .path("paiement")
            .path("reference")
            .asString();
    mvc.perform(
            multipart("/api/v1/paiements/" + ref + "/virement")
                .file(new MockMultipartFile("fichier", "ordre.pdf", "application/pdf", PDF))
                .with(investisseur()))
        .andExpect(status().isOk());
    return ref;
  }

  private static String statutLigne(long ligne) throws SQLException {
    return valeur("SELECT statut::text FROM ligne_releve WHERE id = ?", ligne);
  }

  private static void complementDirect(String initial, long demande, long montant)
      throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO paiement (demande_id, objet, moyen, montant_gnf, complement_de)"
                    + " SELECT ?, objet, 'VIREMENT', ?, id FROM paiement WHERE reference = ?")) {
      ps.setLong(1, demande);
      ps.setLong(2, montant);
      ps.setString(3, initial);
      ps.executeUpdate();
    }
  }

  private static void echeancePassee(String reference) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "UPDATE paiement SET complement_echeance = now() - interval '1 day'"
                    + " WHERE reference = ?")) {
      ps.setString(1, reference);
      ps.executeUpdate();
    }
  }

  private static long remboursementPropose(String reference) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT r.montant_gnf FROM remboursement r JOIN paiement p ON p.id = r.paiement_id"
                    + " WHERE p.reference = ?")) {
      ps.setString(1, reference);
      ResultSet rs = ps.executeQuery();
      assertThat(rs.next()).isTrue();
      return rs.getLong(1);
    }
  }

  private static String valeur(String sql, long id) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement(sql)) {
      ps.setLong(1, id);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getString(1);
    }
  }

  private static RequestPostProcessor fiscal() {
    return jeton(FISCAL, "FISCAL");
  }

  private static RequestPostProcessor investisseur() {
    return jeton(INVESTISSEUR, "INVESTISSEUR");
  }
}
