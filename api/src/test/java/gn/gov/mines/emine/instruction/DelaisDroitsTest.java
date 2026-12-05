package gn.gov.mines.emine.instruction;

import static gn.gov.mines.emine.support.Personas.DNM;
import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.DemandesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.TestIntegration;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * US-02.16 (décret D/2014/012, décision L7-Q10, V57) : après une décision favorable, les droits se
 * paient sous 15 jours ouvrables (lundi à vendredi, hors jours fériés, jour de la décision non
 * compté). L'usager est rappelé 5 jours ouvrables avant l'échéance, une seule fois ; l'échéance
 * passée, le dossier est signalé « Délai de paiement dépassé » au guichet unique (CPDM), seul à
 * pouvoir prononcer le rejet motivé. La plateforme ne rejette rien d'elle-même.
 */
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class DelaisDroitsTest extends TestIntegration {

  @Autowired MockMvc mvc;

  long depasse;
  long aRappeler;

  @BeforeAll
  void donnees() throws Exception {
    Personas.charger();
    depasse = decisionIlYA(20); // échéance passée de 5 jours ouvrables
    aRappeler = decisionIlYA(12); // rappel dû (10e jour ouvrable), échéance dans 3 jours ouvrables
  }

  @Test
  void lesJoursOuvrablesSautentLesFinsDeSemaineEtLesJoursFeriesJourDeDepartNonCompte()
      throws Exception {
    // Jeudi 24/12/2026 : vendredi 25 férié (calendrier de démonstration), puis fin de semaine.
    assertThat(sql("SELECT fn_ajouter_jours_ouvrables('2026-12-24'::date, 1)::text"))
        .isEqualTo("2026-12-28");
    // Lundi 28/12 + 5 : 29, 30, 31/12, puis 01/01 férié et fin de semaine, 04 et 05/01.
    assertThat(sql("SELECT fn_ajouter_jours_ouvrables('2026-12-28'::date, 5)::text"))
        .isEqualTo("2027-01-05");
    assertThat(sql("SELECT fn_jours_ouvrables_entre('2026-12-24'::date, '2026-12-28'::date)::text"))
        .isEqualTo("1");
  }

  @Test
  void lEcheanceEstAQuinzeJoursOuvrablesEtLeDepassementEstSignale() throws Exception {
    mvc.perform(get("/api/v1/demandes/" + aRappeler).with(jeton(INVESTISSEUR, "INVESTISSEUR")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.delaiDroits.joursOuvrablesRestants").value(3))
        .andExpect(jsonPath("$.delaiDroits.depasse").value(false));
    mvc.perform(get("/api/v1/demandes/" + depasse).with(jeton(GUICHET, "GUICHET")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.delaiDroits.joursOuvrablesRestants").value(-5))
        .andExpect(jsonPath("$.delaiDroits.depasse").value(true));
  }

  @Test
  void lUsagerEstRappeleUneSeuleFoisEtLeGuichetUniqueEstPrevenuDuDepassement() throws Exception {
    traiter();
    traiter();
    assertThat(DemandesDeTest.notifications(aRappeler, "RAPPEL_PAIEMENT_DROITS")).isEqualTo(1);
    assertThat(DemandesDeTest.notifications(depasse, "RAPPEL_PAIEMENT_DROITS")).isZero();
    // Montant annoncé : droits de la version de la fiche du dépôt.
    assertThat(
            sql(
                "SELECT n.contenu->>'montant_gnf' FROM notification n WHERE n.demande_id = "
                    + aRappeler
                    + " AND n.modele = 'RAPPEL_PAIEMENT_DROITS' AND n.canal = 'email'"))
        .isEqualTo(
            sql(
                "SELECT v.droits_gnf::text FROM demande d JOIN version_document v"
                    + " ON v.id = d.version_document_id WHERE d.id = "
                    + aRappeler));
    assertThat(
            sql(
                "SELECT count(*)::text FROM demande_file WHERE demande_id = "
                    + depasse
                    + " AND groupe = 'paiement-depasse' AND sortie_le IS NULL"))
        .isEqualTo("1");
    assertThat(DemandesDeTest.notifications(depasse, "DELAI_PAIEMENT_DEPASSE")).isPositive();
    assertThat(
            sql(
                "SELECT count(*)::text FROM demande_file WHERE demande_id = "
                    + aRappeler
                    + " AND groupe = 'paiement-depasse'"))
        .isEqualTo("0");
  }

  @Test
  void seulLeGuichetUniquePrononceLeRejetMotiveEtSeulementApresLEcheance() throws Exception {
    String motif = "{\"motif\":\"Droits non payés dans le délai de quinze jours ouvrables.\"}";
    rejeter(aRappeler, GUICHET, "GUICHET", motif)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DEM-020"));
    long id = decisionIlYA(20); // dossier propre à ce test : le rejet le termine
    rejeter(id, INVESTISSEUR, "INVESTISSEUR", motif).andExpect(status().isForbidden());
    rejeter(id, DNM, "DNM", motif)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("PERM-001"));
    rejeter(id, GUICHET, "GUICHET", "{\"motif\":\"Court\"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VAL-001"));
    assertThat(DemandesDeTest.statutEtMotif(id)[0]).isEqualTo("decision");

    rejeter(id, GUICHET, "GUICHET", motif)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.statut").value("rejetee"));
    String[] etat = DemandesDeTest.statutEtMotif(id);
    assertThat(etat[0]).isEqualTo("rejetee");
    assertThat(etat[1]).contains("quinze jours ouvrables");
    assertThat(DemandesDeTest.auteurDernierStatut(id)).isNotNull();
  }

  private ResultActions rejeter(long id, String personne, String profil, String corps)
      throws Exception {
    return mvc.perform(
        post("/api/v1/demandes/" + id + "/rejet-paiement-depasse")
            .with(jeton(personne, profil))
            .contentType(MediaType.APPLICATION_JSON)
            .content(corps));
  }

  /**
   * Permis de recherche (Ministre, droits au barème) décidé il y a {@code ouvrables} jours
   * ouvrables.
   */
  private static long decisionIlYA(int ouvrables) throws SQLException {
    long id = DemandesDeTest.deposee(INVESTISSEUR, "PRE");
    DemandesDeTest.payer(id, "FRAIS_DOSSIER", 3_000_000);
    DemandesDeTest.changerStatut(id, "recevable");
    DemandesDeTest.avisRendus(id);
    DemandesDeTest.circuitDuDecret(id);
    DemandesDeTest.changerStatut(id, "decision");
    int jours =
        Integer.parseInt(
            sql(
                "SELECT (fn_aujourdhui_conakry() - max(j)::date)::text"
                    + " FROM generate_series(fn_aujourdhui_conakry() - 60,"
                    + " fn_aujourdhui_conakry(), interval '1 day') j"
                    + " WHERE fn_jours_ouvrables_entre(j::date, fn_aujourdhui_conakry()) = "
                    + ouvrables));
    DemandesDeTest.statutIlYA(id, "decision", jours);
    sql("SELECT fn_calculer_delai(" + id + ")::text");
    return id;
  }

  private static void traiter() throws SQLException {
    sql("SELECT fn_traiter_delais_droits()::text");
  }

  private static String sql(String requete) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement(requete);
        ResultSet rs = ps.executeQuery()) {
      return rs.next() ? rs.getString(1) : null;
    }
  }
}
