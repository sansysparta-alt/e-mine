package gn.gov.mines.emine.instruction.infrastructure;

import static gn.gov.mines.emine.shared.jooq.Tables.AVIS_DECISION;
import static gn.gov.mines.emine.shared.jooq.Tables.DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.PROFIL;
import static gn.gov.mines.emine.shared.jooq.Tables.SERVICE_INSTRUCTEUR;
import static gn.gov.mines.emine.shared.jooq.Tables.UTILISATEUR;

import gn.gov.mines.emine.instruction.domaine.AvisRendu;
import gn.gov.mines.emine.instruction.domaine.DecisionRendue;
import gn.gov.mines.emine.shared.jooq.Routines;
import gn.gov.mines.emine.shared.jooq.enums.NatureAvis;
import gn.gov.mines.emine.shared.jooq.enums.SensAvis;
import gn.gov.mines.emine.shared.jooq.enums.StatutDemande;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.jooq.DSLContext;
import org.jooq.impl.DSL;
import org.springframework.stereotype.Repository;

/**
 * Changements de statut de l'instruction (jOOQ). Toujours appelé dans une transaction : la RLS
 * réserve ces écritures aux profils internes ; les transitions, l'historique, l'auteur et le
 * journal d'audit sont gérés par les triggers de la base. Chaque mise à jour n'agit que si la
 * demande est encore au statut attendu (0 ligne sinon : elle a été traitée entre-temps).
 */
@Repository
public class InstructionRepository {

  private final DSLContext dsl;

  public InstructionRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  /** Déposée → recevable, avec la date de recevabilité. */
  public int declarerRecevable(long id, Instant le) {
    return dsl.update(DEMANDE)
        .set(DEMANDE.STATUT, StatutDemande.recevable)
        .set(DEMANDE.DATE_RECEVABILITE, le)
        // US-02.16 : recevabilité en français attestée par l'agent (V58).
        .set(DEMANDE.FRANCAIS_VERIFIE_LE, le)
        .where(DEMANDE.ID.eq(id))
        .and(DEMANDE.STATUT.eq(StatutDemande.deposee))
        .and(DEMANDE.DELETED_AT.isNull())
        .execute();
  }

  /** Déposée → rejetée (non recevable), avec le motif communiqué au demandeur. */
  public int declarerNonRecevable(long id, String motif) {
    return dsl.update(DEMANDE)
        .set(DEMANDE.STATUT, StatutDemande.rejetee)
        .set(DEMANDE.MOTIF_REJET, motif)
        .where(DEMANDE.ID.eq(id))
        .and(DEMANDE.STATUT.eq(StatutDemande.deposee))
        .and(DEMANDE.DELETED_AT.isNull())
        .execute();
  }

  /** Passe la demande d'un statut à un autre (0 ligne si elle n'est plus au statut attendu). */
  public int changerStatut(long id, StatutDemande de, StatutDemande vers) {
    return dsl.update(DEMANDE)
        .set(DEMANDE.STATUT, vers)
        .where(DEMANDE.ID.eq(id))
        .and(DEMANDE.STATUT.eq(de))
        .and(DEMANDE.DELETED_AT.isNull())
        .execute();
  }

  /**
   * Rejet motivé depuis un statut donné (décision, clôture d'un complément sans réponse), avec le
   * motif communiqué au demandeur.
   */
  public int rejeterDepuis(long id, StatutDemande de, String motif) {
    return dsl.update(DEMANDE)
        .set(DEMANDE.STATUT, StatutDemande.rejetee)
        .set(DEMANDE.MOTIF_REJET, motif)
        .where(DEMANDE.ID.eq(id))
        .and(DEMANDE.STATUT.eq(de))
        .and(DEMANDE.DELETED_AT.isNull())
        .execute();
  }

  /** Inscrit la décision (non modifiable, auditée par la base). */
  public void enregistrerDecision(long demandeId, long auteurId, boolean favorable, String motif) {
    dsl.insertInto(AVIS_DECISION)
        .set(AVIS_DECISION.DEMANDE_ID, demandeId)
        .set(AVIS_DECISION.AUTEUR_ID, auteurId)
        .set(AVIS_DECISION.NATURE, NatureAvis.decision)
        .set(AVIS_DECISION.SENS, favorable ? SensAvis.favorable : SensAvis.defavorable)
        .set(AVIS_DECISION.MOTIF, motif)
        .execute();
  }

