package gn.gov.mines.emine.keycloak.codeemail;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** US-01.8 : réglages de la décision V1-10 et génération du code. */
class ReglagesEtGenerateurTest {

  @Test
  void valeursParDefautDeLaDecisionV110() {
    ReglagesCode d = ReglagesCode.PAR_DEFAUT;
    assertThat(ReglagesCode.LONGUEUR).isEqualTo(8);
    assertThat(d.validite()).isEqualTo(Duration.ofMinutes(5));
    assertThat(d.essaisMax()).isEqualTo(3);
    assertThat(d.validiteMinutes()).isEqualTo(5);
    assertThat(ReglagesCode.depuis(null)).isEqualTo(d);
    assertThat(ReglagesCode.depuis(Map.of())).isEqualTo(d);
  }

  @Test
  void configurationLueEtValeursInvalidesRemplaceesParLeDefaut() {
    ReglagesCode lu =
        ReglagesCode.depuis(
            Map.of(
                "validiteSecondes",
                "120",
                "essaisMax",
                "2",
                "renvoisMax",
                "0",
                "delaiRenvoiSecondes",
                "0"));
    assertThat(lu.validite()).isEqualTo(Duration.ofMinutes(2));
    assertThat(lu.essaisMax()).isEqualTo(2);
    assertThat(lu.renvoisMax()).isZero();
    assertThat(lu.delaiRenvoi()).isZero();

    ReglagesCode invalide =
        ReglagesCode.depuis(Map.of("validiteSecondes", "-1", "essaisMax", "trois"));
    assertThat(invalide).isEqualTo(ReglagesCode.PAR_DEFAUT);
  }

  @Test
  void huitChiffresTiresAuHasard() {
    GenerateurCode generateur = new GenerateurCode();
    Set<String> codes = new HashSet<>();
    for (int i = 0; i < 500; i++) {
      String code = generateur.generer();
      assertThat(code).matches("[0-9]{8}");
      codes.add(code);
    }
    // 500 tirages sur 10^8 valeurs : des doublons trahiraient une source d'aléa défaillante.
    assertThat(codes).hasSizeGreaterThan(495);
  }

  @Test
  void zerosDeTeteEtBorneHaute() {
    assertThat(new GenerateurCode(sequence(0)).generer()).isEqualTo("00000000");
    assertThat(new GenerateurCode(sequence(7)).generer()).isEqualTo("00000007");
    assertThat(new GenerateurCode(sequence(99_999_999)).generer()).isEqualTo("99999999");
  }

  private static java.util.random.RandomGenerator sequence(int valeur) {
    return new java.util.random.RandomGenerator() {
      @Override
      public long nextLong() {
        throw new UnsupportedOperationException();
      }

      @Override
      public int nextInt(int borne) {
        assertThat(borne).isEqualTo(100_000_000);
        return valeur;
      }
    };
  }
}
