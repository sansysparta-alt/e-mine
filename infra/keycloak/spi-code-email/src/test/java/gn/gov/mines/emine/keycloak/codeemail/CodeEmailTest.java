package gn.gov.mines.emine.keycloak.codeemail;

import static org.assertj.core.api.Assertions.assertThat;

import gn.gov.mines.emine.keycloak.codeemail.CodeEmail.Etat;
import gn.gov.mines.emine.keycloak.codeemail.CodeEmail.Issue;
import gn.gov.mines.emine.keycloak.codeemail.CodeEmail.Renvoi;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import java.util.random.RandomGenerator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** US-01.8 : 8 chiffres, 5 minutes, 3 essais, nouvel envoi, invalidation. */
class CodeEmailTest {

  private final Map<String, String> table = new HashMap<>();
  private final NotesSession notes =
      new NotesSession() {
        @Override
        public String lire(String cle) {
          return table.get(cle);
        }

        @Override
        public void ecrire(String cle, String valeur) {
          table.put(cle, valeur);
        }

        @Override
        public void effacer(String cle) {
          table.remove(cle);
        }
      };
  private final HorlogeReglable horloge = new HorlogeReglable();
  private CodeEmail code;

  @BeforeEach
  void preparer() {
    // Codes successifs connus : 12345678, puis 00000042, puis 87654321…
    int[] suite = {12_345_678, 42, 87_654_321, 11_111_111, 22_222_222};
    RandomGenerator alea =
        new RandomGenerator() {
          private int i;

          @Override
          public long nextLong() {
            throw new UnsupportedOperationException();
          }

          @Override
          public int nextInt(int borne) {
            return suite[i++ % suite.length];
          }
        };
    code = new CodeEmail(ReglagesCode.PAR_DEFAUT, notes, horloge, new GenerateurCode(alea));
  }

  @Test
  void aucunCodeAvantLePremierEnvoi() {
    assertThat(code.etat()).isEqualTo(Etat.AUCUN);
    assertThat(code.verifier("12345678").issue()).isEqualTo(Issue.AUCUN_CODE);
  }

  @Test
  void leCodeJusteOuvreLaSessionPuisEstInvalide() {
    String emis = code.emettre();
    assertThat(emis).isEqualTo("12345678");
    assertThat(code.etat()).isEqualTo(Etat.ACTIF);

    assertThat(code.verifier("12345678").issue()).isEqualTo(Issue.SUCCES);
    // Invalidé après le succès : plus aucune note, le même code ne sert pas deux fois.
    assertThat(table).isEmpty();
    assertThat(code.verifier("12345678").issue()).isEqualTo(Issue.AUCUN_CODE);
  }

  @Test
  void leCodeNEstJamaisConserveEnClair() {
    String emis = code.emettre();
    assertThat(table.values()).noneMatch(v -> v.contains(emis));
    assertThat(table).containsKey(CodeEmail.EMPREINTE);
  }

  @Test
  void espacesEtTiretsIgnoresALaSaisie() {
    code.emettre();
    assertThat(code.verifier(" 1234 5678 ").issue()).isEqualTo(Issue.SUCCES);
  }

  @Test
  void zerosDeTeteConserves() {
    code.emettre();
    assertThat(code.peutRenvoyer().renvoi()).isEqualTo(Renvoi.TROP_TOT);
    horloge.avancer(Duration.ofSeconds(30));
    assertThat(code.emettre()).isEqualTo("00000042");
    assertThat(code.verifier("00000042").issue()).isEqualTo(Issue.SUCCES);
  }

  @Test
  void valableCinqMinutesPuisExpire() {
    code.emettre();
    horloge.avancer(Duration.ofMinutes(5).minusSeconds(1));
    assertThat(code.etat()).isEqualTo(Etat.ACTIF);
    horloge.avancer(Duration.ofSeconds(1));
    assertThat(code.etat()).isEqualTo(Etat.EXPIRE);
    // Même juste, un code expiré est refusé, et il est effacé de la session.
    assertThat(code.verifier("12345678").issue()).isEqualTo(Issue.EXPIRE);
    assertThat(table).doesNotContainKeys(CodeEmail.EMPREINTE, CodeEmail.SEL);
  }

  @Test
  void troisEssaisPuisCodeBloque() {
    code.emettre();
    assertThat(code.verifier("00000000")).isEqualTo(new CodeEmail.Verification(Issue.INCORRECT, 2));
    assertThat(code.verifier("00000001")).isEqualTo(new CodeEmail.Verification(Issue.INCORRECT, 1));
    assertThat(code.verifier("00000002").issue()).isEqualTo(Issue.BLOQUE);
    // Verrouillage : même le bon code est refusé ensuite.
    assertThat(code.verifier("12345678").issue()).isEqualTo(Issue.BLOQUE);
    assertThat(code.etat()).isEqualTo(Etat.BLOQUE);
    assertThat(table).doesNotContainKeys(CodeEmail.EMPREINTE, CodeEmail.SEL);
  }

