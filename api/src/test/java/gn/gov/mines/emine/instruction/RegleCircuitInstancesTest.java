package gn.gov.mines.emine.instruction;

import static org.assertj.core.api.Assertions.assertThat;

import gn.gov.mines.emine.instruction.domaine.RegleCircuitInstances;
import gn.gov.mines.emine.instruction.domaine.RegleCircuitInstances.EtatParapheur;
import java.util.List;
import org.junit.jupiter.api.Test;

/** US-02.13 : avis des instances consultées et parapheur du Secrétaire général. */
class RegleCircuitInstancesTest {

  private static final List<String> PR = List.of("COMITE_TECHNIQUE", "SERVICE_JURIDIQUE");

  @Test
  void lesInstancesManquantesGardentLOrdreDeLaFiche() {
    assertThat(RegleCircuitInstances.manquantes(PR, List.of("SERVICE_JURIDIQUE")))
        .containsExactly("COMITE_TECHNIQUE");
    assertThat(RegleCircuitInstances.manquantes(PR, PR)).isEmpty();
  }

  @Test
  void leServiceInstructeurEnregistreAvantLaTransmissionSeulement() {
    List<String> manquantes = List.of("COMITE_TECHNIQUE");
    assertThat(RegleCircuitInstances.peutEnregistrer("en_instruction", true, manquantes, null))
        .isTrue();
    assertThat(RegleCircuitInstances.peutEnregistrer("avis_rendu", true, manquantes, "renvoyee"))
        .isTrue();
    assertThat(RegleCircuitInstances.peutEnregistrer("avis_rendu", false, manquantes, null))
        .as("un autre service")
        .isFalse();
    assertThat(RegleCircuitInstances.peutEnregistrer("avis_rendu", true, List.of(), null))
        .as("tout est enregistré")
        .isFalse();
    assertThat(RegleCircuitInstances.peutEnregistrer("deposee", true, manquantes, null)).isFalse();
    assertThat(RegleCircuitInstances.peutEnregistrer("decision", true, manquantes, null)).isFalse();
    assertThat(RegleCircuitInstances.peutEnregistrer("avis_rendu", true, manquantes, "transmise"))
        .isFalse();
  }

  @Test
  void leParapheurSuitLesAvisPuisLesActionsDuSecretaireGeneral() {
    assertThat(RegleCircuitInstances.parapheur(false, true, true, null))
        .isEqualTo(EtatParapheur.SANS_OBJET);
    assertThat(RegleCircuitInstances.parapheur(true, false, true, null))
        .as("avis techniques en cours")
        .isEqualTo(EtatParapheur.EN_ATTENTE_AVIS);
    assertThat(RegleCircuitInstances.parapheur(true, true, false, null))
        .isEqualTo(EtatParapheur.EN_ATTENTE_AVIS);
    assertThat(RegleCircuitInstances.parapheur(true, true, true, null))
        .isEqualTo(EtatParapheur.AU_PARAPHEUR);
    assertThat(RegleCircuitInstances.parapheur(true, true, true, "renvoyee"))
        .isEqualTo(EtatParapheur.RENVOYE);
    assertThat(RegleCircuitInstances.parapheur(true, true, true, "presentee"))
        .isEqualTo(EtatParapheur.AU_PARAPHEUR);
    assertThat(RegleCircuitInstances.parapheur(true, true, true, "transmise"))
        .isEqualTo(EtatParapheur.TRANSMIS);
  }

  @Test
  void leSignataireDecideAvecTousLesAvisEtApresLaTransmission() {
    assertThat(RegleCircuitInstances.pretPourLaDecision(true, EtatParapheur.SANS_OBJET)).isTrue();
    assertThat(RegleCircuitInstances.pretPourLaDecision(true, EtatParapheur.TRANSMIS)).isTrue();
    assertThat(RegleCircuitInstances.pretPourLaDecision(true, EtatParapheur.AU_PARAPHEUR))
        .isFalse();
    assertThat(RegleCircuitInstances.pretPourLaDecision(true, EtatParapheur.RENVOYE)).isFalse();
    assertThat(RegleCircuitInstances.pretPourLaDecision(false, EtatParapheur.SANS_OBJET)).isFalse();
  }
}
