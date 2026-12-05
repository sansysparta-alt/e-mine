package gn.gov.mines.emine.instruction;

import static org.assertj.core.api.Assertions.assertThat;

import gn.gov.mines.emine.instruction.domaine.ActePresidentiel;
import gn.gov.mines.emine.instruction.domaine.RegleTitrePresidentiel;
import gn.gov.mines.emine.instruction.domaine.RegleTitrePresidentiel.Actions;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** US-02.12 : ordre des actes d'un titre attribué par décret présidentiel. */
class RegleTitrePresidentielTest {

  private static final LocalDate LE = LocalDate.of(2026, 12, 1);

  private static Optional<ActePresidentiel> acte(String nature, Boolean adopte) {
    return Optional.of(
        new ActePresidentiel(
            nature, adopte, null, LE, null, 1, "copie.pdf", "Agent", Instant.EPOCH));
  }

  @Test
  void conseilPuisDecretPuisAbrogation() {
    Optional<ActePresidentiel> vide = Optional.empty();
    assertThat(RegleTitrePresidentiel.actions(true, true, false, vide, vide, vide, false))
        .isEqualTo(new Actions(true, false, false, false));
    var adopte = acte(ActePresidentiel.CONSEIL_MINISTRES, true);
    assertThat(RegleTitrePresidentiel.actions(true, true, false, adopte, vide, vide, false))
        .isEqualTo(new Actions(false, true, false, false));
    var decret = acte(ActePresidentiel.DECRET, null);
    assertThat(RegleTitrePresidentiel.actions(true, false, false, adopte, decret, vide, true))
        .isEqualTo(new Actions(false, false, false, true));
    var abroge = acte(ActePresidentiel.ABROGATION, null);
    assertThat(RegleTitrePresidentiel.actions(true, false, false, adopte, decret, abroge, false))
        .isEqualTo(Actions.AUCUNE);
  }

  @Test
  void projetNonAdopteOuAvisConformeDefavorableNOuvrentQueLeRejet() {
    Optional<ActePresidentiel> vide = Optional.empty();
    var nonAdopte = acte(ActePresidentiel.CONSEIL_MINISTRES, false);
    assertThat(RegleTitrePresidentiel.actions(true, true, false, nonAdopte, vide, vide, false))
        .isEqualTo(new Actions(false, false, true, false));
    assertThat(RegleTitrePresidentiel.actions(true, true, true, vide, vide, vide, false))
        .isEqualTo(new Actions(false, false, true, false));
  }

  @Test
  void rienAvantLaTransmissionNiPourUnAutreProfil() {
    Optional<ActePresidentiel> vide = Optional.empty();
    assertThat(RegleTitrePresidentiel.actions(true, false, false, vide, vide, vide, false))
        .isEqualTo(Actions.AUCUNE);
    assertThat(RegleTitrePresidentiel.actions(false, true, false, vide, vide, vide, false))
        .isEqualTo(Actions.AUCUNE);
  }

  @Test
  void laDecisionFavorableCiteLeDecret() {
    assertThat(
            RegleTitrePresidentiel.observationDecret(
                "D/2026/001/PRG/SGG", LE, "Président de la République"))
        .isEqualTo("Décret n° D/2026/001/PRG/SGG du 01/12/2026 (Président de la République).");
  }
}
