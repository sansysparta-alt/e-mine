package gn.gov.mines.emine.keycloak.codeemail;

/**
 * Notes de la session d'authentification en cours (côté serveur, jamais envoyées au navigateur).
 * Keycloak : notes de l'{@code AuthenticationSessionModel} ; tests : simple table en mémoire.
 */
public interface NotesSession {

  String lire(String cle);

  void ecrire(String cle, String valeur);

  void effacer(String cle);
}
