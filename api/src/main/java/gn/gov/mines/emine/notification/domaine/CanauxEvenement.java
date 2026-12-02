package gn.gov.mines.emine.notification.domaine;

/**
 * Canaux d'un événement de notification (US-02.7) : SMS, e-mail, centre de notifications de
 * l'application. Le centre de notifications (« Espace en ligne ») est toujours actif : l'usager
 * sait toujours où en est son dossier (V24) ; le SMS, payant, est réservé par défaut aux événements
 * où l'usager doit agir.
 *
 * @param destinataire {@code demandeur} ou {@code agent} (V53) : l'écran des canaux présente les
 *     événements en deux groupes
 */
public record CanauxEvenement(
    String modele,
    String libelleFr,
    String libelleEn,
    String destinataire,
    boolean sms,
    boolean email,
    boolean interne) {}
