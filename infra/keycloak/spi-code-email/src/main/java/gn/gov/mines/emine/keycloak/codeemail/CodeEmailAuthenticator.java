package gn.gov.mines.emine.keycloak.codeemail;

import gn.gov.mines.emine.keycloak.codeemail.CodeEmail.DemandeRenvoi;
import gn.gov.mines.emine.keycloak.codeemail.CodeEmail.Etat;
import gn.gov.mines.emine.keycloak.codeemail.CodeEmail.Renvoi;
import gn.gov.mines.emine.keycloak.codeemail.CodeEmail.Verification;
import jakarta.ws.rs.core.MultivaluedMap;
import java.time.Clock;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.jboss.logging.Logger;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.AuthenticationFlowError;
import org.keycloak.authentication.Authenticator;
import org.keycloak.authentication.authenticators.util.AuthenticatorUtils;
import org.keycloak.email.EmailException;
import org.keycloak.email.EmailTemplateProvider;
import org.keycloak.events.Errors;
import org.keycloak.forms.login.LoginFormsProvider;
import org.keycloak.locale.LocaleSelectorProvider;
import org.keycloak.models.AuthenticatorConfigModel;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.models.utils.FormMessage;
import org.keycloak.sessions.AuthenticationSessionModel;

/**
 * Étape « code par e-mail » du flux de connexion (US-01.8, décision V1-10). Après le mot de passe,
 * un compte concerné ({@link PolitiqueDoubleAuth}) reçoit un code de 8 chiffres par e-mail et le
 * saisit ; les autres comptes passent sans rien voir. Le code est demandé à chaque connexion (aucun
 * « se souvenir de cet appareil »).
 *
 * <p>Traces : chaque code incorrect, expiré ou bloqué produit un événement Keycloak {@code
 * LOGIN_ERROR} (détail {@value #DETAIL}) et compte comme un échec de connexion pour la protection
 * contre la force brute du realm (5 échecs : compte bloqué 15 minutes). Le code n'apparaît jamais
 * dans les journaux ni dans les événements.
 */
public final class CodeEmailAuthenticator implements Authenticator {

  private static final Logger LOG = Logger.getLogger(CodeEmailAuthenticator.class);

  static final String FORMULAIRE = "emine-code-email.ftl";
  static final String GABARIT_EMAIL = "emine-code-email.ftl";
  static final String SUJET_EMAIL = "emineCodeEmailSujet";
  static final String CHAMP = "code";
  static final String RENVOYER = "renvoyer";
  static final String DETAIL = "emine_code_email";

  /** Textes de la page du code émis par cette classe : présents en FR et EN (vérifié par test). */
  static final List<String> MESSAGES =
      List.of(
          "emineCodeManquant",
          "emineCodeFormat",
          "emineCodeIncorrectUn",
          "emineCodeIncorrect",
          "emineCodeBloque",
          "emineCodeBloqueFin",
          "emineCodeExpire",
          "emineCodeExpireFin",
          "emineCodeEnvoisEpuises",
          "emineCodeAttendreUne",
          "emineCodeAttendre",
          "emineCodeRenvoye",
          "emineCodeEnvoiImpossible",
          "emineCodeSansAdresse",
          "emineCodeCompteBloque");

  private final PolitiqueDoubleAuth politique;
  private final Clock horloge;
  private final GenerateurCode generateur;

  CodeEmailAuthenticator(PolitiqueDoubleAuth politique, Clock horloge, GenerateurCode generateur) {
    this.politique = politique;
    this.horloge = horloge;
    this.generateur = generateur;
  }

  @Override
  public void authenticate(AuthenticationFlowContext ctx) {
    if (!concerne(ctx.getUser())) {
      ctx.success();
      return;
    }
    langueDeLApplication(ctx.getAuthenticationSession());
    if (bloqueParForceBrute(ctx)) {
      return;
    }
    UserModel user = ctx.getUser();
    if (user.getEmail() == null || user.getEmail().isBlank()) {
      ctx.getEvent().user(user).detail(DETAIL, "sans_adresse").error(Errors.INVALID_EMAIL);
      ctx.forceChallenge(sansSaisie(ctx).setError("emineCodeSansAdresse").createForm(FORMULAIRE));
      return;
    }
    CodeEmail code = codeEmail(ctx);
    // Page rechargée : on réaffiche le code en cours, sans en envoyer un autre (ni remettre les
    // essais à zéro). Un nouveau code ne s'obtient que par « Recevoir un nouveau code ».
    if (code.etat() == Etat.AUCUN && !envoyer(ctx, code)) {
      return;
    }
    ctx.challenge(formulaire(ctx, code).createForm(FORMULAIRE));
  }

