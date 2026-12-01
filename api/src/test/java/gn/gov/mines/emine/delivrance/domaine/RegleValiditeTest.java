package gn.gov.mines.emine.delivrance.domaine;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** Validité d'un document délivré (US-02.14, décisions V1-12 et L7-Q6). */
class RegleValiditeTest {

  @Test
  void leDocumentEstValableJusquALaVeilleDuMemeQuantiemeApresLaDuree() {
    Instant delivre = Instant.parse("2026-12-01T10:00:00Z");
    assertThat(RegleValidite.finDeValidite(delivre, 6)).isEqualTo(LocalDate.of(2027, 5, 31));
    assertThat(RegleValidite.finDeValidite(delivre, 180)).isEqualTo(LocalDate.of(2041, 11, 30));
  }

  @Test
  void laDateDeDelivranceSEntendALHeureDeConakry() {
    // 23 h 30 à Conakry (UTC+0) le 30/11 : délivré le 30/11, même si Paris est déjà au 01/12.
    Instant delivre = Instant.parse("2026-11-30T23:30:00Z");
    assertThat(RegleValidite.finDeValidite(delivre, 6)).isEqualTo(LocalDate.of(2027, 5, 29));
  }

  @Test
  void uneDureeAConfirmerNeDonneAucuneDateDeFin() {
    assertThat(RegleValidite.finDeValidite(Instant.now(), null)).isNull();
    assertThat(RegleValidite.expire(null, Instant.now())).isFalse();
  }

  @Test
  void leDernierJourDeValiditeCompteEncore() {
    LocalDate fin = LocalDate.of(2027, 5, 31);
    assertThat(RegleValidite.expire(fin, Instant.parse("2027-05-31T23:00:00Z"))).isFalse();
    assertThat(RegleValidite.expire(fin, Instant.parse("2027-06-01T00:00:00Z"))).isTrue();
  }
}
