package gn.gov.mines.emine.auth;

/**
 * Permissions de la matrice des droits (table {@code permission}, US-01.6). Les droits d'un profil
 * sont lus dans {@code profil_permission} (la base fait foi, D2) et deviennent des autorités Spring
 * Security {@code PERM_<CODE>}. Dans un contrôleur :
 * {@code @PreAuthorize("hasAuthority('PERM_DEPOSER')")} ; un refus donne PERM-001 (403).
 */
public enum Permission {
  DEPOSER,
  PAYER,
  INSTRUIRE,
  SIGNER,
  ENCAISSER,
  VERIFIER,
  PARAMETRER,
  CADASTRE_LECTURE,
  CADASTRE_ECRITURE,
  PUBLIER,
  /** Approuver les versions du catalogue et des tarifs (Ministre, V18). */
  VALIDER_CATALOGUE,
  /** Valider ou refuser un remboursement proposé (Directeur, V34, décision V1-13). */
  VALIDER_REMBOURSEMENT,
  /** Signaler un document délivré à son signataire (Brigade anti-fraude, V39). */
  SIGNALER,
  /** Consulter tous les dossiers sans agir sur eux (Secrétaire général, V40). */
  CONSULTER,
  /**
   * Viser les dossiers d'un document du Ministre ou du Président avant la décision : transmettre au
   * signataire ou renvoyer au service instructeur (Secrétaire général, V51).
   */
  VISER,
  /** Régler les délais internes de la DNM (Directeur, V60, décision L7-Q7). */
  REGLER_DELAIS_DNM,
  /**
   * Régler les délais internes de la CPDM : droit attribué par l'administrateur à un agent du
   * guichet désigné, porté par aucun profil (V60, décision L7-Q7).
   */
  REGLER_DELAIS_CPDM;

  /** Préfixe des autorités Spring Security issues de la matrice. */
  public static final String PREFIXE = "PERM_";

  /** Autorité Spring Security, par exemple {@code PERM_DEPOSER}. */
  public String autorite() {
    return PREFIXE + name();
  }
}
