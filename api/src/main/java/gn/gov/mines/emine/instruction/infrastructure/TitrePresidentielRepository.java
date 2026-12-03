package gn.gov.mines.emine.instruction.infrastructure;

import static gn.gov.mines.emine.shared.jooq.Tables.ACTE_PRESIDENTIEL;
import static gn.gov.mines.emine.shared.jooq.Tables.DOCUMENT_DELIVRE;
import static gn.gov.mines.emine.shared.jooq.Tables.PIECE_JOINTE;
import static gn.gov.mines.emine.shared.jooq.Tables.UTILISATEUR;

import gn.gov.mines.emine.instruction.domaine.ActePresidentiel;
import gn.gov.mines.emine.shared.jooq.Routines;
import gn.gov.mines.emine.shared.jooq.enums.StatutDocument;
import java.time.LocalDate;
import java.util.List;
import org.jooq.DSLContext;
import org.springframework.stereotype.Repository;

/**
 * Actes d'un titre attribué par décret présidentiel (V55), lus et écrits sous la RLS de l'appelant
 * (profils internes). Les gardes (porteur du signataire, étape, dates) sont aussi en base ; un acte
 * enregistré ne se modifie pas.
 */
@Repository
public class TitrePresidentielRepository {

  private final DSLContext dsl;

  public TitrePresidentielRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  /** Titre décidé avant V55, sans décret ni document délivré : décret à enregistrer (V56). */
  public boolean aRegulariser(long demandeId) {
    return Boolean.TRUE.equals(
        dsl.select(Routines.fnDecretARegulariser(demandeId)).fetchOne(0, Boolean.class));
  }

  /** Le titre de la demande est attribué par décret présidentiel (fiche du dépôt, V55). */
  public boolean decretRequis(long demandeId) {
    return Boolean.TRUE.equals(
        dsl.select(Routines.fnDecretRequis(demandeId)).fetchOne(0, Boolean.class));
  }

  /** Actes enregistrés sur la demande, dans l'ordre d'enregistrement. */
  public List<ActePresidentiel> actes(long demandeId) {
    return dsl.select(
            ACTE_PRESIDENTIEL.NATURE,
            ACTE_PRESIDENTIEL.ADOPTE,
            ACTE_PRESIDENTIEL.NUMERO,
            ACTE_PRESIDENTIEL.DATE_ACTE,
            ACTE_PRESIDENTIEL.MOTIF,
            ACTE_PRESIDENTIEL.PIECE_JOINTE_ID,
            PIECE_JOINTE.NOM_FICHIER,
            UTILISATEUR.PRENOM,
            UTILISATEUR.NOM,
            ACTE_PRESIDENTIEL.ENREGISTRE_LE)
        .from(ACTE_PRESIDENTIEL)
        .join(PIECE_JOINTE)
        .on(PIECE_JOINTE.ID.eq(ACTE_PRESIDENTIEL.PIECE_JOINTE_ID))
        .join(UTILISATEUR)
        .on(UTILISATEUR.ID.eq(ACTE_PRESIDENTIEL.ENREGISTRE_PAR))
        .where(ACTE_PRESIDENTIEL.DEMANDE_ID.eq(demandeId))
        .orderBy(ACTE_PRESIDENTIEL.ID)
        .fetch(
            r ->
                new ActePresidentiel(
                    r.get(ACTE_PRESIDENTIEL.NATURE),
                    r.get(ACTE_PRESIDENTIEL.ADOPTE),
                    r.get(ACTE_PRESIDENTIEL.NUMERO),
                    r.get(ACTE_PRESIDENTIEL.DATE_ACTE),
                    r.get(ACTE_PRESIDENTIEL.MOTIF),
                    r.get(ACTE_PRESIDENTIEL.PIECE_JOINTE_ID),
                    r.get(PIECE_JOINTE.NOM_FICHIER),
                    (r.get(UTILISATEUR.PRENOM) + " " + r.get(UTILISATEUR.NOM)).strip(),
                    r.get(ACTE_PRESIDENTIEL.ENREGISTRE_LE)));
  }

  /** Enregistre un acte (auteur et date posés par la base, qui garde le circuit). */
  public void enregistrer(
      long demandeId,
      String nature,
      Boolean adopte,
      String numero,
      LocalDate dateActe,
      String motif,
      long copieId,
      long auteurId) {
    dsl.insertInto(ACTE_PRESIDENTIEL)
        .set(ACTE_PRESIDENTIEL.DEMANDE_ID, demandeId)
        .set(ACTE_PRESIDENTIEL.NATURE, nature)
        .set(ACTE_PRESIDENTIEL.ADOPTE, adopte)
        .set(ACTE_PRESIDENTIEL.NUMERO, numero)
        .set(ACTE_PRESIDENTIEL.DATE_ACTE, dateActe)
        .set(ACTE_PRESIDENTIEL.MOTIF, motif)
        .set(ACTE_PRESIDENTIEL.PIECE_JOINTE_ID, copieId)
        .set(ACTE_PRESIDENTIEL.ENREGISTRE_PAR, auteurId)
        .execute();
  }

  /** La demande a un document délivré encore valide (notice à abroger). */
  public boolean documentValide(long demandeId) {
    return dsl.fetchExists(
        DOCUMENT_DELIVRE,
        DOCUMENT_DELIVRE
            .DEMANDE_ID
            .eq(demandeId)
            .and(DOCUMENT_DELIVRE.STATUT.eq(StatutDocument.valide)));
  }
}
