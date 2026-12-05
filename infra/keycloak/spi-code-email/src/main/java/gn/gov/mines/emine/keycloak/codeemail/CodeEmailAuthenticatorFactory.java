package gn.gov.mines.emine.keycloak.codeemail;

import java.time.Clock;
import java.util.List;
import org.jboss.logging.Logger;
import org.keycloak.Config;
import org.keycloak.authentication.Authenticator;
import org.keycloak.authentication.AuthenticatorFactory;
import org.keycloak.models.AuthenticationExecutionModel;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.KeycloakSessionFactory;
import org.keycloak.provider.ProviderConfigProperty;

/**
 * Fabrique de l'étape {@value #ID} (US-01.8). Le repli global est lu une fois, au démarrage de
 * Keycloak, dans la variable {@value PolitiqueDoubleAuth#VARIABLE_REPLI} du conteneur.
 */
public final class CodeEmailAuthenticatorFactory implements AuthenticatorFactory {

  public static final String ID = "emine-code-email";

  private static final Logger LOG = Logger.getLogger(CodeEmailAuthenticatorFactory.class);

  private static final AuthenticationExecutionModel.Requirement[] EXIGENCES = {
    AuthenticationExecutionModel.Requirement.REQUIRED,
    AuthenticationExecutionModel.Requirement.DISABLED
  };

  private PolitiqueDoubleAuth politique = new PolitiqueDoubleAuth(true);
  private final GenerateurCode generateur = new GenerateurCode();

  @Override
  public String getId() {
    return ID;
  }

  @Override
  public Authenticator create(KeycloakSession session) {
    return new CodeEmailAuthenticator(politique, Clock.systemUTC(), generateur);
  }

  @Override
  public void init(Config.Scope config) {
    politique =
        new PolitiqueDoubleAuth(
            PolitiqueDoubleAuth.activeGlobale(System.getenv(PolitiqueDoubleAuth.VARIABLE_REPLI)));
    if (!politique.activeGlobale()) {
      LOG.warnf(
          "Double authentification par e-mail COUPÉE pour tous les comptes (%s=false)",
          PolitiqueDoubleAuth.VARIABLE_REPLI);
    }
  }

  @Override
  public void postInit(KeycloakSessionFactory factory) {
    // Rien.
  }

  @Override
  public void close() {
    // Rien.
  }

  @Override
  public String getDisplayType() {
    return "e-mine · code par e-mail";
  }

  @Override
  public String getReferenceCategory() {
    return ID;
  }

  @Override
  public boolean isConfigurable() {
    return true;
  }

  @Override
  public AuthenticationExecutionModel.Requirement[] getRequirementChoices() {
    return EXIGENCES.clone();
  }

  @Override
  public boolean isUserSetupAllowed() {
    return false;
  }

  @Override
  public String getHelpText() {
    return "Code de 8 chiffres envoyé par e-mail aux profils internes dont l'attribut "
        + PolitiqueDoubleAuth.ATTRIBUT_DOUBLE_AUTH
        + " vaut true (US-01.8).";
  }

  @Override
  public List<ProviderConfigProperty> getConfigProperties() {
    ReglagesCode d = ReglagesCode.PAR_DEFAUT;
    return List.of(
        propriete(
            ReglagesCode.CLE_VALIDITE,
            "Validité du code (secondes)",
            "Décision V1-10 : 300 secondes.",
            d.validite().toSeconds()),
        propriete(
            ReglagesCode.CLE_ESSAIS,
            "Essais par code",
            "Décision V1-10 : 3 essais.",
            d.essaisMax()),
        propriete(
            ReglagesCode.CLE_RENVOIS,
            "Nouveaux codes possibles",
            "Valeur provisoire.",
            d.renvoisMax()),
        propriete(
            ReglagesCode.CLE_DELAI_RENVOI,
            "Délai entre deux envois (secondes)",
            "Valeur provisoire.",
            d.delaiRenvoi().toSeconds()));
  }

  private static ProviderConfigProperty propriete(
      String nom, String libelle, String aide, long defaut) {
    return new ProviderConfigProperty(
        nom, libelle, aide, ProviderConfigProperty.STRING_TYPE, String.valueOf(defaut));
  }
}
