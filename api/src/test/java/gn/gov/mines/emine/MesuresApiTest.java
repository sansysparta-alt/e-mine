package gn.gov.mines.emine;

import static gn.gov.mines.emine.support.Personas.DNM;
import static gn.gov.mines.emine.support.Personas.FISCAL;
import static gn.gov.mines.emine.support.Personas.GUICHET;
import static gn.gov.mines.emine.support.Personas.INVESTISSEUR_2;
import static gn.gov.mines.emine.support.Personas.MINISTRE;
import static gn.gov.mines.emine.support.Personas.jeton;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.Personas;
import gn.gov.mines.emine.support.TestIntegration;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * Mesure du seuil de 800 ms par appel de l'API (cahier des charges ; recherche : 300 ms), appel par
 * appel, sur un volume proche de la production : l'activité de démonstration ({@code db/demo},
 * environ 120 dossiers sur 12 mois) recopiée {@value #COPIES} fois, soit environ 48 000 dossiers (≈
 * trois mois à 500 dépôts par jour), avec leurs historiques et leurs paiements.
 *
 * <p>Chaque appel passe par toute la pile Spring MVC (sécurité, RLS, jOOQ, JSON) ; 3 appels de mise
 * en route, puis {@value #ESSAIS} mesurés : médiane, 95e centile et maximum. Le seuil s'applique au
 * 95e centile : le pire tirage isolé (bruit du poste) est écarté, le maximum reste affiché. Lancé
 * seul, à la demande (il charge la base de test partagée) : {@code pnpm api:mesures}. Résultats :
 * {@code api/target/mesures-api.md}.
 */
@AutoConfigureMockMvc
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@EnabledIfSystemProperty(named = "mesures", matches = "true")
class MesuresApiTest extends TestIntegration {

  static final int COPIES = 400;
  static final int ESSAIS = 20;
  static final long SEUIL_MS = 800;
  static final long SEUIL_RECHERCHE_MS = 300;

  @Autowired MockMvc mvc;

  long nombreDemandes;
  long idFiche;

  @BeforeAll
  void volume() throws Exception {
    Personas.charger();
    String demo = Files.readString(Path.of("..", "db", "demo", "01-pilotage.sql"));
    try (Connection c = BaseDeDonneesDeTest.connexionSuperutilisateur();
        Statement st = c.createStatement()) {
      st.execute(demo);
      st.execute(
          """
          SET search_path = emine, public;
          SET session_replication_role = replica;
          -- Numéro de la copie c : année d'origine - 2c (6 chiffres conservés, aucune collision
          -- entre copies des deux années de démonstration, jamais une année réelle).
          CREATE FUNCTION pg_temp.copie(t text, c int) RETURNS text LANGUAGE sql IMMUTABLE AS
            $f$ SELECT substr(t, 1, 4) || (substr(t, 5, 4)::int - 2 * c) || substr(t, 9) $f$;
          DO $$
          DECLARE
            c int;
            -- Dossiers d'origine seulement (années 202x) : jamais les copies déjà faites.
            motif text := '^DEM-202[0-9]-9[0-9]{5}$';
          BEGIN
            FOR c IN 10..(9 + %d) LOOP
              INSERT INTO demande (numero, type_document_id, demandeur_id, organisation_id, statut,
                     date_depot, date_recevabilite, workflow_version, motif_rejet, created_at,
                     updated_at, declaration_honneur_le, version_document_id, delai_jours,
                     signataire_profil_id, regle_delai_version, regle_remboursement_version)
              SELECT pg_temp.copie(numero, c), type_document_id,
                     demandeur_id, organisation_id, statut, date_depot, date_recevabilite,
                     workflow_version, motif_rejet, created_at, updated_at, declaration_honneur_le,
                     version_document_id, delai_jours, signataire_profil_id, regle_delai_version,
                     regle_remboursement_version
                FROM demande WHERE numero ~ motif;
              INSERT INTO historique_statut_demande (demande_id, ancien_statut, nouveau_statut,
                     auteur_id, created_at)
              SELECT n.id, h.ancien_statut, h.nouveau_statut, h.auteur_id, h.created_at
                FROM historique_statut_demande h
                JOIN demande o ON o.id = h.demande_id AND o.numero ~ motif
                JOIN demande n ON n.numero = pg_temp.copie(o.numero, c);
              INSERT INTO paiement (reference, demande_id, objet, moyen, montant_gnf, statut,
                     montant_recu_gnf, date_paiement, recu_numero, payeur_id, created_at, updated_at)
              SELECT pg_temp.copie(p.reference, c), n.id, p.objet,
                     p.moyen, p.montant_gnf, p.statut, p.montant_recu_gnf, p.date_paiement,
                     pg_temp.copie(p.recu_numero, c), p.payeur_id,
                     p.created_at, p.updated_at
                FROM paiement p
                JOIN demande o ON o.id = p.demande_id AND o.numero ~ motif
                JOIN demande n ON n.numero = pg_temp.copie(o.numero, c);
              -- État du délai (V43) : mêmes dates, même règle, même délai que l'original.
              INSERT INTO delai_demande (demande_id, depart, delivree_le, echeance, jours_figes,
                     motif_pause, seuil_proche, calcule_le)
              SELECT n.id, dd.depart, dd.delivree_le, dd.echeance, dd.jours_figes,
                     dd.motif_pause, dd.seuil_proche, dd.calcule_le
                FROM delai_demande dd
                JOIN demande o ON o.id = dd.demande_id AND o.numero ~ motif
                JOIN demande n ON n.numero = pg_temp.copie(o.numero, c);
            END LOOP;
          END $$;
          SET session_replication_role = DEFAULT;
          """
              .formatted(COPIES));
      // Historique de notifications d'un agent chargé (US-07.8) : 20 000 messages par agent, dont
      // l'état réel est recalculé à chaque lecture de la cloche.
      st.execute(
          """
          SET search_path = emine, public;
          SET session_replication_role = replica;
          INSERT INTO notification (destinataire_id, canal, modele, demande_id, contenu, statut,
                                    envoyee_le)
          SELECT u.id, 'interne', 'DOSSIER_A_EXAMINER', d.id,
                 '{"sigle": "PR"}'::jsonb, 'envoyee', now()
            FROM utilisateur u, LATERAL (SELECT id FROM demande ORDER BY id LIMIT 20000) d
           WHERE u.keycloak_id = '%s'::uuid;
          INSERT INTO notification (destinataire_id, canal, modele, demande_id, paiement_id,
                                    contenu, statut, envoyee_le)
          SELECT u.id, 'interne', 'PAIEMENT_A_CONTROLER', p.demande_id, p.id, '{}'::jsonb,
                 'envoyee', now()
            FROM utilisateur u, LATERAL (SELECT id, demande_id FROM paiement ORDER BY id LIMIT 20000) p
           WHERE u.keycloak_id = '%s'::uuid;
          -- Un agent chargé : 500 de ses dossiers sont encore dans sa file (« À faire »), les autres
          -- sont traités.
          INSERT INTO demande_file (demande_id, groupe, profil_id, entree_le)
          SELECT n.demande_id, 'a-examiner', u.profil_id, n.created_at - interval '1 minute'
            FROM notification n JOIN utilisateur u ON u.id = n.destinataire_id
           WHERE u.keycloak_id = '%s'::uuid AND n.modele = 'DOSSIER_A_EXAMINER'
           ORDER BY n.id LIMIT 500;
          SET session_replication_role = DEFAULT;
          """
              .formatted(GUICHET, FISCAL, GUICHET));
      // Statistiques et carte de visibilité à jour avant de mesurer : sinon l'autovacuum passe sur
      // les lignes chargées pendant les mesures et fausse les maxima. Hors transaction.
      st.execute("VACUUM ANALYZE");
      try (ResultSet r = st.executeQuery("SELECT count(*), max(id) FROM emine.demande")) {
        r.next();
        nombreDemandes = r.getLong(1);
        idFiche = r.getLong(2);
      }
    }
    assertThat(nombreDemandes).isGreaterThan(40_000);
  }

  record Appel(String libelle, MockHttpServletRequestBuilder requete, RequestPostProcessor qui) {}

  record Resultat(String libelle, long medianeMs, long p95Ms, long maxMs, long seuilMs) {
    boolean conforme() {
      return p95Ms <= seuilMs;
    }
  }

  @Test
  void chaqueAppelPrincipalRepondEnMoinsDe800Ms() throws Exception {
    RequestPostProcessor guichet = jeton(GUICHET, "GUICHET");
    RequestPostProcessor ministre = jeton(MINISTRE, "MINISTRE");
    RequestPostProcessor dnm = jeton(DNM, "DNM");
    RequestPostProcessor fiscal = jeton(FISCAL, "FISCAL");
    RequestPostProcessor investisseur = jeton(INVESTISSEUR_2, "INVESTISSEUR");
    List<Appel> appels =
        List.of(
            new Appel("Catalogue public (types-documents)", get("/api/v1/types-documents"), null),
            new Appel(
                "Liste des demandes, agent (20 par page)",
                get("/api/v1/demandes").param("taille", "20"),
                guichet),
            new Appel(
                "File « À traiter » triée par échéance",
                get("/api/v1/demandes")
                    .param("aTraiter", "true")
                    .param("tri", "echeance")
                    .param("sens", "asc")
                    .param("taille", "20"),
                guichet),
            new Appel("Compteur « À traiter »", get("/api/v1/demandes/a-traiter"), guichet),
            new Appel(
                "Vues exclusives (compteurs des filtres)", get("/api/v1/demandes/vues"), guichet),
            new Appel(
                "Dossiers en retard de mon service",
                get("/api/v1/demandes")
                    .param("enRetard", "true")
                    .param("monService", "true")
                    .param("taille", "20"),
                dnm),
            new Appel(
                "Indicateurs du Ministre (année)",
                get("/api/v1/demandes/indicateurs").param("periode", "annee"),
                ministre),
            new Appel(
                "Évolution mensuelle (12 mois)",
                get("/api/v1/demandes/indicateurs/evolution-mensuelle"),
                ministre),
            new Appel("Fiche d'une demande", get("/api/v1/demandes/" + idFiche), ministre),
            new Appel(
                "Suivi d'une demande (frise)",
                get("/api/v1/demandes/" + idFiche + "/suivi"),
                ministre),
            new Appel(
                "Mes demandes, investisseur (≈ 48 000 dossiers)",
                get("/api/v1/demandes").param("taille", "20"),
                investisseur),
            new Appel(
                "Compteurs de la cloche, agent (20 000 notifications, 500 à faire)",
                get("/api/v1/notifications/compteurs"),
                guichet),
            new Appel(
                "Compteurs de la cloche, fiscal (20 000 notifications)",
                get("/api/v1/notifications/compteurs"),
                fiscal),
            new Appel(
                "Notifications « à faire », agent (20 par page)",
                get("/api/v1/notifications").param("vue", "a-faire").param("taille", "20"),
                guichet),
            new Appel(
                "Notifications « toutes » (À faire en tête), agent (20 par page)",
                get("/api/v1/notifications").param("taille", "20"),
                guichet),
            new Appel(
                "Compteurs de la cloche, investisseur (≈ 48 000 dossiers)",
                get("/api/v1/notifications/compteurs"),
                investisseur),
            new Appel(
                "Journal des encaissements",
                get("/api/v1/encaissements/journal").param("taille", "20"),
                fiscal),
            new Appel(
                "Indicateurs des encaissements", get("/api/v1/encaissements/indicateurs"), fiscal),
            new Appel(
                "Liste des paiements", get("/api/v1/paiements").param("taille", "20"), fiscal));
    List<Appel> recherches =
        List.of(
            new Appel(
                "Recherche par numéro",
                get("/api/v1/demandes").param("q", "DEM-2006-9000").param("taille", "20"),
                guichet),
            new Appel(
                "Recherche par document",
                get("/api/v1/demandes").param("q", "permis").param("taille", "20"),
                guichet));

    List<Resultat> resultats = new ArrayList<>();
    for (Appel a : appels) resultats.add(mesurer(a, SEUIL_MS));
    for (Appel a : recherches) resultats.add(mesurer(a, SEUIL_RECHERCHE_MS));

    StringBuilder rapport =
        new StringBuilder(
            "| Appel | Médiane | 95e centile | Maximum | Seuil | Conforme |\n"
                + "|---|---:|---:|---:|---:|---|\n");
    for (Resultat r : resultats) {
      rapport.append(
          "| %s | %d ms | %d ms | %d ms | %d ms | %s |%n"
              .formatted(
                  r.libelle(),
                  r.medianeMs(),
                  r.p95Ms(),
                  r.maxMs(),
                  r.seuilMs(),
                  r.conforme() ? "oui" : "non"));
    }
    rapport.append(
        "%nVolume : %d demandes ; %d appels mesurés par ligne après 3 de mise en route.%n"
            .formatted(nombreDemandes, ESSAIS));
    Files.writeString(Path.of("target", "mesures-api.md"), rapport, StandardCharsets.UTF_8);
    System.out.println(rapport);

    assertThat(resultats.stream().filter(r -> !r.conforme()).map(Resultat::libelle)).isEmpty();
  }

  private Resultat mesurer(Appel a, long seuilMs) throws Exception {
    long[] durees = new long[ESSAIS];
    MockHttpServletRequestBuilder requete = a.requete();
    if (a.qui() != null) requete = requete.with(a.qui());
    for (int i = -3; i < ESSAIS; i++) {
      long debut = System.nanoTime();
      mvc.perform(requete).andExpect(status().isOk()).andReturn();
      long ms = (System.nanoTime() - debut) / 1_000_000;
      if (i >= 0) durees[i] = ms;
    }
    Arrays.sort(durees);
    // 95e centile au rang le plus proche : 19e des 20 mesures triées.
    int p95 = (int) Math.ceil(0.95 * ESSAIS) - 1;
    return new Resultat(a.libelle(), durees[ESSAIS / 2], durees[p95], durees[ESSAIS - 1], seuilMs);
  }
}
