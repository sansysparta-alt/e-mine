package gn.gov.mines.emine.auth.infrastructure;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Téléphone de l'inscription (lot 6-ter) : la saisie « +224 620 00 00 00 », donnée en exemple sur
 * le formulaire, est admise et enregistrée sans espaces ; un numéro non guinéen reste refusé.
 */
class RegleInscriptionTest {

  private static Jwt jeton(String telephone) {
    return Jwt.withTokenValue("jeton")
        .header("alg", "none")
        .issuedAt(Instant.now())
        .claim("email_verified", true)
        .claim("email", "a.kaba@exemple.test")
        .claim("given_name", "Aïssata")
        .claim("family_name", "Kaba")
        .claim("telephone", telephone)
        .claim("realm_access", Map.of("roles", List.of("default-roles-emine", "INVESTISSEUR")))
        .build();
  }

  @Test
  void leTelephoneSaisiAvecDesEspacesEstEnregistreSansEspaces() {
    assertThat(RegleInscription.admettre(jeton("+224 620 00 00 00")))
        .hasValueSatisfying(n -> assertThat(n.telephone()).isEqualTo("+224620000000"));
  }

  @Test
  void lIdentiteModifiableDeLInvestisseurReprendNomPrenomEtTelephoneSansEspaces() {
    assertThat(RegleInscription.identiteModifiable(jeton("+224 620 11 22 33")))
        .contains(new RegleInscription.Identite("Kaba", "Aïssata", "+224620112233"));
  }

  @Test
  void lIdentiteNEstPasRecopieePourUnAgentNiAvecUnTelephoneInvalide() {
    Jwt agent =
        Jwt.withTokenValue("jeton")
            .header("alg", "none")
            .claim("given_name", "Aïcha")
            .claim("family_name", "Camara")
            .claim("telephone", "+224620000902")
            .claim("realm_access", Map.of("roles", List.of("default-roles-emine", "GUICHET")))
            .build();
    assertThat(RegleInscription.identiteModifiable(agent)).isEmpty();
    assertThat(RegleInscription.identiteModifiable(jeton("+33 6 00 00 00 00"))).isEmpty();
  }

  @Test
  void unTelephoneNonGuineenResteRefuse() {
    assertThat(RegleInscription.admettre(jeton("+33 6 00 00 00 00"))).isEmpty();
    assertThat(RegleInscription.admettre(jeton("620 00 00 00"))).isEmpty();
  }
}