  @Test
  void uneSaisieMalFormeeNeConsommePasDEssai() {
    code.emettre();
    assertThat(code.verifier("")).isEqualTo(new CodeEmail.Verification(Issue.VIDE, 3));
    assertThat(code.verifier(null).issue()).isEqualTo(Issue.VIDE);
    assertThat(code.verifier("1234567"))
        .isEqualTo(new CodeEmail.Verification(Issue.FORMAT_INVALIDE, 3));
    assertThat(code.verifier("12345678a").issue()).isEqualTo(Issue.FORMAT_INVALIDE);
    assertThat(code.verifier("12345678").issue()).isEqualTo(Issue.SUCCES);
  }

  @Test
  void nouvelEnvoiApresTrenteSecondesQuiRemplaceLAncienCode() {
    code.emettre();
    code.verifier("00000000");
    horloge.avancer(Duration.ofSeconds(10));
    CodeEmail.DemandeRenvoi tropTot = code.peutRenvoyer();
    assertThat(tropTot.renvoi()).isEqualTo(Renvoi.TROP_TOT);
    assertThat(tropTot.secondesAAttendre()).isEqualTo(20);

    horloge.avancer(Duration.ofSeconds(20));
    assertThat(code.peutRenvoyer().renvoi()).isEqualTo(Renvoi.AUTORISE);
    String nouveau = code.emettre();
    // L'ancien code ne vaut plus rien ; le nouveau a de nouveau trois essais.
    assertThat(code.verifier("12345678")).isEqualTo(new CodeEmail.Verification(Issue.INCORRECT, 2));
    assertThat(code.verifier(nouveau).issue()).isEqualTo(Issue.SUCCES);
  }

  @Test
  void nouvelEnvoiPossibleApresUnCodeBloqueOuExpire() {
    code.emettre();
    for (int i = 0; i < 3; i++) {
      code.verifier("00000000");
    }
    assertThat(code.etat()).isEqualTo(Etat.BLOQUE);
    horloge.avancer(Duration.ofMinutes(6));
    assertThat(code.peutRenvoyer().renvoi()).isEqualTo(Renvoi.AUTORISE);
    String nouveau = code.emettre();
    assertThat(code.etat()).isEqualTo(Etat.ACTIF);
    assertThat(code.verifier(nouveau).issue()).isEqualTo(Issue.SUCCES);
  }

  @Test
  void troisNouveauxCodesAuPlusParConnexion() {
    code.emettre();
    for (int i = 0; i < 3; i++) {
      horloge.avancer(Duration.ofSeconds(30));
      assertThat(code.peutRenvoyer().renvoi()).isEqualTo(Renvoi.AUTORISE);
      code.emettre();
    }
    horloge.avancer(Duration.ofMinutes(1));
    assertThat(code.peutRenvoyer().renvoi()).isEqualTo(Renvoi.EPUISE);
  }

  @Test
  void notesAltereesRefuseesParDefaut() {
    code.emettre();
    table.remove(CodeEmail.SEL);
    assertThat(code.verifier("12345678").issue()).isEqualTo(Issue.BLOQUE);
    table.clear();
    table.put(CodeEmail.ENVOIS, "pas-un-nombre");
    assertThat(code.etat()).isEqualTo(Etat.AUCUN);
  }

  @Test
  void comparaisonDesEmpreintes() {
    String e = CodeEmail.empreinte("sel", "12345678");
    assertThat(CodeEmail.egales(e, CodeEmail.empreinte("sel", "12345678"))).isTrue();
    assertThat(CodeEmail.egales(e, CodeEmail.empreinte("autre", "12345678"))).isFalse();
    assertThat(CodeEmail.egales(e, CodeEmail.empreinte("sel", "12345679"))).isFalse();
    assertThat(CodeEmail.egales(null, e)).isFalse();
    assertThat(CodeEmail.egales(e, null)).isFalse();
  }

  /** Horloge avancée à la main. */
  static final class HorlogeReglable extends Clock {
    private Instant maintenant = Instant.parse("2026-12-05T10:00:00Z");

    void avancer(Duration duree) {
      maintenant = maintenant.plus(duree);
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }

    @Override
    public Instant instant() {
      return maintenant;
    }
  }
}
