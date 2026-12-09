package gn.gov.mines.emine.notification.application;

import gn.gov.mines.emine.demande.Demandes;
import gn.gov.mines.emine.notification.domaine.CompteursNotifications;
import gn.gov.mines.emine.notification.domaine.Message;
import gn.gov.mines.emine.notification.domaine.NotificationAEnvoyer;
import gn.gov.mines.emine.notification.domaine.NotificationInterne;
import gn.gov.mines.emine.notification.domaine.VueNotifications;
import gn.gov.mines.emine.notification.infrastructure.NotificationRepository;
import gn.gov.mines.emine.notification.infrastructure.RedacteurNotifications;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import gn.gov.mines.emine.shared.pagination.PageResultat;
import gn.gov.mines.emine.shared.pagination.Pagination;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Centre de notifications de l'application (US-07.2) : chaque utilisateur consulte ses
 * notifications (RLS), rédigées dans la langue de l'interface, et les marque comme lues.
 */
@Service
public class ServiceNotificationsInternes {

  private final NotificationRepository notifications;
  private final Demandes demandes;
  private final RedacteurNotifications redacteur;
  private final Clock horloge;

  ServiceNotificationsInternes(
      NotificationRepository notifications,
      Demandes demandes,
      RedacteurNotifications redacteur,
      Clock horloge) {
    this.notifications = notifications;
    this.demandes = demandes;
    this.redacteur = redacteur;
    this.horloge = horloge;
  }

  /**
   * Notification rédigée.
   *
   * @param titre objet du message
   * @param texte texte du message (paragraphes séparés par une ligne vide)
   * @param dossier sigle, document et demandeur d'une notification d'agent (US-07.8), ou {@code
   *     null}
   */
  public record NotificationRedigee(
      NotificationInterne notification, String titre, String texte, String dossier) {}

  /** Notifications d'une vue, avec les compteurs lus dans la même transaction. */
  public record PageNotifications(
      PageResultat<NotificationRedigee> page, CompteursNotifications compteurs) {}

  @Transactional(readOnly = true)
  public PageNotifications lister(Pagination pagination, String vue, String langue) {
    VueNotifications v =
        VueNotifications.depuis(vue)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.VAL_001, Map.of("champ", "vue")));
    Demandes.ActionsAttendues actions = demandes.actionsAttendues();
    CompteursNotifications compteurs = notifications.compteurs(actions, true);
    return new PageNotifications(
        notifications.lister(pagination, v, actions, compteurs).map(n -> rediger(n, langue)),
        compteurs);
  }

  @Transactional(readOnly = true)
  public CompteursNotifications compteurs() {
    return notifications.compteurs(demandes.actionsAttendues(), false);
  }

  @Transactional(readOnly = true)
  public long nonLues() {
    return notifications.nonLues();
  }

  @Transactional
  public void marquerLue(long id) {
    if (!notifications.marquerLue(id, Instant.now(horloge))) {
      throw new ErreurMetier(CodeErreur.SYS_002, Map.of("id", id));
    }
  }

  @Transactional
  public int marquerToutesLues() {
    return notifications.marquerInformationsLues(Instant.now(horloge), demandes.actionsAttendues());
  }

  private NotificationRedigee rediger(NotificationInterne n, String langue) {
    Message m =
        redacteur.redigerPourApplication(
            new NotificationAEnvoyer(
                n.id(),
                "interne",
                n.modele(),
                n.contenu(),
                0,
                null,
                null,
                langue,
                "",
                n.demandeId(),
                n.numeroDemande()),
            n.actionsRestantes());
    return new NotificationRedigee(
        n,
        m.sujet(),
        m.texte(),
        RedacteurNotifications.dossier(n.contenu(), langue, n.demandeur()));
  }
}
