package gn.gov.mines.emine.notification.domaine;

/**
 * Compteurs du centre de notifications du destinataire connecté (US-07.8).
 *
 * @param toutes toutes ses notifications
 * @param aFaire actions qu'on attend encore de lui : pastille de la cloche, une par dossier chez
 *     l'usager (règle « À traiter », sans dépendre d'une notification) et par notification chez
 *     l'agent
 * @param nonLues celles qu'il n'a pas lues, toutes vues confondues
 * @param informationsNonLues non lues qui n'attendent aucune action
 * @param lignesAFaire notifications de la vue « À faire » (celles qui portent une action)
 * @param informations notifications de la vue « Pour information » (toutes moins la vue « À faire
 *     »)
 */
public record CompteursNotifications(
    long toutes,
    long aFaire,
    long nonLues,
    long informationsNonLues,
    long lignesAFaire,
    long informations) {}
