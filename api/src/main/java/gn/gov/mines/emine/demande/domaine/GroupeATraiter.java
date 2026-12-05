package gn.gov.mines.emine.demande.domaine;

import java.util.Arrays;
import java.util.Optional;

/**
 * Ce qu'un profil doit faire maintenant sur une demande (règle « À traiter », correctifs J5) : une
 * seule définition, côté API, utilisée par « Mes demandes », « À traiter » et les tableaux de bord.
 *
 * <p>Une file d'agent a aussi sa ligne dans {@code file_a_traiter} et sa branche dans {@code
 * fn_files_demande} (V52) : l'entrée d'un dossier dans la file prévient ses agents (US-07.8). Un
 * test échoue si une file d'agent n'a pas d'événement ({@code NotificationsAgentsTest}).
 */
public enum GroupeATraiter {
  /** Demandeur : frais de dossier à payer (demande déposée, frais non payés). */
  PAYER_FRAIS("payer-frais"),
  /** Demandeur : droits à payer après une décision favorable. */
  PAYER_DROITS("payer-droits"),
  /** Demandeur : complément de pièces demandé. */
  COMPLETER("completer"),
  /** Guichet : recevabilité à prononcer (demande déposée, frais payés). */
  A_EXAMINER("a-examiner"),
  /**
   * Agent qui instruit : complément demandé par son profil, sans réponse dans le délai (US-05.2) —
   * relancer ou clore avec un motif.
   */
  SANS_REPONSE("sans-reponse"),
  /**
   * Profil désigné par le catalogue pour un avis technique (DNM, Géologue, Inspection) : avis
   * motivé à rendre sur une demande à l'instruction (US-05.3).
   */
  AVIS_A_RENDRE("avis-a-rendre"),
  /**
   * Agent du service instructeur de la fiche (CPDM, DNM) : avis d'une instance consultée à
   * enregistrer (Comité technique, Commission nationale, Service juridique), ou dossier renvoyé par
   * le Secrétaire général à présenter de nouveau (US-02.13).
   */
  AVIS_INSTANCES("avis-instances"),
  /**
   * Secrétaire général : dossier d'un document du Ministre ou du Président dont tous les avis sont
   * enregistrés, à transmettre au signataire ou à renvoyer (US-02.13).
   */
  AU_PARAPHEUR("au-parapheur"),
  /**
   * Signataire du catalogue : décision à rendre (tous les avis requis rendus et, s'il est requis,
   * dossier transmis par le Secrétaire général ; ou demande recevable d'un document sans avis).
   */
  A_DECIDER("a-decider"),
  /**
   * Titre attribué par décret présidentiel (PEI, PESI, CM) : le service qui porte le signataire au
   * catalogue (CPDM) enregistre la délibération du Conseil des ministres, une fois le dossier
   * transmis par le Secrétaire général (US-02.12).
   */
  CONSEIL_MINISTRES("conseil-ministres"),
  /**
   * Titre attribué par décret présidentiel : décret à enregistrer après une délibération adoptée,
   * ou rejet motivé à prononcer si le projet n'a pas été adopté (US-02.12).
   */
  DECRET("decret"),
  /** Signataire du catalogue : document à signer et délivrer (droits payés). */
  A_SIGNER("a-signer"),
  /**
   * Titre attribué par décret présidentiel : notice d'enregistrement du titre à établir et délivrer
   * (droits payés), scellée par le cachet électronique de la plateforme (US-02.12).
   */
  NOTICE("notice"),
  /**
   * Guichet unique (CPDM) : droits non payés dans le délai (jours ouvrables, V57, L7-Q10) ; il
   * décide du rejet motivé, la plateforme ne rejette rien d'elle-même (US-02.16).
   */
  PAIEMENT_DEPASSE("paiement-depasse");

  private final String cle;

  GroupeATraiter(String cle) {
    this.cle = cle;
  }

  /** Clé publique ({@code a-examiner}…), utilisée par l'API et les écrans. */
  public String cle() {
    return cle;
  }

  public static Optional<GroupeATraiter> depuis(String cle) {
    return Arrays.stream(values()).filter(g -> g.cle.equals(cle)).findFirst();
  }
}