  /** Dernière décision rendue sur la demande, s'il y en a une. */
  public Optional<DecisionRendue> derniereDecision(long demandeId) {
    return dsl.select(
            AVIS_DECISION.SENS,
            AVIS_DECISION.MOTIF,
            AVIS_DECISION.RENDU_LE,
            UTILISATEUR.PRENOM,
            UTILISATEUR.NOM,
            PROFIL.LIBELLE)
        .from(AVIS_DECISION)
        .join(UTILISATEUR)
        .on(UTILISATEUR.ID.eq(AVIS_DECISION.AUTEUR_ID))
        .join(PROFIL)
        .on(PROFIL.ID.eq(UTILISATEUR.PROFIL_ID))
        .where(AVIS_DECISION.DEMANDE_ID.eq(demandeId))
        .and(AVIS_DECISION.NATURE.eq(NatureAvis.decision))
        .orderBy(AVIS_DECISION.ID.desc())
        .limit(1)
        .fetchOptional(
            r ->
                new DecisionRendue(
                    r.get(AVIS_DECISION.SENS) == SensAvis.favorable,
                    r.get(AVIS_DECISION.MOTIF),
                    r.get(AVIS_DECISION.RENDU_LE),
                    (r.get(UTILISATEUR.PRENOM) + " " + r.get(UTILISATEUR.NOM)).strip(),
                    r.get(PROFIL.LIBELLE)));
  }

  /** Inscrit un avis technique motivé (un par profil et par demande, index de la base). */
  public void enregistrerAvis(long demandeId, long auteurId, boolean favorable, String motif) {
    dsl.insertInto(AVIS_DECISION)
        .set(AVIS_DECISION.DEMANDE_ID, demandeId)
        .set(AVIS_DECISION.AUTEUR_ID, auteurId)
        .set(AVIS_DECISION.NATURE, NatureAvis.avis)
        .set(AVIS_DECISION.SENS, favorable ? SensAvis.favorable : SensAvis.defavorable)
        .set(AVIS_DECISION.MOTIF, motif)
        .execute();
  }

  /** Avis techniques rendus sur la demande, dans l'ordre où ils ont été rendus. */
  public List<AvisRendu> listerAvis(long demandeId) {
    return dsl.select(
            PROFIL.CODE,
            PROFIL.LIBELLE,
            UTILISATEUR.PRENOM,
            UTILISATEUR.NOM,
            AVIS_DECISION.SENS,
            AVIS_DECISION.MOTIF,
            AVIS_DECISION.RENDU_LE)
        .from(AVIS_DECISION)
        .join(UTILISATEUR)
        .on(UTILISATEUR.ID.eq(AVIS_DECISION.AUTEUR_ID))
        .join(PROFIL)
        .on(PROFIL.ID.eq(AVIS_DECISION.PROFIL_ID))
        .where(AVIS_DECISION.DEMANDE_ID.eq(demandeId))
        .and(AVIS_DECISION.NATURE.eq(NatureAvis.avis))
        .orderBy(AVIS_DECISION.ID)
        .fetch(
            r ->
                new AvisRendu(
                    r.get(PROFIL.CODE),
                    r.get(PROFIL.LIBELLE),
                    (r.get(UTILISATEUR.PRENOM) + " " + r.get(UTILISATEUR.NOM)).strip(),
                    r.get(AVIS_DECISION.SENS) == SensAvis.favorable,
                    r.get(AVIS_DECISION.MOTIF),
                    r.get(AVIS_DECISION.RENDU_LE)));
  }

  /**
   * Le profil est celui du guichet unique (service instructeur CPDM, V51) : il décide du rejet des
   * dossiers dont les droits ne sont pas payés dans le délai (V57, L7-Q10).
   */
  public boolean estGuichetUnique(String profilCode) {
    return dsl.fetchExists(
        DSL.selectOne()
            .from(SERVICE_INSTRUCTEUR)
            .join(PROFIL)
            .on(PROFIL.ID.eq(SERVICE_INSTRUCTEUR.PROFIL_ID))
            .where(SERVICE_INSTRUCTEUR.CODE.eq("CPDM"))
            .and(PROFIL.CODE.eq(profilCode)));
  }

  /** Délai de paiement des droits dépassé (fonction de la base, V57). */
  public boolean paiementDroitsDepasse(long demandeId) {
    return Boolean.TRUE.equals(Routines.fnPaiementDroitsDepasse(dsl.configuration(), demandeId));
  }

  /**
   * Tâche horaire (V57) : rappel à l'usager avant l'échéance des droits, puis entrée des dossiers
   * dont l'échéance est passée dans la file du guichet unique. Retourne le nombre de rappels.
   */
  public int traiterDelaisDroits() {
    Integer n = Routines.fnTraiterDelaisDroits(dsl.configuration());
    return n == null ? 0 : n;
  }
}