  @Override
  public void action(AuthenticationFlowContext ctx) {
    if (!concerne(ctx.getUser())) {
      ctx.success();
      return;
    }
    langueDeLApplication(ctx.getAuthenticationSession());
    if (bloqueParForceBrute(ctx)) {
      return;
    }
    MultivaluedMap<String, String> saisie = ctx.getHttpRequest().getDecodedFormParameters();
    CodeEmail code = codeEmail(ctx);
    if (saisie.containsKey(RENVOYER)) {
      renvoyer(ctx, code);
      return;
    }
    Verification verification = code.verifier(saisie.getFirst(CHAMP));
    switch (verification.issue()) {
      case SUCCES -> {
        ctx.getEvent().detail(DETAIL, "valide");
        ctx.success();
      }
      case VIDE -> ctx.challenge(erreurChamp(ctx, code, "emineCodeManquant"));
      case FORMAT_INVALIDE -> ctx.challenge(erreurChamp(ctx, code, "emineCodeFormat"));
      case INCORRECT -> {
        int restants = verification.essaisRestants();
        echec(
            ctx,
            "incorrect",
            formulaire(ctx, code)
                .addError(
                    new FormMessage(
                        CHAMP,
                        restants == 1 ? "emineCodeIncorrectUn" : "emineCodeIncorrect",
                        String.valueOf(restants)))
                .createForm(FORMULAIRE));
      }
      case BLOQUE ->
          echec(
              ctx,
              "bloque",
              formulaire(ctx, code)
                  .setError(renvoiEpuise(code) ? "emineCodeBloqueFin" : "emineCodeBloque")
                  .createForm(FORMULAIRE));
      case EXPIRE, AUCUN_CODE -> {
        ctx.getEvent().user(ctx.getUser()).detail(DETAIL, "expire").error(Errors.EXPIRED_CODE);
        ctx.challenge(
            formulaire(ctx, code)
                .setError(renvoiEpuise(code) ? "emineCodeExpireFin" : "emineCodeExpire")
                .createForm(FORMULAIRE));
      }
    }
  }

  /**
   * Page et e-mail du code dans la langue demandée par l'application ({@code ui_locales}, docs/02
   * §6 : l'application est seule maîtresse de la langue). Sans cela, Keycloak préférerait la langue
   * mémorisée sur le compte, qui peut être celle d'une ancienne connexion.
   */
  static void langueDeLApplication(AuthenticationSessionModel session) {
    if (session == null
        || session.getAuthNote(LocaleSelectorProvider.USER_REQUEST_LOCALE) != null) {
      return;
    }
    String demandee = session.getClientNote(LocaleSelectorProvider.CLIENT_REQUEST_LOCALE);
    if (demandee != null && !demandee.isBlank()) {
      session.setAuthNote(
          LocaleSelectorProvider.USER_REQUEST_LOCALE, demandee.trim().split(" ")[0]);
    }
  }

  private void renvoyer(AuthenticationFlowContext ctx, CodeEmail code) {
    DemandeRenvoi demande = code.peutRenvoyer();
    switch (demande.renvoi()) {
      case EPUISE ->
          ctx.challenge(
              formulaire(ctx, code).setError("emineCodeEnvoisEpuises").createForm(FORMULAIRE));
      case TROP_TOT -> {
        long secondes = demande.secondesAAttendre();
        ctx.challenge(
            formulaire(ctx, code)
                .setError(
                    secondes == 1 ? "emineCodeAttendreUne" : "emineCodeAttendre",
                    String.valueOf(secondes))
                .createForm(FORMULAIRE));
      }
      case AUTORISE -> {
        if (envoyer(ctx, code)) {
          ctx.challenge(
              formulaire(ctx, code)
                  .setInfo(
                      "emineCodeRenvoye", PolitiqueDoubleAuth.masquer(ctx.getUser().getEmail()))
                  .createForm(FORMULAIRE));
        }
      }
    }
  }

  /**
   * Émet un code et l'envoie. En cas d'échec de l'envoi, la page le dit et propose un nouvel envoi
   * (après le délai) ; la connexion ne passe jamais sans code.
   */
  private boolean envoyer(AuthenticationFlowContext ctx, CodeEmail code) {
    UserModel user = ctx.getUser();
    String clair = code.emettre();
    Map<String, Object> attributs = new HashMap<>();
    attributs.put("code", clair.substring(0, 4) + " " + clair.substring(4));
    attributs.put("validiteMinutes", String.valueOf(reglages(ctx).validiteMinutes()));
    try {
      ctx.getSession()
          .getProvider(EmailTemplateProvider.class)
          .setRealm(ctx.getRealm())
          .setUser(user)
          .setAuthenticationSession(ctx.getAuthenticationSession())
          .send(SUJET_EMAIL, GABARIT_EMAIL, attributs);
      LOG.debugf("Code de connexion envoyé par e-mail (compte %s)", user.getId());
      return true;
    } catch (EmailException e) {
      LOG.warnf("Code de connexion non envoyé (compte %s) : %s", user.getId(), e.getMessage());
      ctx.getEvent().user(user).detail(DETAIL, "envoi_impossible").error(Errors.EMAIL_SEND_FAILED);
      ctx.forceChallenge(
          formulaire(ctx, code).setError("emineCodeEnvoiImpossible").createForm(FORMULAIRE));
      return false;
    }
  }

