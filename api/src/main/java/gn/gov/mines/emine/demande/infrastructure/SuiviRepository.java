package gn.gov.mines.emine.demande.infrastructure;

import static gn.gov.mines.emine.shared.jooq.Tables.AVIS_DECISION;
import static gn.gov.mines.emine.shared.jooq.Tables.COMPLEMENT;
import static gn.gov.mines.emine.shared.jooq.Tables.DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.DOCUMENT_DELIVRE;
import static gn.gov.mines.emine.shared.jooq.Tables.HISTORIQUE_STATUT_DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.PAIEMENT;
import static gn.gov.mines.emine.shared.jooq.Tables.TYPE_DOCUMENT;

import gn.gov.mines.emine.demande.domaine.RegleSuivi;
import gn.gov.mines.emine.shared.jooq.enums.NatureAvis;
import gn.gov.mines.emine.shared.jooq.enums.ObjetPaiement;
import gn.gov.mines.emine.shared.jooq.enums.StatutDemande;
import gn.gov.mines.emine.shared.jooq.enums.StatutPaiement;
import java.time.Instant;
import java.util.Optional;
import org.jooq.DSLContext;
import org.jooq.Field;
import org.jooq.impl.DSL;
import org.jooq.impl.SQLDataType;
import org.springframework.stereotype.Repository;

/**
 * Données de la frise de suivi (US-07.3) : statut, paiements, recevabilité, décision, délivrance,
 * rejet et complément en cours d'une demande visible (RLS), lus en une requête.
 */
@Repository
public class SuiviRepository {

  private final DSLContext dsl;

  /**
   * La somme attendue à ce stade est en vérification au ministère (R1, même règle que les listes).
   */
  private static final Field<Boolean> EN_VERIFICATION =
      DSL.field(DemandeRepository.PAIEMENT_EN_VERIFICATION_COND).as("paiement_en_verification");

  public SuiviRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  /**
   * Situation d'une demande visible.
   *
   * @param typeDocumentCode code du document (droits à payer : catalogue)
   */
  public record Lecture(String typeDocumentCode, RegleSuivi.Situation situation) {}

