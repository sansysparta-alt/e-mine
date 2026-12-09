package gn.gov.mines.emine.notification.domaine;

/**
 * Compteurs du centre de notifications du destinataire connecté (US-07.8).
 *
 * @param toutes toutes ses notifications
 * @param aFaire celles qui attendent encore une action de sa part (pastille de la cloche)
 * @param nonLues celles qu'il n'a pas lues, toutes vues confondues
 * @param informationsNonLues non lues qui n'attendent aucune action
 */
public record CompteursNotifications(
    long toutes, long aFaire, long nonLues, long informationsNonLues) {}
