package gn.gov.mines.emine.catalogue;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import gn.gov.mines.emine.catalogue.infrastructure.TypeDocumentRepositoryTestAcces;
import gn.gov.mines.emine.support.BaseDeDonneesDeTest;
import gn.gov.mines.emine.support.TestIntegration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;

/**
 * US-02.1 : le catalogue des 15 documents est public, avec les libellés de l'application (D2), le
 * délai, les pièces requises, le signataire paramétré (D4) et les tarifs en GNF entiers.
 */
@AutoConfigureMockMvc
class CatalogueTest extends TestIntegration {

  @Autowired MockMvc mvc;
  @Autowired Catalogue catalogue;

  @Test
  void leCatalogueEstPublicEtSuitLeDecret() throws Exception {
    // Décret D/2014/012 : 16 fiches du décret et 8 autres services en vigueur (V44) ; PEX et CAR
    // retirées, remplacées (V46) ; CEX et KIM désactivées pour la V1 (V26).
    mvc.perform(get("/api/v1/types-documents"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$", hasSize(24)))
        .andExpect(jsonPath("$[*].code", not(hasItem("PEX"))))
        .andExpect(jsonPath("$[*].code", not(hasItem("CAR"))))
        .andExpect(jsonPath("$[*].code", not(hasItem("CEX"))))
        .andExpect(jsonPath("$[*].code", not(hasItem("KIM"))))
        // Titres miniers de la CPDM en tête, puis autorisations de la DNM, explosifs, autres.
        .andExpect(jsonPath("$[0].categorie").value("TITRES_CPDM"))
        .andExpect(jsonPath("$[23].categorie").value("AUTRES"));
  }

  @Test
  void unDocumentDonneSigleSignataireRegistreDelaiPiecesEtTarifs() throws Exception {
    mvc.perform(get("/api/v1/types-documents/PSI"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.sigle").value("PESI"))
        .andExpect(jsonPath("$.libelleFr").value("Permis d’exploitation semi-industrielle"))
        .andExpect(jsonPath("$.categorie").value("TITRES_CPDM"))
        .andExpect(jsonPath("$.serviceRegistre").value("CPDM"))
        .andExpect(jsonPath("$.signataire").value("Président de la République"))
        .andExpect(jsonPath("$.valeursProvisoires").value(true))
        .andExpect(jsonPath("$.delaiJours").value(60))
        .andExpect(jsonPath("$.tarifs.fraisDossierGnf").value(4_000_000))
        .andExpect(jsonPath("$.tarifs.droitsGnf").value(10_000_000))
        .andExpect(jsonPath("$.tarifs.attestationGnf").doesNotExist())
        .andExpect(jsonPath("$.tarifs.aPayerAuDepotGnf").value(4_000_000));
  }

  /**
   * Les 13 titres du décret D/2014/012 (16 fiches, L7-Q2) : sigle, service de registre et
   * signataire par défaut (V44, décisions L7 de docs/01 §3).
   */
  @Test
  void lesTitresDuDecretOntLeurSigleLeurRegistreEtLeurSignataire() {
    record Attendu(String code, String sigle, String registre, String signataire) {}
    var attendus =
        java.util.List.of(
            new Attendu("PRE", "PR", "CPDM", "Ministre"),
            new Attendu("PEI", "PEI", "CPDM", "Président de la République"),
            new Attendu("PSI", "PESI", "CPDM", "Président de la République"),
            new Attendu("CMI", "CM", "CPDM", "Président de la République"),
            new Attendu("PRC", "AR", "DNM", "Ministre"),
            new Attendu("ARC", "ARC", "DNM", "Directeur national des Mines"),
            new Attendu("AEA", "AEA", "DNM", "Directeur national des Mines"),
            new Attendu("ACP", "AECP", "DNM", "Ministre"),
            new Attendu("ACT", "AECT", "DNM", "Directeur national des Mines"),
            new Attendu("AUS", "AUSC", "DNM", "Directeur national des Mines"),
            new Attendu("ARM", "AERM", "DNM", "Directeur national des Mines"),
            new Attendu("CPR", "CP", "DNM", "Directeur national des Mines"),
            new Attendu("EXI", "AEXP", "DNM", "Ministre"),
            new Attendu("EXA", "AEXP-A", "DNM", "Directeur national des Mines"),
            new Attendu("EXD", "AEXP-D", "DNM", "Directeur national des Mines"),
            new Attendu("EXB", "AEXP-B", "DNM", "Directeur national des Mines"));
    for (Attendu a : attendus) {
      assertThat(catalogue.trouverActif(a.code()))
          .as(a.code())
          .get()
          .satisfies(
              t -> {
                assertThat(t.sigle()).isEqualTo(a.sigle());
                assertThat(t.serviceRegistre()).isEqualTo(a.registre());
                assertThat(t.signataire()).isEqualTo(a.signataire());
                assertThat(t.categorie()).isNotEqualTo("AUTRES");
              });
    }
    // Durée de validité du document délivré (L7-Q6) : celle du titre ; à confirmer (vide) pour PR,
    // CM et AR ; 6 mois pour les autres.
    assertThat(catalogue.trouverActif("PEI").orElseThrow().dureeValiditeMois()).isEqualTo(180);
    assertThat(catalogue.trouverActif("PSI").orElseThrow().dureeValiditeMois()).isEqualTo(60);
    assertThat(catalogue.trouverActif("PRE").orElseThrow().dureeValiditeMois()).isNull();
    assertThat(catalogue.trouverActif("CMI").orElseThrow().dureeValiditeMois()).isNull();
    assertThat(catalogue.trouverActif("PRC").orElseThrow().dureeValiditeMois()).isNull();
    assertThat(catalogue.trouverActif("EXB").orElseThrow().dureeValiditeMois()).isEqualTo(6);
    // « Directeur général » n'existe pas (R10) : plus aucune fiche ne le porte.
    assertThat(catalogue.lister()).noneMatch(t -> t.signataire().equals("Directeur général"));
    // Les explosifs sont une famille à part ; COR reste parmi les autres services (L7-Q5).
    assertThat(catalogue.trouverActif("EXB").orElseThrow().categorie()).isEqualTo("EXPLOSIFS");
    assertThat(catalogue.trouverActif("COR").orElseThrow().categorie()).isEqualTo("AUTRES");
  }

  /** Lot N1 (V65) : délais cibles mis à jour, provisoires ; frais et signataires inchangés. */
  @Test
  void lesDelaisCiblesSontMisAJour() {
    java.util.Map.of("PRE", 45, "ACT", 30, "EXD", 20, "EXB", 10)
        .forEach(
            (code, jours) ->
                assertThat(catalogue.trouverActif(code).orElseThrow())
                    .as(code)
                    .extracting(TypeDocument::delaiJours, TypeDocument::valeursProvisoires)
                    .containsExactly(jours, true));
  }

  /** Lot N1 (V65) : pièces ajoutées à la suite, en français et en anglais, dans le même ordre. */
  @Test
  void lesPiecesNouvellesSAjoutentSansEnRetirer() {
    piecesDe(
        "PSI",
        java.util.List.of(
            "Étude de faisabilité",
            "Étude d’impact environnemental et social",
            "Statuts de la société",
            "Extrait du registre du commerce",
            "Plan de restauration",
            "Preuve de capital 100 % guinéen"),
        "Proof of 100% Guinean capital");
    piecesDe(
        "ARC",
        java.util.List.of(
            "Plan de recherche",
            "Périmètre de la zone",
            "Pièce d’identité ou statuts",
            "Accord foncier"),
        "Land agreement");
    java.util.Map.of(
            "CMI", java.util.List.of("Projet de convention minière"),
            "AUS", java.util.List.of("Fiches de sécurité"),
            "ARM", java.util.List.of("Étude des résidus", "Plan de gestion environnementale"),
            "CPR", java.util.List.of("Justificatif d’activité de prospection"),
            "EXA", java.util.List.of("Fournisseur"))
        .forEach(
            (code, ajouts) -> {
              TypeDocument t = catalogue.trouverActif(code).orElseThrow();
              int anciennes = code.equals("CMI") ? 4 : 3;
              assertThat(t.piecesRequises()).as(code).hasSize(anciennes + ajouts.size());
              assertThat(t.piecesRequises()).as(code).endsWith(ajouts.toArray(String[]::new));
              assertThat(t.piecesRequisesEn()).as(code).hasSameSizeAs(t.piecesRequises());
            });
  }

  private void piecesDe(String code, java.util.List<String> attendues, String derniereEn) {
    TypeDocument t = catalogue.trouverActif(code).orElseThrow();
    assertThat(t.piecesRequises()).as(code).containsExactlyElementsOf(attendues);
    assertThat(t.piecesRequisesEn()).as(code).hasSameSizeAs(attendues).endsWith(derniereEn);
  }

  /**
   * Lot N1 (V65) : chaque fiche modifiée garde sa version précédente, intacte, que suivent les
   * demandes déjà déposées.
   */
  @Test
  void lAncienneVersionResteIntacte() throws Exception {
    try (var c = BaseDeDonneesDeTest.connexionOwner();
        var st = c.createStatement();
        var rs =
            st.executeQuery(
                "SELECT count(*), count(*) FILTER (WHERE a.statut = 'remplacee'"
                    + " AND a.sigle = n.sigle AND a.signe_par = n.signe_par"
                    + " AND a.frais_dossier_gnf IS NOT DISTINCT FROM n.frais_dossier_gnf"
                    + " AND a.avis_instances = n.avis_instances),"
                    + " max(a.delai_jours) FILTER (WHERE td.code = 'PRE'),"
                    + " max(a.pieces_cles) FILTER (WHERE td.code = 'ARC')"
                    + " FROM version_document n"
                    + " JOIN type_document td ON td.id = n.type_document_id"
                    + " JOIN version_document a ON a.type_document_id = n.type_document_id"
                    + " AND a.numero = n.numero - 1"
                    + " WHERE n.motif LIKE 'Mise à jour du catalogue du 08/12/2026%'")) {
      rs.next();
      assertThat(rs.getInt(1)).isEqualTo(11);
      assertThat(rs.getInt(2)).isEqualTo(11);
      assertThat(rs.getInt(3)).isEqualTo(30);
      assertThat(rs.getString(4))
          .isEqualTo("Programme de travaux, Carte de la zone, Pièce d’identité ou statuts");
    }
  }

  @Test
  void uneAttestationSePaieEnUneFoisAuDepot() throws Exception {
    mvc.perform(get("/api/v1/types-documents/EXC"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.tarifs.fraisDossierGnf").doesNotExist())
        .andExpect(jsonPath("$.tarifs.aPayerAuDepotGnf").value(200_000));
  }

  @Test
  void unCodeInconnuDonneSys002() throws Exception {
    mvc.perform(get("/api/v1/types-documents/ZZZ"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("SYS-002"));
  }

  @Test
  void leSignataireVientDuCatalogueEtNonDuCode() {
    // D4 : chaque document porte son signataire paramétré.
    assertThat(catalogue.lister()).allSatisfy(t -> assertThat(t.signataire()).isNotBlank());
    assertThat(catalogue.trouverActif("COR"))
        .get()
        .extracting(TypeDocument::signataire)
        .isEqualTo("Directeur national des Mines");
  }

  @Test
  void lesPiecesClesSontDecoupees() {
    assertThat(TypeDocumentRepositoryTestAcces.pieces(" statuts ,  capacités,, carte "))
        .containsExactly("Statuts", "Capacités", "Carte");
    assertThat(TypeDocumentRepositoryTestAcces.pieces(null)).isEmpty();
  }
}
