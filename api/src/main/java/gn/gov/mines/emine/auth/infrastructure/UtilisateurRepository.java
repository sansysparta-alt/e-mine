package gn.gov.mines.emine.auth.infrastructure;

import static gn.gov.mines.emine.shared.jooq.Tables.ORGANISATION;
import static gn.gov.mines.emine.shared.jooq.Tables.PERMISSION;
import static gn.gov.mines.emine.shared.jooq.Tables.PROFIL;
import static gn.gov.mines.emine.shared.jooq.Tables.PROFIL_PERMISSION;
import static gn.gov.mines.emine.shared.jooq.Tables.UTILISATEUR;

import gn.gov.mines.emine.auth.Permission;
import gn.gov.mines.emine.auth.UtilisateurConnecte;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.jooq.DSLContext;
import org.jooq.impl.DSL;
import org.springframework.stereotype.Repository;

/** Lecture des comptes e-mine et de leurs droits à partir de l'identifiant Keycloak (jOOQ). */
@Repository
class UtilisateurRepository {

  private final DSLContext dsl;

  UtilisateurRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  /** Compte actif, non supprimé, rattaché à cet identifiant Keycloak, avec ses permissions. */
  Optional<UtilisateurConnecte> trouverActifParKeycloakId(UUID keycloakId) {
    return dsl.select(
            UTILISATEUR.ID,
            UTILISATEUR.KEYCLOAK_ID,
            UTILISATEUR.NOM,
            UTILISATEUR.PRENOM,
            UTILISATEUR.EMAIL,
            UTILISATEUR.ORGANISATION_ID,
            ORGANISATION.RAISON_SOCIALE,
            UTILISATEUR.PROFIL_ID,
            PROFIL.CODE,
            PROFIL.LIBELLE,
            PROFIL.EST_INTERNE)
        .from(UTILISATEUR)
        .join(PROFIL)
        .on(PROFIL.ID.eq(UTILISATEUR.PROFIL_ID))
        .leftJoin(ORGANISATION)
        .on(ORGANISATION.ID.eq(UTILISATEUR.ORGANISATION_ID))
        .where(UTILISATEUR.KEYCLOAK_ID.eq(keycloakId))
        .and(UTILISATEUR.DELETED_AT.isNull())
        .and(UTILISATEUR.STATUT.eq("actif"))
        .fetchOptional(
            r ->
                new UtilisateurConnecte(
                    r.get(UTILISATEUR.ID),
                    r.get(UTILISATEUR.KEYCLOAK_ID),
                    r.get(UTILISATEUR.NOM),
                    r.get(UTILISATEUR.PRENOM),
                    r.get(UTILISATEUR.EMAIL),
                    r.get(UTILISATEUR.ORGANISATION_ID),
                    r.get(ORGANISATION.RAISON_SOCIALE),
                    r.get(PROFIL.CODE),
                    r.get(PROFIL.LIBELLE),
                    r.get(PROFIL.EST_INTERNE),
                    permissions(r.get(UTILISATEUR.PROFIL_ID), r.get(UTILISATEUR.ID))));
  }

  /**
   * Recopie le nom, le prénom et le téléphone modifiés par l'investisseur dans Keycloak (D8 :
   * Keycloak fait foi pour le compte). Rien n'est écrit s'ils n'ont pas changé ; sinon la
   * modification passe par le journal d'audit (trigger), ancienne et nouvelle valeur.
   *
   * @return vrai si la fiche a changé
   */
  boolean synchroniserIdentite(long utilisateurId, RegleInscription.Identite identite) {
    return dsl.update(UTILISATEUR)
            .set(UTILISATEUR.NOM, identite.nom())
            .set(UTILISATEUR.PRENOM, identite.prenom())
            .set(UTILISATEUR.TELEPHONE, identite.telephone())
            .where(UTILISATEUR.ID.eq(utilisateurId))
            .and(
                DSL.row(UTILISATEUR.NOM, UTILISATEUR.PRENOM, UTILISATEUR.TELEPHONE)
                    .isDistinctFrom(identite.nom(), identite.prenom(), identite.telephone()))
            .execute()
        == 1;
  }

