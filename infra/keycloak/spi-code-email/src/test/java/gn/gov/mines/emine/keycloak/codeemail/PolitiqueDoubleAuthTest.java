package gn.gov.mines.emine.keycloak.codeemail;

import static org.assertj.core.api.Assertions.assertThat;

import gn.gov.mines.emine.keycloak.codeemail.PolitiqueDoubleAuth.Profil;
import java.util.List;
import org.junit.jupiter.api.Test;

/** US-01.8 : profils internes seulement, interrupteur par profil, repli global. */
class PolitiqueDoubleAuthTest {

  private static final Profil GUICHET = new Profil("GUICHET", "true", "true");
  private static final Profil DNM = new Profil("DNM", "true", "false");
  private static final Profil INVESTISSEUR = new Profil("INVESTISSEUR", "false", null);
  private static final Profil PAR_DEFAUT = new Profil("default-roles-emine", null, null);

  private final PolitiqueDoubleAuth active = new PolitiqueDoubleAuth(true);

  @Test
  void profilInterneAvecInterrupteurConcerne() {
    assertThat(active.concerne(List.of(GUICHET))).isTrue();
    assertThat(active.concerne(List.of(DNM, GUICHET))).isTrue();
    assertThat(active.concerne(List.of(new Profil("MINISTRE", " TRUE ", "True")))).isTrue();
  }

  @Test
  void profilInterneSansInterrupteurNonConcerne() {
    assertThat(active.concerne(List.of(DNM))).isFalse();
    assertThat(active.concerne(List.of(new Profil("WEBMASTER", "true", null)))).isFalse();
  }

  @Test
  void jamaisUnUsagerDuSite() {
    assertThat(active.concerne(List.of(INVESTISSEUR))).isFalse();
    assertThat(active.concerne(List.of(PAR_DEFAUT))).isFalse();
    // Interrupteur posé par erreur sur un profil d'usager : sans effet.
    assertThat(active.concerne(List.of(new Profil("PME", "false", "true")))).isFalse();
    // Un compte qui cumule un profil d'usager et un profil interne n'est pas concerné non plus :
    // le cas n'existe pas dans e-mine (un compte = un profil) ; on ne bloque jamais un usager.
    assertThat(active.concerne(List.of(GUICHET, INVESTISSEUR))).isFalse();
  }

  @Test
  void profilSansAttributNonConcerne() {
    assertThat(active.concerne(List.of(new Profil("NOUVEAU", null, "true")))).isFalse();
    assertThat(active.concerne(List.of())).isFalse();
    assertThat(active.concerne(null)).isFalse();
  }

  @Test
  void repliGlobalCoupeLaDoubleAuthentificationPourTous() {
    PolitiqueDoubleAuth coupee = new PolitiqueDoubleAuth(false);
    assertThat(coupee.concerne(List.of(GUICHET))).isFalse();
    assertThat(coupee.activeGlobale()).isFalse();
  }

  @Test
  void seuleLaValeurFalseCoupeLeRepli() {
    assertThat(PolitiqueDoubleAuth.activeGlobale(null)).isTrue();
    assertThat(PolitiqueDoubleAuth.activeGlobale("true")).isTrue();
    assertThat(PolitiqueDoubleAuth.activeGlobale("")).isTrue();
    // Une faute de frappe ne coupe rien (sécurité par défaut).
    assertThat(PolitiqueDoubleAuth.activeGlobale("0")).isTrue();
    assertThat(PolitiqueDoubleAuth.activeGlobale("non")).isTrue();
    assertThat(PolitiqueDoubleAuth.activeGlobale("false")).isFalse();
    assertThat(PolitiqueDoubleAuth.activeGlobale(" FALSE ")).isFalse();
  }

  @Test
  void adresseMasquee() {
    assertThat(PolitiqueDoubleAuth.masquer("a.camara@e-mine.test")).isEqualTo("a.•••@e-mine.test");
    assertThat(PolitiqueDoubleAuth.masquer("ab@e-mine.test")).isEqualTo("a•••@e-mine.test");
    assertThat(PolitiqueDoubleAuth.masquer("x@e-mine.test")).isEqualTo("x•••@e-mine.test");
    assertThat(PolitiqueDoubleAuth.masquer("sans-arobase")).isEqualTo("•••");
    assertThat(PolitiqueDoubleAuth.masquer(null)).isEqualTo("•••");
  }
}