  /**
   * @param droitsRequis le document (code) a des droits à payer (catalogue)
   */
  public Optional<Lecture> lire(long id, java.util.function.Predicate<String> droitsRequis) {
    Field<Instant> fraisLe = paiementLe(ObjetPaiement.FRAIS_DOSSIER, ObjetPaiement.ATTESTATION);
    Field<Instant> droitsLe = paiementLe(ObjetPaiement.DROITS);
    Field<Instant> decisionLe =
        DSL.field(
            DSL.select(DSL.max(AVIS_DECISION.RENDU_LE))
                .from(AVIS_DECISION)
                .where(AVIS_DECISION.DEMANDE_ID.eq(DEMANDE.ID))
                .and(AVIS_DECISION.NATURE.eq(NatureAvis.decision)));
    Field<Instant> delivreLe =
        DSL.field(
            DSL.select(DSL.max(DOCUMENT_DELIVRE.DELIVRE_LE))
                .from(DOCUMENT_DELIVRE)
                .where(DOCUMENT_DELIVRE.DEMANDE_ID.eq(DEMANDE.ID)));
    Field<Instant> avisRendusLe = entreeDansLeStatut(StatutDemande.avis_rendu);
    Field<Instant> rejetLe =
        DSL.field(
            DSL.select(DSL.max(HISTORIQUE_STATUT_DEMANDE.CREATED_AT))
                .from(HISTORIQUE_STATUT_DEMANDE)
                .where(HISTORIQUE_STATUT_DEMANDE.DEMANDE_ID.eq(DEMANDE.ID))
                .and(HISTORIQUE_STATUT_DEMANDE.NOUVEAU_STATUT.eq(StatutDemande.rejetee)));
    // Circuit du décret (US-02.13) : dates lues par une fonction de la base, lisible par qui voit
    // la demande (le demandeur ne lit ni le sens ni le motif des avis).
    Field<Instant> instancesLe =
        DSL.field(
            "(SELECT c.dernier_avis_le FROM fn_circuit_instances({0}) c)",
            SQLDataType.INSTANT, DEMANDE.ID);
    Field<Instant> visaLe =
        DSL.field(
            "(SELECT c.transmise_le FROM fn_circuit_instances({0}) c)",
            SQLDataType.INSTANT, DEMANDE.ID);
    // Titre attribué par décret (US-02.12) : délibération du Conseil des ministres enregistrée.
    Field<Instant> conseilLe =
        DSL.field(
            "(SELECT c.conseil_le FROM fn_actes_presidentiels_suivi({0}) c)",
            SQLDataType.INSTANT, DEMANDE.ID);
    Field<StatutDemande> origine =
        DSL.field(
            DSL.select(COMPLEMENT.STATUT_ORIGINE)
                .from(COMPLEMENT)
                .where(COMPLEMENT.DEMANDE_ID.eq(DEMANDE.ID))
                .and(COMPLEMENT.REPONDU_LE.isNull())
                .and(COMPLEMENT.CLOS_LE.isNull()));
    return dsl.select(
            DEMANDE.STATUT,
            DEMANDE.DATE_DEPOT,
            DEMANDE.DATE_RECEVABILITE,
            TYPE_DOCUMENT.CODE,
            DemandeRepository.FRAIS_PAYES,
            EN_VERIFICATION,
            fraisLe,
            droitsLe,
            avisRendusLe,
            DemandeRepository.AVIS_REQUIS,
            decisionLe,
            delivreLe,
            rejetLe,
            origine,
            DemandeRepository.INSTANCES_REQUISES,
            DemandeRepository.VISA_REQUIS,
            DemandeRepository.DECRET_REQUIS_CHAMP,
            conseilLe,
            DemandeRepository.CIRCUIT_EN_COURS,
            instancesLe,
            visaLe)
        .from(DEMANDE)
        .join(TYPE_DOCUMENT)
        .on(TYPE_DOCUMENT.ID.eq(DEMANDE.TYPE_DOCUMENT_ID))
        .where(DEMANDE.ID.eq(id))
        .and(DEMANDE.DELETED_AT.isNull())
        .fetchOptional(
            r -> {
              String code = r.get(TYPE_DOCUMENT.CODE);
              StatutDemande o = r.get(origine);
              return new Lecture(
                  code,
                  new RegleSuivi.Situation(
                      r.get(DEMANDE.STATUT).getLiteral(),
                      Boolean.TRUE.equals(r.get(DemandeRepository.FRAIS_PAYES)),
                      Boolean.TRUE.equals(r.get(EN_VERIFICATION)),
                      droitsRequis.test(code),
                      Boolean.TRUE.equals(r.get(DemandeRepository.AVIS_REQUIS)),
                      o == null ? null : o.getLiteral(),
                      new RegleSuivi.Dates(
                          r.get(DEMANDE.DATE_DEPOT),
                          r.get(fraisLe),
                          r.get(DEMANDE.DATE_RECEVABILITE),
                          r.get(avisRendusLe),
                          r.get(decisionLe),
                          r.get(droitsLe),
                          r.get(delivreLe),
                          r.get(rejetLe)),
                      new RegleSuivi.Circuit(
                          Boolean.TRUE.equals(r.get(DemandeRepository.INSTANCES_REQUISES)),
                          Boolean.TRUE.equals(r.get(DemandeRepository.VISA_REQUIS)),
                          r.get(DemandeRepository.CIRCUIT_EN_COURS),
                          r.get(instancesLe),
                          r.get(visaLe),
                          Boolean.TRUE.equals(r.get(DemandeRepository.DECRET_REQUIS_CHAMP)),
                          r.get(conseilLe))));
            });
  }

  /** Dernière entrée de la demande dans ce statut (historique tenu par la base). */
  private static Field<Instant> entreeDansLeStatut(StatutDemande statut) {
    return DSL.field(
        DSL.select(DSL.max(HISTORIQUE_STATUT_DEMANDE.CREATED_AT))
            .from(HISTORIQUE_STATUT_DEMANDE)
            .where(HISTORIQUE_STATUT_DEMANDE.DEMANDE_ID.eq(DEMANDE.ID))
            .and(HISTORIQUE_STATUT_DEMANDE.NOUVEAU_STATUT.eq(statut)));
  }

  /** Date du paiement (payé) le plus récent de ces objets pour la demande. */
  private static Field<Instant> paiementLe(ObjetPaiement... objets) {
    return DSL.field(
        DSL.select(DSL.max(PAIEMENT.DATE_PAIEMENT))
            .from(PAIEMENT)
            .where(PAIEMENT.DEMANDE_ID.eq(DEMANDE.ID))
            .and(PAIEMENT.OBJET.in(objets))
            .and(PAIEMENT.STATUT.eq(StatutPaiement.paye)));
  }
}
