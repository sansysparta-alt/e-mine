package gn.gov.mines.emine.keycloak.codeemail;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Proxy;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.keycloak.locale.LocaleSelectorProvider;
import org.keycloak.sessions.AuthenticationSessionModel;

/**
 * US-01.8 (relecture) : la page et l'e-mail du code suivent la langue demandée par l'application.
 */
class LangueTest {

  private final Map<String, String> notes = new HashMap<>();
  private final Map<String, String> notesClient = new HashMap<>();

  private final AuthenticationSessionModel session =
      (AuthenticationSessionModel)
          Proxy.newProxyInstance(
              getClass().getClassLoader(),
              new Class<?>[] {AuthenticationSessionModel.class},
              (proxy, methode, args) ->
                  switch (methode.getName()) {
                    case "getAuthNote" -> notes.get((String) args[0]);
                    case "setAuthNote" -> notes.put((String) args[0], (String) args[1]);
                    case "getClientNote" -> notesClient.get((String) args[0]);
                    default -> throw new UnsupportedOperationException(methode.getName());
                  });

  @Test
  void laLangueDeLApplicationPasseAvantCelleDuCompte() {
    notesClient.put(LocaleSelectorProvider.CLIENT_REQUEST_LOCALE, "en fr");
    CodeEmailAuthenticator.langueDeLApplication(session);
    assertThat(notes).containsEntry(LocaleSelectorProvider.USER_REQUEST_LOCALE, "en");
  }

  @Test
  void unChoixFaitSurLaPageDeConnexionEstGarde() {
    notes.put(LocaleSelectorProvider.USER_REQUEST_LOCALE, "fr");
    notesClient.put(LocaleSelectorProvider.CLIENT_REQUEST_LOCALE, "en");
    CodeEmailAuthenticator.langueDeLApplication(session);
    assertThat(notes).containsEntry(LocaleSelectorProvider.USER_REQUEST_LOCALE, "fr");
  }

  @Test
  void sansLangueDemandeeRienNeChange() {
    CodeEmailAuthenticator.langueDeLApplication(session);
    CodeEmailAuthenticator.langueDeLApplication(null);
    assertThat(notes).isEmpty();
  }
}
