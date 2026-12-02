package gn.gov.mines.emine.instruction.infrastructure;

import static gn.gov.mines.emine.shared.jooq.Tables.AVIS_INSTANCE;
import static gn.gov.mines.emine.shared.jooq.Tables.INSTANCE_AVIS;
import static gn.gov.mines.emine.shared.jooq.Tables.PIECE_JOINTE;
import static gn.gov.mines.emine.shared.jooq.Tables.PROFIL;
import static gn.gov.mines.emine.shared.jooq.Tables.SERVICE_INSTRUCTEUR;
import static gn.gov.mines.emine.shared.jooq.Tables.UTILISATEUR;
import static gn.gov.mines.emine.shared.jooq.Tables.VISA_SECRETAIRE_GENERAL;

import gn.gov.mines.emine.instruction.domaine.AvisInstance;
import gn.gov.mines.emine.instruction.domaine.VisaParapheur;
import gn.gov.mines.emine.shared.jooq.Routines;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.jooq.DSLContext;
import org.jooq.impl.DSL;
import org.springframework.stereotype.Repository;

/**
 * Avis des instances consultées et parapheur du Secrétaire général (V51), lus et écrits sous la RLS
 * de l'appelant (profils internes). Les gardes (service instructeur, étape, parapheur) sont aussi
 * en base ; un avis ou un visa enregistré ne se modifie pas.
 */
@Repository
public class CircuitRepository {

  private final DSLContext dsl;

  public CircuitRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  /** Profil des agents du service qui instruit (CPDM, DNM), s'il est connu. */
  public Optional<String> profilDuService(String service) {
    return dsl.select(PROFIL.CODE)
        .from(SERVICE_INSTRUCTEUR)
        .join(PROFIL)
        .on(PROFIL.ID.eq(SERVICE_INSTRUCTEUR.PROFIL_ID))
        .where(SERVICE_INSTRUCTEUR.CODE.eq(service))
        .fetchOptional(PROFIL.CODE);
  }

  /** Avis des instances enregistrés sur la demande, dans l'ordre du référentiel. */
  public List<AvisInstance> avis(long demandeId) {
    return dsl.select(
            INSTANCE_AVIS.CODE,
            AVIS_INSTANCE.FAVORABLE,
            AVIS_INSTANCE.DATE_AVIS,
            AVIS_INSTANCE.MOTIF,
            AVIS_INSTANCE.PIECE_JOINTE_ID,
            PIECE_JOINTE.NOM_FICHIER,
            UTILISATEUR.PRENOM,
            UTILISATEUR.NOM,
            AVIS_INSTANCE.ENREGISTRE_LE)
        .from(AVIS_INSTANCE)
        .join(INSTANCE_AVIS)
        .on(INSTANCE_AVIS.ID.eq(AVIS_INSTANCE.INSTANCE_ID))
        .join(PIECE_JOINTE)
        .on(PIECE_JOINTE.ID.eq(AVIS_INSTANCE.PIECE_JOINTE_ID))
        .join(UTILISATEUR)
        .on(UTILISATEUR.ID.eq(AVIS_INSTANCE.ENREGISTRE_PAR))
        .where(AVIS_INSTANCE.DEMANDE_ID.eq(demandeId))
        .orderBy(INSTANCE_AVIS.ORDRE)
        .fetch(
            r ->
                new AvisInstance(
                    r.get(INSTANCE_AVIS.CODE),
                    r.get(AVIS_INSTANCE.FAVORABLE),
                    r.get(AVIS_INSTANCE.DATE_AVIS),
                    r.get(AVIS_INSTANCE.MOTIF),
                    r.get(AVIS_INSTANCE.PIECE_JOINTE_ID),
                    r.get(PIECE_JOINTE.NOM_FICHIER),
                    (r.get(UTILISATEUR.PRENOM) + " " + r.get(UTILISATEUR.NOM)).strip(),
                    r.get(AVIS_INSTANCE.ENREGISTRE_LE)));
  }

  /** Enregistre l'avis d'une instance (auteur et date posés par la base, qui garde le circuit). */
  public void enregistrer(
      long demandeId,
      String instanceCode,
      boolean favorable,
      LocalDate dateAvis,
      String motif,
      long copieId,
      long auteurId) {
    dsl.insertInto(AVIS_INSTANCE)
        .set(AVIS_INSTANCE.DEMANDE_ID, demandeId)
        .set(
            AVIS_INSTANCE.INSTANCE_ID,
            DSL.select(INSTANCE_AVIS.ID)
                .from(INSTANCE_AVIS)
                .where(INSTANCE_AVIS.CODE.eq(instanceCode))
                .<Short>asField())
        .set(AVIS_INSTANCE.FAVORABLE, favorable)
        .set(AVIS_INSTANCE.DATE_AVIS, dateAvis)
        .set(AVIS_INSTANCE.MOTIF, motif)
        .set(AVIS_INSTANCE.PIECE_JOINTE_ID, copieId)
        .set(AVIS_INSTANCE.ENREGISTRE_PAR, auteurId)
        .execute();
  }

  /** Actions du parapheur, de la plus ancienne à la plus récente. */
  public List<VisaParapheur> visas(long demandeId) {
    return dsl.select(
            VISA_SECRETAIRE_GENERAL.ACTION,
            VISA_SECRETAIRE_GENERAL.MOTIF,
            UTILISATEUR.PRENOM,
            UTILISATEUR.NOM,
            PROFIL.LIBELLE,
            VISA_SECRETAIRE_GENERAL.LE)
        .from(VISA_SECRETAIRE_GENERAL)
        .join(UTILISATEUR)
        .on(UTILISATEUR.ID.eq(VISA_SECRETAIRE_GENERAL.AUTEUR_ID))
        .join(PROFIL)
        .on(PROFIL.ID.eq(UTILISATEUR.PROFIL_ID))
        .where(VISA_SECRETAIRE_GENERAL.DEMANDE_ID.eq(demandeId))
        .orderBy(VISA_SECRETAIRE_GENERAL.ID)
        .fetch(
            r ->
                new VisaParapheur(
                    r.get(VISA_SECRETAIRE_GENERAL.ACTION),
                    r.get(VISA_SECRETAIRE_GENERAL.MOTIF),
                    (r.get(UTILISATEUR.PRENOM) + " " + r.get(UTILISATEUR.NOM)).strip(),
                    r.get(PROFIL.LIBELLE),
                    r.get(VISA_SECRETAIRE_GENERAL.LE)));
  }

  /** Inscrit une action du parapheur (auteur et date posés par la base, qui garde le circuit). */
  public void viser(long demandeId, String action, String motif, long auteurId) {
    dsl.insertInto(VISA_SECRETAIRE_GENERAL)
        .set(VISA_SECRETAIRE_GENERAL.DEMANDE_ID, demandeId)
        .set(VISA_SECRETAIRE_GENERAL.ACTION, action)
        .set(VISA_SECRETAIRE_GENERAL.MOTIF, motif)
        .set(VISA_SECRETAIRE_GENERAL.AUTEUR_ID, auteurId)
        .execute();
  }

  /** La demande attend la décision du signataire (même règle que la base, V51). */
  public boolean attendDecision(long demandeId) {
    return Boolean.TRUE.equals(
        dsl.select(Routines.fnAttendDecision(demandeId)).fetchOne(0, Boolean.class));
  }
}
