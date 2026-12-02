package gn.gov.mines.emine.catalogue.domaine;

import static org.assertj.core.api.Assertions.assertThat;

import gn.gov.mines.emine.catalogue.domaine.RegleFiche.Action;
import gn.gov.mines.emine.catalogue.domaine.RegleFiche.Changement;
import gn.gov.mines.emine.catalogue.domaine.VersionFiche.ContenuFiche;
import gn.gov.mines.emine.catalogue.domaine.VersionFiche.Profil;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

/** US-02.2 : règles de la fiche (pièces, changements montrés au Ministre, action par profil). */
class RegleFicheTest {

  private static final ContenuFiche PEX =
      new ContenuFiche(
          "Permis d'exploitation",
          null,
          List.of("Étude de faisabilité", "EIES"),
          60,
          "DNM + Inspection",
          "Ministre",
          List.of(new Profil("DNM", "Agent DNM")),
          true,
          5_000_000L,
          15_000_000L,
          null,
          List.of(),
          null,
          "PEX",
          "TITRES_CPDM",
          "CPDM",
          false,
          6,
          List.of(
              new VersionFiche.InstanceConsultee(
                  "COMITE_TECHNIQUE",
                  "Comité technique des titres",
                  "Technical Committee on Mining Titles",
                  true)),
          true);

  @Test
  void lesPiecesEnAnglaisSontToutesTraduitesOuAucune() {
    // US-02.9 : une traduction par pièce, dans le même ordre ; aucune = repli sur le français.
    assertThat(RegleFiche.piecesEn(List.of("Feasibility study", " EIA "), 2))
        .contains(List.of("Feasibility study", "EIA"));
    assertThat(RegleFiche.piecesEn(List.of("", " "), 2)).contains(List.of());
    assertThat(RegleFiche.piecesEn(null, 2)).contains(List.of());
    assertThat(RegleFiche.piecesEn(List.of("Feasibility study"), 2)).isEmpty();
    assertThat(RegleFiche.piecesEn(List.of("Study, plan", "EIA"), 2)).isEmpty();
    assertThat(
            RegleFiche.changements(
                    PEX,
                    new ContenuFiche(
                        PEX.libelleFr(),
                        null,
                        PEX.pieces(),
                        60,
                        PEX.instruitPar(),
                        PEX.signataire(),
                        PEX.avis(),
                        true,
                        5_000_000L,
                        15_000_000L,
                        null,
                        List.of("Feasibility study", "ESIA"),
                        "DNM + Inspection",
                        PEX.sigle(),
                        PEX.categorie(),
                        PEX.serviceRegistre(),
                        false,
                        6,
                        PEX.instances(),
                        true))
                .stream()
                .map(RegleFiche.Changement::champ))
        .containsExactly("piecesEn", "instruitParEn");
  }

  @Test
  void lesPiecesSontNettoyeesSansDoublonNiVirgule() {
    assertThat(RegleFiche.pieces(List.of("  EIES ", "", "eies", "Plan   de restauration")))
        .contains(List.of("EIES", "Plan de restauration"));
    assertThat(RegleFiche.pieces(List.of("Statuts, capacités"))).isEmpty();
    assertThat(RegleFiche.pieces(List.of(" ", ""))).isEmpty();
    assertThat(RegleFiche.pieces(List.of("x"))).isEmpty();
    String[] trop = new String[RegleFiche.PIECES_MAX + 1];
    Arrays.setAll(trop, i -> "Pièce " + i);
    assertThat(RegleFiche.pieces(List.of(trop))).isEmpty();
    assertThat(RegleFiche.piecesCles(List.of("A b", "C d"))).isEqualTo("A b, C d");
  }

  @Test
  void lesChangementsDonnentAncienneEtNouvelleValeurDansLOrdreDeLaFiche() {
    ContenuFiche apres =
        new ContenuFiche(
            "Permis d'exploitation",
            "Mining licence",
            List.of("Étude de faisabilité", "EIES"),
            45,
            "DNM + Inspection",
            "Directeur national des Mines",
            List.of(new Profil("DNM", "Agent DNM"), new Profil("GEOLOGUE", "Géologue (DNG)")),
            false,
            5_000_000L,
            16_000_000L,
            null,
            List.of(),
            null,
            "PEI",
            "AUTRES",
            "DNM",
            true,
            12,
            List.of(
                new VersionFiche.InstanceConsultee(
                    "COMITE_TECHNIQUE",
                    "Comité technique des titres",
                    "Technical Committee on Mining Titles",
                    true),
                new VersionFiche.InstanceConsultee(
                    "SERVICE_JURIDIQUE", "Service juridique", "Legal Department", false)),
            false);
    assertThat(RegleFiche.changements(PEX, apres))
        .containsExactly(
            new Changement("sigle", "PEX", "PEI"),
            new Changement("libelleEn", null, "Mining licence"),
            new Changement("delaiJours", "60", "45"),
            new Changement("categorie", "TITRES_CPDM", "AUTRES"),
            new Changement("serviceRegistre", "CPDM", "DNM"),
            new Changement("signataire", "Ministre", "Directeur national des Mines"),
            new Changement("avis", "Agent DNM", "Agent DNM · Géologue (DNG)"),
            new Changement(
                "instances",
                "Comité technique des titres",
                "Comité technique des titres · Service juridique"),
            new Changement("actif", "true", "false"),
            new Changement("droitsGnf", "15000000", "16000000"),
            new Changement("dureeValiditeMois", "6", "12"),
            new Changement("valeursProvisoires", "false", "true"));
    assertThat(RegleFiche.changeTarifs(PEX, apres)).isTrue();
    assertThat(RegleFiche.memesObjets(PEX, apres)).isTrue();
    assertThat(RegleFiche.changeSignataire(PEX, apres)).isTrue();
    assertThat(RegleFiche.changements(PEX, PEX)).isEmpty();
  }

  @Test
  void lesObjetsPayesNeChangentPasParUneVersion() {
    ContenuFiche avecAttestation =
        new ContenuFiche(
            PEX.libelleFr(),
            null,
            PEX.pieces(),
            60,
            PEX.instruitPar(),
            "Ministre",
            PEX.avis(),
            true,
            5_000_000L,
            15_000_000L,
            100_000L,
            List.of(),
            null,
            "PEX",
            "TITRES_CPDM",
            "CPDM",
            false,
            6,
            PEX.instances(),
            true);
    assertThat(RegleFiche.memesObjets(PEX, avecAttestation)).isFalse();
  }

  @Test
  void leSigleOfficielSuitLeDecret() {
    assertThat(RegleFiche.sigleValide("PR")).isTrue();
    assertThat(RegleFiche.sigleValide("PESI")).isTrue();
    assertThat(RegleFiche.sigleValide("AEXP-A")).isTrue();
    assertThat(RegleFiche.sigleValide("P")).isFalse();
    assertThat(RegleFiche.sigleValide("pr")).isFalse();
    assertThat(RegleFiche.sigleValide("AEXP-")).isFalse();
    assertThat(RegleFiche.sigleValide(null)).isFalse();
  }

  @Test
  void leMinistreDecideLAdministrateurAttendLesAutresNeFontRien() {
    assertThat(RegleFiche.action(true, false)).isEqualTo(Action.DECIDER);
    assertThat(RegleFiche.action(false, true)).isEqualTo(Action.ATTENDRE);
    assertThat(RegleFiche.action(false, false)).isEqualTo(Action.AUCUNE);
  }
}