  /**
   * Note la date de connexion (moment de l'authentification Keycloak) si elle est plus récente que
   * la dernière connue. La modification passe par le journal d'audit (trigger) : c'est le journal
   * des connexions consultable par l'administrateur.
   */
  void noterConnexion(long utilisateurId, java.time.Instant authentifieLe) {
    dsl.update(UTILISATEUR)
        .set(UTILISATEUR.DERNIERE_CONNEXION, authentifieLe)
        .where(UTILISATEUR.ID.eq(utilisateurId))
        .and(
            UTILISATEUR
                .DERNIERE_CONNEXION
                .isNull()
                .or(UTILISATEUR.DERNIERE_CONNEXION.lt(authentifieLe)))
        .execute();
  }

  /**
   * Crée la fiche d'un investisseur inscrit en ligne (lot 6 bis), sauf si un compte existe déjà
   * pour cet identifiant Keycloak (quel que soit son statut : un compte suspendu le reste) ou pour
   * cette adresse e-mail. La création passe par le journal d'audit (trigger).
   *
   * @return vrai si la fiche a été créée
   */
  boolean creerInvestisseur(UUID keycloakId, RegleInscription.NouvelInvestisseur nouveau) {
    boolean existe =
        dsl.fetchExists(
            dsl.selectFrom(UTILISATEUR)
                .where(UTILISATEUR.KEYCLOAK_ID.eq(keycloakId))
                .or(
                    UTILISATEUR
                        .EMAIL
                        .equalIgnoreCase(nouveau.email())
                        .and(UTILISATEUR.DELETED_AT.isNull())));
    if (existe) {
      return false;
    }
    Short profil =
        dsl.select(PROFIL.ID)
            .from(PROFIL)
            .where(PROFIL.CODE.eq(RegleInscription.PROFIL))
            .fetchSingle(PROFIL.ID);
    return dsl.insertInto(UTILISATEUR)
            .set(UTILISATEUR.PROFIL_ID, profil)
            .set(UTILISATEUR.KEYCLOAK_ID, keycloakId)
            .set(UTILISATEUR.NOM, nouveau.nom())
            .set(UTILISATEUR.PRENOM, nouveau.prenom())
            .set(UTILISATEUR.EMAIL, nouveau.email())
            .set(UTILISATEUR.TELEPHONE, nouveau.telephone())
            .set(UTILISATEUR.LANGUE, nouveau.langue())
            // Double authentification : lot 8 (US-01.8), comme pour les personas de démonstration.
            .set(UTILISATEUR.DOUBLE_AUTH_ACTIF, false)
            .onConflictDoNothing()
            .execute()
        == 1;
  }

  /**
   * Droits du profil (matrice {@code profil_permission}) et droits attribués à l'agent ; un code
   * inconnu de l'API est ignoré.
   */
  private Set<Permission> permissions(short profilId, long utilisateurId) {
    Set<Permission> permissions = EnumSet.noneOf(Permission.class);
    dsl.select(PERMISSION.CODE)
        .from(PROFIL_PERMISSION)
        .join(PERMISSION)
        .on(PERMISSION.ID.eq(PROFIL_PERMISSION.PERMISSION_ID))
        .where(PROFIL_PERMISSION.PROFIL_ID.eq(profilId))
        .fetch(PERMISSION.CODE)
        .forEach(
            code ->
                Arrays.stream(Permission.values())
                    .filter(p -> p.name().equals(code))
                    .findFirst()
                    .ifPresent(permissions::add));
    // Droits attribués à cet agent (V60) : fonction du propriétaire, sans contexte de session.
    String[] attribues =
        dsl.fetchValue("select fn_droits_attribues({0})", DSL.val(utilisateurId))
                instanceof String[] codes
            ? codes
            : new String[0];
    for (String code : attribues) {
      Arrays.stream(Permission.values())
          .filter(p -> p.name().equals(code))
          .findFirst()
          .ifPresent(permissions::add);
    }
    return permissions;
  }
}