  private void echec(
      AuthenticationFlowContext ctx, String raison, jakarta.ws.rs.core.Response page) {
    ctx.getEvent()
        .user(ctx.getUser())
        .detail(DETAIL, raison)
        .error(Errors.INVALID_USER_CREDENTIALS);
    ctx.failureChallenge(AuthenticationFlowError.INVALID_CREDENTIALS, page);
  }

  private boolean bloqueParForceBrute(AuthenticationFlowContext ctx) {
    String erreur = AuthenticatorUtils.getDisabledByBruteForceEventError(ctx, ctx.getUser());
    if (erreur == null) {
      return false;
    }
    ctx.getEvent().user(ctx.getUser()).detail(DETAIL, "compte_bloque").error(erreur);
    ctx.forceChallenge(sansSaisie(ctx).setError("emineCodeCompteBloque").createForm(FORMULAIRE));
    return true;
  }

  private jakarta.ws.rs.core.Response erreurChamp(
      AuthenticationFlowContext ctx, CodeEmail code, String message) {
    return formulaire(ctx, code).addError(new FormMessage(CHAMP, message)).createForm(FORMULAIRE);
  }

  private LoginFormsProvider formulaire(AuthenticationFlowContext ctx, CodeEmail code) {
    return ctx.form()
        .setAttribute("emailMasque", PolitiqueDoubleAuth.masquer(ctx.getUser().getEmail()))
        .setAttribute("validiteMinutes", String.valueOf(reglages(ctx).validiteMinutes()))
        .setAttribute("saisiePossible", code.etat() == Etat.ACTIF)
        .setAttribute("renvoiPossible", !renvoiEpuise(code));
  }

  /** Page sans champ ni renvoi : seul « Retour à la connexion » reste. */
  private static LoginFormsProvider sansSaisie(AuthenticationFlowContext ctx) {
    return ctx.form()
        .setAttribute("emailMasque", PolitiqueDoubleAuth.masquer(ctx.getUser().getEmail()))
        .setAttribute("saisiePossible", false)
        .setAttribute("renvoiPossible", false);
  }

  private static boolean renvoiEpuise(CodeEmail code) {
    return code.peutRenvoyer().renvoi() == Renvoi.EPUISE;
  }

  private boolean concerne(UserModel user) {
    if (user == null) {
      return false;
    }
    List<PolitiqueDoubleAuth.Profil> profils =
        user.getRealmRoleMappingsStream()
            .map(
                r ->
                    new PolitiqueDoubleAuth.Profil(
                        r.getName(),
                        r.getFirstAttribute(PolitiqueDoubleAuth.ATTRIBUT_INTERNE),
                        r.getFirstAttribute(PolitiqueDoubleAuth.ATTRIBUT_DOUBLE_AUTH)))
            .toList();
    return politique.concerne(profils);
  }

  private CodeEmail codeEmail(AuthenticationFlowContext ctx) {
    return new CodeEmail(
        reglages(ctx),
        new NotesAuthentification(ctx.getAuthenticationSession()),
        horloge,
        generateur);
  }

  private static ReglagesCode reglages(AuthenticationFlowContext ctx) {
    AuthenticatorConfigModel config = ctx.getAuthenticatorConfig();
    return ReglagesCode.depuis(config == null ? null : config.getConfig());
  }

  @Override
  public boolean requiresUser() {
    return true;
  }

  @Override
  public boolean configuredFor(KeycloakSession session, RealmModel realm, UserModel user) {
    return true;
  }

  @Override
  public void setRequiredActions(KeycloakSession session, RealmModel realm, UserModel user) {
    // Rien à configurer par l'utilisateur : le code part à l'adresse e-mail du compte.
  }

  @Override
  public void close() {
    // Aucune ressource.
  }

  /** Notes de la session d'authentification Keycloak. */
  private record NotesAuthentification(AuthenticationSessionModel session) implements NotesSession {
    @Override
    public String lire(String cle) {
      return session.getAuthNote(cle);
    }

    @Override
    public void ecrire(String cle, String valeur) {
      session.setAuthNote(cle, valeur);
    }

    @Override
    public void effacer(String cle) {
      session.removeAuthNote(cle);
    }
  }
}
