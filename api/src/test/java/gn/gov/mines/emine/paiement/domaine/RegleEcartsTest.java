package gn.gov.mines.emine.paiement.domaine;

import static org.assertj.core.api.Assertions.assertThat;

import gn.gov.mines.emine.paiement.domaine.RegleEcarts.Decision;
import org.junit.jupiter.api.Test;

/**
 * Complément probable (V68, décision du porteur du 09/12/2026) : rattacher au paiement initial
 * seulement si le versement couvre le reste, sans paiement du reste déjà reçu ou en cours en ligne
 * ; sinon les décisions d'un versement sans contrepartie.
 */
class RegleEcartsTest {

  @Test
  void unComplementProbableQuiCouvreLeResteSeRattache() {
    assertThat(RegleEcarts.rattachable(1_000_000, "complement_attendu", 1_000_000L, false))
        .isTrue();
    assertThat(RegleEcarts.rattachable(1_500_000, "complement_attendu", 1_000_000L, false))
        .isTrue();
    assertThat(RegleEcarts.pourLigne("complement", false, false, true))
        .containsExactly(Decision.RATTACHER, Decision.REMBOURSER, Decision.CLASSER);
  }

  @Test
  void sansRegleDeComplementPartielOuAvecUnResteDejaRecuRienNeSeRattache() {
    // Inférieur au reste : aucune règle de second complément partiel.
    assertThat(RegleEcarts.rattachable(999_999, "complement_attendu", 1_000_000L, false)).isFalse();
    // Paiement du reste déjà reçu (à vérifier) ou en cours chez TrésorPay : double encaissement.
    assertThat(RegleEcarts.rattachable(1_000_000, "complement_attendu", 1_000_000L, true))
        .isFalse();
    // Le paiement n'attend plus de complément (payé ou rejeté entre-temps).
    assertThat(RegleEcarts.rattachable(1_000_000, "paye", null, false)).isFalse();
    assertThat(RegleEcarts.rattachable(1_000_000, "rejete", 1_000_000L, false)).isFalse();
    assertThat(RegleEcarts.pourLigne("complement", false, false, false))
        .containsExactly(Decision.REMBOURSER, Decision.CLASSER);
    assertThat(RegleEcarts.pourLigne("complement", false, false))
        .containsExactly(Decision.REMBOURSER, Decision.CLASSER);
  }

  @Test
  void leRattachementNeChangeRienAuxAutresNatures() {
    assertThat(RegleEcarts.pourLigne("tardif", false, false, true))
        .containsExactly(Decision.ASSOCIER, Decision.REMBOURSER, Decision.CLASSER);
    assertThat(RegleEcarts.pourLigne("inferieur", true, false, true))
        .containsExactly(Decision.COMPLETER, Decision.REJETER);
    assertThat(Decision.RATTACHER.code()).isEqualTo("rattache");
    assertThat(Decision.RATTACHER.motifObligatoire()).isFalse();
    assertThat(Decision.depuis("rattacher")).contains(Decision.RATTACHER);
  }
}
