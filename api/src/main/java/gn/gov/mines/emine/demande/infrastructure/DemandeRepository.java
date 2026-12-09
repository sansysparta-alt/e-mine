package gn.gov.mines.emine.demande.infrastructure;

import static gn.gov.mines.emine.shared.jooq.Tables.ACTE_PRESIDENTIEL;
import static gn.gov.mines.emine.shared.jooq.Tables.AVIS_DECISION;
import static gn.gov.mines.emine.shared.jooq.Tables.AVIS_INSTANCE;
import static gn.gov.mines.emine.shared.jooq.Tables.COMPLEMENT;
import static gn.gov.mines.emine.shared.jooq.Tables.DELAI_DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.DOCUMENT_DELIVRE;
import static gn.gov.mines.emine.shared.jooq.Tables.HISTORIQUE_STATUT_DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.INSTANCE_AVIS;
import static gn.gov.mines.emine.shared.jooq.Tables.ORGANISATION;
import static gn.gov.mines.emine.shared.jooq.Tables.PAIEMENT;
import static gn.gov.mines.emine.shared.jooq.Tables.PASSAGE_DOSSIER;
import static gn.gov.mines.emine.shared.jooq.Tables.PREFECTURE;
import static gn.gov.mines.emine.shared.jooq.Tables.PROFIL;
import static gn.gov.mines.emine.shared.jooq.Tables.SERVICE_INSTRUCTEUR;
import static gn.gov.mines.emine.shared.jooq.Tables.SUBSTANCE;
import static gn.gov.mines.emine.shared.jooq.Tables.TITRE_SIGNATAIRE;
import static gn.gov.mines.emine.shared.jooq.Tables.TYPE_DOCUMENT;
import static gn.gov.mines.emine.shared.jooq.Tables.TYPE_DOCUMENT_AVIS;
import static gn.gov.mines.emine.shared.jooq.Tables.UTILISATEUR;
import static gn.gov.mines.emine.shared.jooq.Tables.VERSION_DOCUMENT;
import static gn.gov.mines.emine.shared.jooq.Tables.VISA_SECRETAIRE_GENERAL;

import gn.gov.mines.emine.demande.domaine.CritereDemandes;
import gn.gov.mines.emine.demande.domaine.DemandeDetail;
import gn.gov.mines.emine.demande.domaine.GroupeATraiter;
import gn.gov.mines.emine.demande.domaine.Passage;
import gn.gov.mines.emine.demande.domaine.Periode;
import gn.gov.mines.emine.demande.domaine.RegleATraiter;
import gn.gov.mines.emine.demande.domaine.RegleDelais;
import gn.gov.mines.emine.demande.domaine.RegleSuivi;
import gn.gov.mines.emine.demande.domaine.VueDemandes;
import gn.gov.mines.emine.shared.jooq.Routines;
import gn.gov.mines.emine.shared.jooq.enums.MoyenPaiement;
import gn.gov.mines.emine.shared.jooq.enums.NatureAvis;
import gn.gov.mines.emine.shared.jooq.enums.ObjetPaiement;
import gn.gov.mines.emine.shared.jooq.enums.StatutDemande;
import gn.gov.mines.emine.shared.jooq.enums.StatutDocument;
import gn.gov.mines.emine.shared.jooq.enums.StatutPaiement;
import gn.gov.mines.emine.shared.jooq.tables.DelaiDemande;
import gn.gov.mines.emine.shared.pagination.PageResultat;
import gn.gov.mines.emine.shared.pagination.Pagination;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.jooq.Condition;
import org.jooq.DSLContext;
import org.jooq.Field;
import org.jooq.Record;
import org.jooq.SelectOnConditionStep;
import org.jooq.SortField;
import org.jooq.impl.DSL;
import org.jooq.impl.SQLDataType;
import org.springframework.stereotype.Repository;

/**
 * Accès jOOQ aux demandes. Toujours appelé dans une transaction : la RLS ne montre à un usager que
 * ses propres demandes, et refuse d'écrire au nom d'un autre.
 */
@Repository
public class DemandeRepository {

  private final DSLContext dsl;

  public DemandeRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  public long creerBrouillon(
      long demandeurId,
      Long organisationId,
      short typeDocumentId,
      Short prefectureId,
      Short substanceId,
      BigDecimal superficieHa) {
    return dsl.insertInto(DEMANDE)
        .set(DEMANDE.DEMANDEUR_ID, demandeurId)
        .set(DEMANDE.ORGANISATION_ID, organisationId)
        .set(DEMANDE.TYPE_DOCUMENT_ID, typeDocumentId)
        .set(DEMANDE.PREFECTURE_ID, prefectureId)
        .set(DEMANDE.SUBSTANCE_ID, substanceId)
        .set(DEMANDE.SUPERFICIE_HA, superficieHa)
        .returning(DEMANDE.ID)
        .fetchOne(DEMANDE.ID);
  }

  /** Met à jour un brouillon ; renvoie le nombre de lignes modifiées (0 si non brouillon). */
  public int modifierBrouillon(
      long id, short typeDocumentId, Short prefectureId, Short substanceId, BigDecimal superficie) {
    return dsl.update(DEMANDE)
        .set(DEMANDE.TYPE_DOCUMENT_ID, typeDocumentId)
        .set(DEMANDE.PREFECTURE_ID, prefectureId)
        .set(DEMANDE.SUBSTANCE_ID, substanceId)
        .set(DEMANDE.SUPERFICIE_HA, superficie)
        .where(DEMANDE.ID.eq(id))
        .and(DEMANDE.STATUT.eq(StatutDemande.brouillon))
        .and(DEMANDE.DELETED_AT.isNull())
        .execute();
  }

  /**
   * Supprime un brouillon (suppression logique : {@code deleted_at}, jamais physique). Renvoie 0 si
   * la demande n'est plus un brouillon.
   */
  public int supprimerBrouillon(long id, java.time.Instant le) {
    return dsl.update(DEMANDE)
        .set(DEMANDE.DELETED_AT, le)
        .where(DEMANDE.ID.eq(id))
        .and(DEMANDE.STATUT.eq(StatutDemande.brouillon))
        .and(DEMANDE.DELETED_AT.isNull())
        .execute();
  }

  /**
   * Dépose un brouillon : statut {@code deposee} et déclaration horodatée. Le numéro et la date de
   * dépôt sont posés par le trigger {@code fn_demande_avant} (V5). Renvoie 0 si la demande n'est
   * plus un brouillon.
   */
  public int deposer(long id) {
    return dsl.update(DEMANDE)
        .set(DEMANDE.STATUT, StatutDemande.deposee)
        .set(DEMANDE.DECLARATION_HONNEUR_LE, java.time.Instant.now())
        .where(DEMANDE.ID.eq(id))
        .and(DEMANDE.STATUT.eq(StatutDemande.brouillon))
        .and(DEMANDE.DELETED_AT.isNull())
        .execute();
  }

  /**
   * Demandes visibles selon la RLS (les siennes pour un usager, toutes pour un agent), filtrées, de
   * la plus récente à la plus ancienne (date de dépôt, à défaut de création).
   */
  public PageResultat<DemandeDetail> lister(
      List<StatutDemande> statuts,
      CritereDemandes critere,
      Pagination pagination,
      RegleATraiter.Filtre moi) {
    Condition condition = DEMANDE.DELETED_AT.isNull();
    if (!statuts.isEmpty()) {
      condition = condition.and(DEMANDE.STATUT.in(statuts));
    }
    if (critere.typeDocumentCode() != null) {
      condition = condition.and(TYPE_DOCUMENT.CODE.eq(critere.typeDocumentCode()));
    }
    if (critere.fraisPayes() != null) {
      condition =
          condition.and(critere.fraisPayes() ? FRAIS_PAYES_COND : DSL.not(FRAIS_PAYES_COND));
    }
    if (critere.signataireProfil() != null) {
      condition =
          condition.and(
              DEMANDE.SIGNATAIRE_PROFIL_ID.in(
                  DSL.select(PROFIL.ID)
                      .from(PROFIL)
                      .where(PROFIL.CODE.eq(critere.signataireProfil()))));
    }
    if (critere.aTraiter() != null) {
      condition = condition.and(conditionATraiter(critere.aTraiter()));
    }
    if (critere.exclureBrouillons()) {
      condition = condition.and(DEMANDE.STATUT.ne(StatutDemande.brouillon));
    }
    if (critere.vue() != null) {
      condition = condition.and(conditionVue(critere.vue()));
    }
    if (critere.pilotage() != null) {
      condition = condition.and(conditionPilotage(critere.pilotage()));
    }
    if (critere.recherche() != null && !critere.recherche().isBlank()) {
      condition = condition.and(conditionRecherche(critere.recherche()));
    }
    long total =
        dsl.selectCount()
            .from(DEMANDE)
            .join(TYPE_DOCUMENT)
            .on(TYPE_DOCUMENT.ID.eq(DEMANDE.TYPE_DOCUMENT_ID))
            .where(condition)
            .fetchOne(0, Long.class);
    Field<Instant> date = DSL.coalesce(DEMANDE.DATE_DEPOT, DEMANDE.CREATED_AT);
    Field<?> colonne =
        switch (critere.tri()) {
          case NUMERO -> DEMANDE.NUMERO;
          case STATUT -> DEMANDE.STATUT;
          case DATE -> date;
          case ECHEANCE -> DSL.when(enCoursDepose(), joursRestants(Instant.now()));
        };
    List<SortField<?>> ordre = new java.util.ArrayList<>();
    if (critere.tri() == CritereDemandes.Tri.ECHEANCE) {
      // Jours restants croissants (retards d'abord), délai non commencé en dernier.
      ordre.add(critere.croissant() ? colonne.asc().nullsLast() : colonne.desc().nullsFirst());
      ordre.add(date.asc());
    } else {
      ordre.add(critere.croissant() ? colonne.asc().nullsFirst() : colonne.desc().nullsLast());
    }
    ordre.add(critere.croissant() ? DEMANDE.ID.asc() : DEMANDE.ID.desc());
    List<DemandeDetail> elements =
        selection(moi)
            .where(condition)
            .orderBy(ordre)
            .limit(pagination.taille())
            .offset(pagination.decalage())
            .fetch(DemandeRepository::detail);
    return new PageResultat<>(elements, pagination.page(), pagination.taille(), total);
  }

  /** Condition de la règle « À traiter » : un des groupes retenus (aucun groupe = rien). */
  static Condition conditionATraiter(RegleATraiter.Filtre filtre) {
    Condition c = DSL.falseCondition();
    for (GroupeATraiter g : filtre.groupes()) {
      c = c.or(condition(g, filtre.profilCode()));
    }
    return c;
  }

  private static Condition condition(GroupeATraiter groupe, String profilCode) {
    Condition signataire =
        DEMANDE.SIGNATAIRE_PROFIL_ID.in(
            DSL.select(PROFIL.ID).from(PROFIL).where(PROFIL.CODE.eq(profilCode)));
    return switch (groupe) {
      case PAYER_FRAIS ->
          DEMANDE
              .STATUT
              .eq(StatutDemande.deposee)
              .and(DSL.not(FRAIS_PAYES_COND))
              .and(DSL.not(PAIEMENT_EN_VERIFICATION_COND));
      case PAYER_DROITS ->
          DEMANDE.STATUT.eq(StatutDemande.decision).and(DSL.not(PAIEMENT_EN_VERIFICATION_COND));
      case COMPLETER -> DEMANDE.STATUT.eq(StatutDemande.complement_requis);
      case A_EXAMINER -> DEMANDE.STATUT.eq(StatutDemande.deposee).and(FRAIS_PAYES_COND);
      case SANS_REPONSE ->
          DEMANDE
              .STATUT
              .eq(StatutDemande.complement_requis)
              .and(
                  DSL.exists(
                      DSL.selectOne()
                          .from(COMPLEMENT)
                          .join(UTILISATEUR)
                          .on(UTILISATEUR.ID.eq(COMPLEMENT.DEMANDE_PAR))
                          .join(PROFIL)
                          .on(PROFIL.ID.eq(UTILISATEUR.PROFIL_ID))
                          .where(COMPLEMENT.DEMANDE_ID.eq(DEMANDE.ID))
                          .and(COMPLEMENT.REPONDU_LE.isNull())
                          .and(COMPLEMENT.CLOS_LE.isNull())
                          .and(COMPLEMENT.DATE_LIMITE.lt(MAINTENANT_BASE))
                          .and(PROFIL.CODE.eq(profilCode))));
      case AVIS_A_RENDRE ->
          DEMANDE
              .STATUT
              .eq(StatutDemande.en_instruction)
              .and(
                  DSL.exists(
                      DSL.selectOne()
                          .from(PROFIL)
                          .where(PROFIL.ID.eq(DSL.any(PROFILS_AVIS_REQUIS)))
                          .and(PROFIL.CODE.eq(profilCode))
                          .and(
                              DSL.notExists(
                                  DSL.selectOne()
                                      .from(AVIS_DECISION)
                                      .where(AVIS_DECISION.DEMANDE_ID.eq(DEMANDE.ID))
                                      .and(AVIS_DECISION.NATURE.eq(NatureAvis.avis))
                                      .and(AVIS_DECISION.PROFIL_ID.eq(PROFIL.ID))))));
      case AVIS_INSTANCES ->
          DEMANDE
              .STATUT
              .in(StatutDemande.recevable, StatutDemande.en_instruction, StatutDemande.avis_rendu)
              .and(
                  DSL.exists(
                      DSL.selectOne()
                          .from(VERSION_DOCUMENT)
                          .join(SERVICE_INSTRUCTEUR)
                          .on(SERVICE_INSTRUCTEUR.CODE.eq(VERSION_DOCUMENT.SERVICE_REGISTRE))
                          .join(PROFIL)
                          .on(PROFIL.ID.eq(SERVICE_INSTRUCTEUR.PROFIL_ID))
                          .where(VERSION_DOCUMENT.ID.eq(DEMANDE.VERSION_DOCUMENT_ID))
                          .and(PROFIL.CODE.eq(profilCode))))
              // Avis manquants (fiche avec instances), ou renvoi du Secrétaire général, avec ou
              // sans instance consultée (V55).
              .and(
                  DSL.not(VISA_TRANSMIS)
                      .and(AVIS_INSTANCE_MANQUANT)
                      .or(ATTEND_DECISION_STATUT.and(RENVOI_EN_COURS)));
      // Mêmes règles que fn_au_parapheur (V51), écrites en sous-requêtes pour les comptages.
      case AU_PARAPHEUR ->
          ATTEND_DECISION
              .and(VISA_REQUIS_FICHE)
              .and(DSL.not(AVIS_INSTANCE_MANQUANT))
              .and(DSL.not(VISA_TRANSMIS))
              .and(DSL.not(RENVOI_EN_COURS));
      // Avis des instances enregistrés et, s'il est requis, visa du SG (US-02.13) ; un titre
      // attribué par décret passe par le Conseil des ministres et le décret (US-02.12, V55).
      case A_DECIDER -> PRET_POUR_DECISION.and(signataire).and(DSL.not(DECRET_REQUIS));
      case CONSEIL_MINISTRES ->
          PRET_POUR_DECISION.and(signataire).and(DECRET_REQUIS).and(DSL.not(CONSEIL_ENREGISTRE));
      // Mêmes règles que fn_files_demande (V56) : titre décidé avant V55 sans décret compris.
      case DECRET ->
          PRET_POUR_DECISION
              .and(DECRET_REQUIS)
              .and(CONSEIL_ENREGISTRE)
              .or(DECRET_A_REGULARISER)
              .and(signataire);
      case A_SIGNER ->
          DEMANDE.STATUT.eq(StatutDemande.droits_payes).and(signataire).and(DSL.not(DECRET_REQUIS));
      case NOTICE ->
          DEMANDE
              .STATUT
              .eq(StatutDemande.droits_payes)
              .and(signataire)
              .and(DECRET_REQUIS)
              .and(DECRET_ENREGISTRE);
      // Mêmes règles que fn_paiement_droits_depasse (V57), pour le guichet unique (CPDM).
      case PAIEMENT_DEPASSE ->
          PAIEMENT_DROITS_DEPASSE.and(
              DSL.exists(
                  DSL.selectOne()
                      .from(SERVICE_INSTRUCTEUR)
                      .join(PROFIL)
                      .on(PROFIL.ID.eq(SERVICE_INSTRUCTEUR.PROFIL_ID))
                      .where(SERVICE_INSTRUCTEUR.CODE.eq(SERVICE_GUICHET_UNIQUE))
                      .and(PROFIL.CODE.eq(profilCode))));
    };
  }

  /** Filtres d'un indicateur du tableau de bord (correctifs ergonomie). */
  static Condition conditionPilotage(CritereDemandes.Pilotage p) {
    Condition c = DSL.trueCondition();
    if (p.enRetard()) {
      c = c.and(conditionEnRetard(p.maintenant()));
    }
    if (p.traiteParMoiDepuis() != null) {
      c = c.and(conditionTraiteParMoi(p.traiteParMoiDepuis()));
    }
    if (p.etapeDepuis() != null) {
      c = c.and(ETAPE_DEPUIS_BRUT.ge(p.etapeDepuis()));
    }
    if (p.bloque()) {
      c = c.and(CONDITION_BLOQUE);
    }
    if (p.procheDepassement()) {
      c = c.and(conditionProcheDepassement(p.maintenant()));
    }
    if (p.serviceProfil() != null) {
      c =
          c.and(
              DSL.exists(
                  DSL.selectOne()
                      .from(PROFIL)
                      .where(PROFIL.ID.eq(DSL.any(PROFILS_AVIS_REQUIS)))
                      .and(PROFIL.CODE.eq(p.serviceProfil()))));
    }
    return c;
  }

  /** Statuts d'une demande en cours de traitement (ni brouillon, ni terminée, ni rejetée). */
  static final List<StatutDemande> STATUTS_EN_COURS =
      VueDemandes.STATUTS_ACTIFS.stream().map(StatutDemande::lookupLiteral).toList();

  /** Instant courant de la base (délais de réponse des compléments). */
  static final Field<java.time.Instant> MAINTENANT_BASE =
      DSL.field("now()", COMPLEMENT.DATE_LIMITE.getDataType());

  /**
   * Dossier en retard ({@link RegleDelais}) : en cours, et ses jours de traitement dépassent le
   * délai de la fiche en vigueur au dépôt ({@code demande.delai_jours}, V18). Un dossier déjà en
   * retard le reste pendant une pause. Lu dans l'état du délai tenu par la base ({@code
   * delai_demande}, V43) : échéance passée, ou jours figés au-delà du délai.
   */
  static Condition conditionEnRetard(Instant maintenant) {
    var dd = DELAI_DEMANDE.as("dd_retard");
    return enCoursDepose()
        .and(
            DSL.exists(
                DSL.selectOne()
                    .from(dd)
                    .where(dd.DEMANDE_ID.eq(DEMANDE.ID))
                    .and(
                        dd.ECHEANCE
                            .lt(aujourdhui(maintenant))
                            .or(dd.JOURS_FIGES.gt(DEMANDE.DELAI_JOURS.cast(Integer.class))))));
  }

  /** Dossier en cours, déposé (le délai court, est en pause, ou attend le paiement des frais). */
  static Condition enCoursDepose() {
    return DEMANDE.STATUT.in(STATUTS_EN_COURS).and(DEMANDE.DATE_DEPOT.isNotNull());
  }

  /** Date du jour à l'heure de Conakry (les délais se comptent en jours calendaires, V17). */
  static Field<LocalDate> aujourdhui(Instant maintenant) {
    return DSL.val(LocalDate.ofInstant(maintenant, Periode.FUSEAU));
  }

  /**
   * Jours restants d'un état du délai ({@code delai_demande}, V43), égaux au délai moins {@code
   * fn_jours_traitement} : jours figés pendant une pause ; sinon échéance moins aujourd'hui, au
   * plus le délai (jour de départ non compté, V57 : il reste 60 jours le jour du départ). {@code
   * null} tant que le délai n'a pas commencé.
   */
  private static Field<Integer> restants(DelaiDemande dd, Instant maintenant) {
    Field<Integer> delai = DEMANDE.DELAI_JOURS.cast(Integer.class);
    return DSL.when(dd.JOURS_FIGES.isNotNull(), delai.minus(dd.JOURS_FIGES))
        .when(
            dd.ECHEANCE.isNotNull(),
            DSL.least(delai, DSL.localDateDiff(dd.ECHEANCE, aujourdhui(maintenant))));
  }

  /**
   * Jours restants sur le délai du catalogue ({@link RegleDelais}). Négatif = jours de retard ;
   * {@code null} tant que le délai n'a pas commencé.
   */
  static Field<Integer> joursRestants(Instant maintenant) {
    var dd = DELAI_DEMANDE.as("dd_restants");
    return DSL.field(
        DSL.select(restants(dd, maintenant)).from(dd).where(dd.DEMANDE_ID.eq(DEMANDE.ID)));
  }

  /** Service instructeur du guichet unique (V51) : la CPDM. */
  static final String SERVICE_GUICHET_UNIQUE = "CPDM";

  /** Date du jour à l'heure de Conakry, lue dans la base (même jour que ses fonctions). */
  private static final Field<LocalDate> AUJOURDHUI_BASE =
      DSL.function("fn_aujourdhui_conakry", LocalDate.class);

  private static final DelaiDemande DD_DROITS = DELAI_DEMANDE.as("dd_droits");

  /** Dernier jour pour payer les droits (V57), pour une demande qui les attend. */
  static final Field<LocalDate> DROITS_ECHEANCE =
      DSL.field(
              DSL.select(DD_DROITS.DROITS_ECHEANCE)
                  .from(DD_DROITS)
                  .where(DD_DROITS.DEMANDE_ID.eq(DEMANDE.ID))
                  .and(DEMANDE.STATUT.eq(StatutDemande.decision)))
          .as("droits_echeance");

  /** Jours ouvrables d'ici l'échéance des droits (fonction de la base, calendrier en vigueur). */
  static final Field<Integer> DROITS_JOURS_OUVRABLES =
      DSL.field(
              DSL.select(
                      DSL.function(
                          "fn_jours_ouvrables_entre",
                          Integer.class,
                          AUJOURDHUI_BASE,
                          DD_DROITS.DROITS_ECHEANCE))
                  .from(DD_DROITS)
                  .where(DD_DROITS.DEMANDE_ID.eq(DEMANDE.ID))
                  .and(DD_DROITS.DROITS_ECHEANCE.isNotNull())
                  .and(DEMANDE.STATUT.eq(StatutDemande.decision)))
          .as("droits_jours_ouvrables");

  /**
   * Délai de paiement des droits dépassé (V57, même règle que {@code fn_paiement_droits_depasse}) :
   * droits attendus, échéance passée, aucun paiement des droits en cours ni payé.
   */
  static final Condition PAIEMENT_DROITS_DEPASSE =
      DEMANDE
          .STATUT
          .eq(StatutDemande.decision)
          .and(
              DSL.exists(
                  DSL.selectOne()
                      .from(DD_DROITS)
                      .where(DD_DROITS.DEMANDE_ID.eq(DEMANDE.ID))
                      .and(DD_DROITS.DROITS_ECHEANCE.lt(AUJOURDHUI_BASE))))
          .and(
              DSL.notExists(
                  DSL.selectOne()
                      .from(PAIEMENT)
                      .where(PAIEMENT.DEMANDE_ID.eq(DEMANDE.ID))
                      .and(PAIEMENT.OBJET.eq(ObjetPaiement.DROITS))
                      .and(
                          PAIEMENT.STATUT.in(
                              StatutPaiement.en_attente,
                              StatutPaiement.a_verifier,
                              StatutPaiement.paye))));

  static final String DROITS_DEPASSE_COL = "paiement_droits_depasse";

  private static final DelaiDemande DD_PAUSE = DELAI_DEMANDE.as("dd_pause");

  /** Motif de la pause du délai à ce jour ({@code complement}, {@code droits}) ou {@code null}. */
  static final Field<String> MOTIF_PAUSE =
      DSL.field(
          DSL.select(DD_PAUSE.MOTIF_PAUSE)
              .from(DD_PAUSE)
              .where(DD_PAUSE.DEMANDE_ID.eq(DEMANDE.ID)));

  private static final DelaiDemande DD_DEPART = DELAI_DEMANDE.as("dd_depart");

  /** Le délai a commencé (frais payés, selon le paramétrage). */
  static final Condition DELAI_DEMARRE =
      DSL.exists(
          DSL.selectOne()
              .from(DD_DEPART)
              .where(DD_DEPART.DEMANDE_ID.eq(DEMANDE.ID))
              .and(DD_DEPART.DEPART.isNotNull()));

  /**
   * Proche du dépassement ({@link RegleDelais}) : en cours, ni en retard ni en pause, et il reste
   * au plus le seuil de la règle des délais de la demande ({@code fn_seuil_proche}, V27).
   */
  static Condition conditionProcheDepassement(Instant maintenant) {
    var dd = DELAI_DEMANDE.as("dd_proche");
    return enCoursDepose()
        .and(
            DSL.exists(
                DSL.selectOne()
                    .from(dd)
                    .where(dd.DEMANDE_ID.eq(DEMANDE.ID))
                    .and(dd.MOTIF_PAUSE.isNull())
                    .and(restants(dd, maintenant).between(DSL.val(0), dd.SEUIL_PROCHE))));
  }

  /** Le profil connecté a changé le statut du dossier depuis cet instant (historique en base). */
  static Condition conditionTraiteParMoi(Instant depuis) {
    return DEMANDE
        .STATUT
        .ne(StatutDemande.brouillon)
        // Ensemble calculé une fois (index sur l'auteur, V43), et non une recherche par dossier :
        // la condition sert aussi dans les comptages des indicateurs.
        .and(
            DEMANDE.ID.in(
                DSL.select(HISTORIQUE_STATUT_DEMANDE.DEMANDE_ID)
                    .from(HISTORIQUE_STATUT_DEMANDE)
                    .where(HISTORIQUE_STATUT_DEMANDE.AUTEUR_ID.eq(Routines.fnCurrentUserId()))
                    .and(HISTORIQUE_STATUT_DEMANDE.ANCIEN_STATUT.isNotNull())
                    .and(HISTORIQUE_STATUT_DEMANDE.CREATED_AT.ge(depuis))));
  }

  /** Condition d'une vue : exclusive des autres vues du même profil. */
  static Condition conditionVue(CritereDemandes.Vue v) {
    Condition aTraiter = conditionATraiter(v.aTraiter());
    Condition attente =
        conditionATraiter(
            new RegleATraiter.Filtre(VueDemandes.GROUPES_DEMANDEUR, v.aTraiter().profilCode()));
    Condition actives =
        DEMANDE.STATUT.in(
            VueDemandes.STATUTS_ACTIFS.stream().map(StatutDemande::lookupLiteral).toList());
    return switch (v.vue()) {
      case A_TRAITER -> aTraiter;
      case ATTENTE_DEMANDEUR -> attente.and(DSL.not(aTraiter));
      case EN_COURS ->
          v.interne()
              ? actives.and(DSL.not(aTraiter)).and(DSL.not(attente))
              : actives.and(DSL.not(aTraiter));
      case BROUILLONS -> DEMANDE.STATUT.eq(StatutDemande.brouillon);
      case TERMINEES -> DEMANDE.STATUT.in(StatutDemande.delivree, StatutDemande.archivee);
      case REJETEES -> DEMANDE.STATUT.eq(StatutDemande.rejetee);
    };
  }

  /** Nombre de demandes visibles (RLS) de chaque vue, pour les pastilles de la liste. */
  public Map<VueDemandes, Long> compterVues(
      List<VueDemandes> vues, RegleATraiter.Filtre aTraiter, boolean interne) {
    Map<VueDemandes, Long> nombres = new LinkedHashMap<>();
    for (VueDemandes v : vues) {
      nombres.put(
          v,
          dsl.selectCount()
              .from(DEMANDE)
              .join(TYPE_DOCUMENT)
              .on(TYPE_DOCUMENT.ID.eq(DEMANDE.TYPE_DOCUMENT_ID))
              .where(DEMANDE.DELETED_AT.isNull())
              .and(conditionVue(new CritereDemandes.Vue(v, aTraiter, interne)))
              .fetchOne(0, Long.class));
    }
    return nombres;
  }

  /** Nombre de demandes visibles (RLS) de chaque groupe « à traiter ». */
  public Map<GroupeATraiter, Long> compterATraiter(RegleATraiter.Filtre filtre) {
    Map<GroupeATraiter, Long> nombres = new LinkedHashMap<>();
    for (GroupeATraiter g : filtre.groupes()) {
      nombres.put(
          g,
          dsl.selectCount()
              .from(DEMANDE)
              .join(TYPE_DOCUMENT)
              .on(TYPE_DOCUMENT.ID.eq(DEMANDE.TYPE_DOCUMENT_ID))
              .where(DEMANDE.DELETED_AT.isNull())
              .and(condition(g, filtre.profilCode()))
              .fetchOne(0, Long.class));
    }
    return nombres;
  }

  /** Identifiants des demandes visibles (RLS) d'un groupe « à traiter » du demandeur. */
  public Set<Long> idsATraiter(GroupeATraiter groupe) {
    return dsl.select(DEMANDE.ID)
        .from(DEMANDE)
        .where(DEMANDE.DELETED_AT.isNull())
        .and(condition(groupe, null))
        .fetchSet(DEMANDE.ID);
  }

  /** Nombre de demandes visibles (RLS) par statut. */
  public Map<String, Long> compteursParStatut() {
    Map<String, Long> compteurs = new LinkedHashMap<>();
    dsl.select(DEMANDE.STATUT, DSL.count())
        .from(DEMANDE)
        .where(DEMANDE.DELETED_AT.isNull())
        .groupBy(DEMANDE.STATUT)
        .fetch()
        .forEach(r -> compteurs.put(r.value1().getLiteral(), r.value2().longValue()));
    return compteurs;
  }

  /** Échappe les caractères spéciaux de LIKE (le texte cherché est pris littéralement). */
  private static final String ORIGINE_COMPLEMENT_COL = "origine_complement";

  /** Seuil de ressemblance (pg_trgm) au-delà duquel un mot mal orthographié est retenu. */
  private static final double RESSEMBLANCE_MIN = 0.5;

  /** Longueur minimale d'un mot pour tolérer une faute de frappe (en deçà, trop d'à-peu-près). */
  private static final int LONGUEUR_TOLERANCE = 5;

  /**
   * Recherche tolérante (lot « Listes et recherches ») : chaque mot saisi doit se retrouver, dans
   * n'importe quel ordre, dans le numéro, le code ou le nom du document (français et anglais), le
   * nom du demandeur ou de son organisation ; accents, majuscules et apostrophes ignorés ({@code
   * fn_normaliser}, V23) ; une partie du numéro suffit ; un mot d'au moins 5 lettres mal
   * orthographié est retenu s'il ressemble assez à un mot du dossier (pg_trgm). Les jokers LIKE
   * saisis sont pris littéralement.
   *
   * <p>Seuil de 300 ms sur 50 000 dossiers : chaque source est cherchée à part, le document, le
   * demandeur et l'organisation dans leurs petites tables (sous-requêtes calculées une fois) ; le
   * numéro (lettres majuscules, chiffres et tirets : sa forme de comparaison est sa forme en
   * minuscules) par {@code ILIKE} sur la colonne, sans fonction à chaque ligne. Un mot ne contient
   * pas d'espace : il se retrouve dans une source ou une autre, comme dans leur concaténation.
   */
  static Condition conditionRecherche(String recherche) {
    var u = UTILISATEUR.as("u_recherche");
    var o = ORGANISATION.as("o_recherche");
    var t = TYPE_DOCUMENT.as("t_recherche");
    Field<String> document =
        normaliser(
            DSL.field(
                "concat_ws(' ', {0}, {1}, {2})", String.class, t.CODE, t.LIBELLE_FR, t.LIBELLE_EN));
    Field<String> demandeur = normaliser(DSL.concat(u.PRENOM, DSL.inline(" "), u.NOM));
    Field<String> organisation = normaliser(o.RAISON_SOCIALE);
    Condition c = DSL.trueCondition();
    for (String mot : recherche.strip().split("[\\s’']+")) {
      if (mot.isBlank()) continue;
      // La normalisation ne touche ni à « \ » ni aux jokers : l'échappement reste valable.
      Field<String> motif =
          DSL.field(DSL.select(normaliser(DSL.val("%" + echapperLike(mot) + "%"))));
      // Un numéro se cherche exactement (000009 ne doit pas trouver 000019) : pas de tolérance.
      boolean tolerance =
          mot.length() >= LONGUEUR_TOLERANCE && mot.chars().noneMatch(Character::isDigit);
      Field<String> forme = DSL.field(DSL.select(normaliser(DSL.val(mot))));
      c =
          c.and(
              DEMANDE
                  .TYPE_DOCUMENT_ID
                  .in(DSL.select(t.ID).from(t).where(trouve(document, motif, forme, tolerance)))
                  .or(
                      DEMANDE.DEMANDEUR_ID.in(
                          DSL.select(u.ID)
                              .from(u)
                              .where(trouve(demandeur, motif, forme, tolerance))))
                  .or(
                      DEMANDE.ORGANISATION_ID.in(
                          DSL.select(o.ID)
                              .from(o)
                              .where(trouve(organisation, motif, forme, tolerance))))
                  .or(DEMANDE.NUMERO.likeIgnoreCase(motif, '\\')));
    }
    return c;
  }

  /** Le mot se retrouve dans le texte (forme de comparaison), ou lui ressemble assez (pg_trgm). */
  private static Condition trouve(
      Field<String> texte, Field<String> motif, Field<String> forme, boolean tolerance) {
    Condition c = texte.like(motif, '\\');
    return tolerance
        ? c.or(
            DSL.field("word_similarity({0}, {1})", Double.class, forme, texte).ge(RESSEMBLANCE_MIN))
        : c;
  }

  /** Forme de comparaison d'un texte (minuscules, sans accents), fonction de la base (V23). */
  private static Field<String> normaliser(Field<String> texte) {
    return DSL.function("fn_normaliser", String.class, texte);
  }

  static String echapperLike(String texte) {
    return texte.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
  }

  public Optional<DemandeDetail> lire(long id) {
    return lire(id, null);
  }

  /** La demande, avec l'indication « à traiter par le profil connecté » si le filtre est donné. */
  public Optional<DemandeDetail> lire(long id, RegleATraiter.Filtre moi) {
    return selection(moi)
        .where(DEMANDE.ID.eq(id))
        .and(DEMANDE.DELETED_AT.isNull())
        .fetchOptional(DemandeRepository::detail);
  }

  /**
   * Version de la fiche en vigueur au dépôt de la demande (V18) ; vide pour un brouillon ou une
   * demande invisible (RLS).
   */
  public Optional<Long> versionDocument(long id) {
    return dsl.select(DEMANDE.VERSION_DOCUMENT_ID)
        .from(DEMANDE)
        .where(DEMANDE.ID.eq(id))
        .fetchOptional(DEMANDE.VERSION_DOCUMENT_ID);
  }

  public Optional<Short> prefecture(short id) {
    return dsl.select(PREFECTURE.ID)
        .from(PREFECTURE)
        .where(PREFECTURE.ID.eq(id))
        .fetchOptional(PREFECTURE.ID);
  }

  public Optional<Short> substance(String code) {
    return dsl.select(SUBSTANCE.ID)
        .from(SUBSTANCE)
        .where(SUBSTANCE.CODE.eq(code))
        .fetchOptional(SUBSTANCE.ID);
  }

  /**
   * Frais de dossier (ou attestation, paiement unique) payés : condition de la recevabilité (V8),
   * affichée « Frais payés » à côté du statut. Lecture soumise à la RLS du paiement.
   */
  static final Condition FRAIS_PAYES_COND =
      DSL.exists(
          DSL.selectOne()
              .from(PAIEMENT)
              .where(PAIEMENT.DEMANDE_ID.eq(DEMANDE.ID))
              .and(PAIEMENT.OBJET.in(ObjetPaiement.FRAIS_DOSSIER, ObjetPaiement.ATTESTATION))
              .and(PAIEMENT.STATUT.eq(StatutPaiement.paye)));

  /**
   * Avis requis du dossier, comme {@code fn_avis_requis} (V18) : ceux de la fiche du dépôt, ceux du
   * catalogue pour un brouillon. Corrélé sur les colonnes de la ligne : la fonction relisait la
   * demande (et sa RLS) pour chaque ligne, plusieurs secondes sur 50 000 dossiers.
   */
  static final Field<Short[]> PROFILS_AVIS_REQUIS =
      DSL.coalesce(
          DSL.field(
              DSL.select(VERSION_DOCUMENT.AVIS_PROFILS)
                  .from(VERSION_DOCUMENT)
                  .where(VERSION_DOCUMENT.ID.eq(DEMANDE.VERSION_DOCUMENT_ID))),
          DSL.field(
              DSL.select(
                      DSL.coalesce(
                          DSL.arrayAgg(TYPE_DOCUMENT_AVIS.PROFIL_ID)
                              .orderBy(TYPE_DOCUMENT_AVIS.ORDRE),
                          DSL.field(DSL.raw("'{}'::smallint[]"), SQLDataType.SMALLINT.array())))
                  .from(TYPE_DOCUMENT_AVIS)
                  .where(TYPE_DOCUMENT_AVIS.TYPE_DOCUMENT_ID.eq(DEMANDE.TYPE_DOCUMENT_ID))));

  static final Field<Boolean> FRAIS_PAYES = DSL.field(FRAIS_PAYES_COND).as("frais_payes");

  /**
   * La somme attendue à ce stade est en cours de vérification (US-04.7) : frais (ou attestation)
   * pour une demande déposée, droits pour une demande en décision, payés par un virement déclaré
   * (en attente du relevé bancaire) ou « à vérifier ». Le demandeur n'a rien à payer pour l'instant
   * : la demande sort de « Frais à payer » et « Droits à payer ».
   */
  static final Condition PAIEMENT_EN_VERIFICATION_COND =
      DSL.exists(
          DSL.selectOne()
              .from(PAIEMENT)
              .where(PAIEMENT.DEMANDE_ID.eq(DEMANDE.ID))
              .and(
                  PAIEMENT
                      .MOYEN
                      .eq(MoyenPaiement.VIREMENT)
                      .and(PAIEMENT.STATUT.eq(StatutPaiement.en_attente))
                      .or(PAIEMENT.STATUT.eq(StatutPaiement.a_verifier)))
              .and(
                  DEMANDE
                      .STATUT
                      .eq(StatutDemande.deposee)
                      .and(
                          PAIEMENT.OBJET.in(ObjetPaiement.FRAIS_DOSSIER, ObjetPaiement.ATTESTATION))
                      .or(
                          DEMANDE
                              .STATUT
                              .eq(StatutDemande.decision)
                              .and(PAIEMENT.OBJET.eq(ObjetPaiement.DROITS)))));

  static final Field<Boolean> PAIEMENT_EN_VERIFICATION =
      DSL.field(PAIEMENT_EN_VERIFICATION_COND).as("paiement_en_verification");

  /**
   * Document délivré révoqué depuis (US-06.6) : la demande reste « délivrée » dans le circuit, mais
   * tous les écrans affichent « Document révoqué », comme la liste des documents délivrés.
   */
  static final Condition DOCUMENT_REVOQUE_COND =
      DSL.exists(
          DSL.selectOne()
              .from(DOCUMENT_DELIVRE)
              .where(DOCUMENT_DELIVRE.DEMANDE_ID.eq(DEMANDE.ID))
              .and(DOCUMENT_DELIVRE.STATUT.eq(StatutDocument.non_valide)));

  /**
   * Un avis conforme (Comité technique des titres) est défavorable : seul le rejet motivé reste
   * possible (V51). Lu sous la RLS : profils internes seulement, faux pour le demandeur.
   */
  static final Field<Boolean> AVIS_CONFORME_DEFAVORABLE =
      DSL.field(
              DSL.exists(
                  DSL.selectOne()
                      .from(AVIS_INSTANCE)
                      .join(INSTANCE_AVIS)
                      .on(INSTANCE_AVIS.ID.eq(AVIS_INSTANCE.INSTANCE_ID))
                      .where(AVIS_INSTANCE.DEMANDE_ID.eq(DEMANDE.ID))
                      .and(INSTANCE_AVIS.CONFORME.isTrue())
                      .and(AVIS_INSTANCE.FAVORABLE.isFalse())))
          .as("avis_conforme_defavorable");

  /** Sigle officiel de la fiche du dépôt (L7-Q4), à défaut celui de la fiche en vigueur. */
  static final Field<String> SIGLE =
      DSL.coalesce(
              DSL.field(
                  DSL.select(VERSION_DOCUMENT.SIGLE)
                      .from(VERSION_DOCUMENT)
                      .where(VERSION_DOCUMENT.ID.eq(DEMANDE.VERSION_DOCUMENT_ID))),
              TYPE_DOCUMENT.SIGLE,
              TYPE_DOCUMENT.CODE)
          .as("sigle_document");

  /** Libellé français du document : fiche du dépôt, à défaut fiche en vigueur. */
  static final Field<String> LIBELLE_DOCUMENT =
      DSL.coalesce(
              DSL.field(
                  DSL.select(VERSION_DOCUMENT.LIBELLE_FR)
                      .from(VERSION_DOCUMENT)
                      .where(VERSION_DOCUMENT.ID.eq(DEMANDE.VERSION_DOCUMENT_ID))),
              TYPE_DOCUMENT.LIBELLE_FR)
          .as("libelle_document");

  /** Libellé anglais du document (facultatif) : fiche du dépôt, à défaut fiche en vigueur. */
  static final Field<String> LIBELLE_DOCUMENT_EN =
      DSL.coalesce(
              DSL.field(
                  DSL.select(VERSION_DOCUMENT.LIBELLE_EN)
                      .from(VERSION_DOCUMENT)
                      .where(VERSION_DOCUMENT.ID.eq(DEMANDE.VERSION_DOCUMENT_ID))),
              TYPE_DOCUMENT.LIBELLE_EN)
          .as("libelle_document_en");

  /** La fiche du dépôt demande l'avis d'au moins une instance consultée (V50). */
  static final Field<Boolean> INSTANCES_REQUISES =
      DSL.coalesce(
              DSL.field(
                  DSL.select(DSL.field(DSL.cardinality(VERSION_DOCUMENT.AVIS_INSTANCES).gt(0)))
                      .from(VERSION_DOCUMENT)
                      .where(VERSION_DOCUMENT.ID.eq(DEMANDE.VERSION_DOCUMENT_ID))),
              DSL.inline(false))
          .as("instances_requises");

  /** La fiche du dépôt fait passer le dossier par le parapheur du Secrétaire général (V50). */
  static final Field<Boolean> VISA_REQUIS =
      DSL.coalesce(
              DSL.field(
                  DSL.select(VERSION_DOCUMENT.VISA_SECRETAIRE_GENERAL)
                      .from(VERSION_DOCUMENT)
                      .where(VERSION_DOCUMENT.ID.eq(DEMANDE.VERSION_DOCUMENT_ID))),
              DSL.inline(false))
          .as("visa_requis");

  /** Demande qui attend la décision du signataire (statut ; avis techniques : V13). */
  static final Condition ATTEND_DECISION_STATUT =
      DEMANDE.STATUT.in(StatutDemande.recevable, StatutDemande.avis_rendu);

  /**
   * Avis d'une instance requise par la fiche du dépôt encore attendu (V51). Écrit en sous-requête
   * (et non par {@code fn_avis_instances_manquants}) pour que les comptages « À traiter » restent
   * sous 800 ms sur un volume réel.
   */
  static final Condition AVIS_INSTANCE_MANQUANT =
      DSL.condition(
          "exists (select 1 from {0} v, unnest(v.avis_instances) as r(instance_id)"
              + " where v.id = {1} and not exists (select 1 from {2} a"
              + " where a.demande_id = {3} and a.instance_id = r.instance_id))",
          VERSION_DOCUMENT, DEMANDE.VERSION_DOCUMENT_ID, AVIS_INSTANCE, DEMANDE.ID);

  /** La fiche du dépôt fait passer le dossier par le parapheur du Secrétaire général (V50). */
  static final Condition VISA_REQUIS_FICHE =
      DSL.exists(
          DSL.selectOne()
              .from(VERSION_DOCUMENT)
              .where(VERSION_DOCUMENT.ID.eq(DEMANDE.VERSION_DOCUMENT_ID))
              .and(VERSION_DOCUMENT.VISA_SECRETAIRE_GENERAL.isTrue()));

  /** Dossier transmis au signataire par le Secrétaire général (dernière action possible). */
  static final Condition VISA_TRANSMIS =
      DSL.exists(
          DSL.selectOne()
              .from(VISA_SECRETAIRE_GENERAL)
              .where(VISA_SECRETAIRE_GENERAL.DEMANDE_ID.eq(DEMANDE.ID))
              .and(VISA_SECRETAIRE_GENERAL.ACTION.eq("transmise")));

  /** Dernière action du parapheur : renvoi au service instructeur, pas encore présenté. */
  static final Condition RENVOI_EN_COURS =
      DSL.condition(
          "exists (select 1 from {0} x where x.demande_id = {1} and x.action = 'renvoyee'"
              + " and not exists (select 1 from {0} y where y.demande_id = {1} and y.id > x.id))",
          VISA_SECRETAIRE_GENERAL, DEMANDE.ID);

  /**
   * Étape du circuit en cours d'une demande qui attend la décision ({@code avis-instances}, {@code
   * visa} ou {@code null} : V51), calculée seulement pour ces statuts ; {@code decret} pour un
   * titre présidentiel décidé avant V55, décret à enregistrer (V56).
   */
  static final Field<String> CIRCUIT_EN_COURS_BRUT =
      DSL.when(ATTEND_DECISION_STATUT, Routines.fnCircuitEtapeEnCours(DEMANDE.ID))
          .when(
              DEMANDE
                  .STATUT
                  .in(StatutDemande.decision, StatutDemande.droits_payes)
                  .and(DSL.condition(Routines.fnDecretARegulariser(DEMANDE.ID))),
              DSL.inline("decret"));

  static final Field<String> CIRCUIT_EN_COURS = CIRCUIT_EN_COURS_BRUT.as("circuit_en_cours");

  /**
   * Demande qui attend la décision du signataire : « avis rendu », ou « recevable » sans avis
   * technique requis (même règle que {@code fn_attend_decision}, V51).
   */
  static final Condition ATTEND_DECISION =
      DEMANDE
          .STATUT
          .eq(StatutDemande.avis_rendu)
          .or(
              DEMANDE
                  .STATUT
                  .eq(StatutDemande.recevable)
                  .and(DSL.cardinality(PROFILS_AVIS_REQUIS).eq(0)));

  /**
   * Titre attribué par décret présidentiel : le signataire de la fiche du dépôt est le Président de
   * la République (même règle que {@code fn_decret_requis}, V55). Écrit en sous-requête : la
   * fonction, appelée ligne à ligne, coûte plusieurs secondes sur un volume réel (MesuresApiTest).
   */
  static final Condition DECRET_REQUIS =
      DSL.condition(
          "exists (select 1 from {0} td left join {1} v on v.id = {2}"
              + " join {3} ts on ts.libelle = fn_titre_officiel(coalesce(v.signe_par, td.signe_par))"
              + " where td.id = {4} and ts.decret_presidentiel)",
          TYPE_DOCUMENT,
          VERSION_DOCUMENT,
          DEMANDE.VERSION_DOCUMENT_ID,
          TITRE_SIGNATAIRE,
          DEMANDE.TYPE_DOCUMENT_ID);

  static final Field<Boolean> DECRET_REQUIS_CHAMP = DSL.field(DECRET_REQUIS).as("decret_requis");

  /** Délibération du Conseil des ministres enregistrée (V55). */
  static final Condition CONSEIL_ENREGISTRE =
      DSL.exists(
          DSL.selectOne()
              .from(ACTE_PRESIDENTIEL)
              .where(ACTE_PRESIDENTIEL.DEMANDE_ID.eq(DEMANDE.ID))
              .and(ACTE_PRESIDENTIEL.NATURE.eq("conseil_ministres")));

  /** Décret présidentiel enregistré (V55) : la notice peut être délivrée. */
  static final Condition DECRET_ENREGISTRE =
      DSL.exists(
          DSL.selectOne()
              .from(ACTE_PRESIDENTIEL)
              .where(ACTE_PRESIDENTIEL.DEMANDE_ID.eq(DEMANDE.ID))
              .and(ACTE_PRESIDENTIEL.NATURE.eq("decret")));

  /**
   * Titre décidé avant V55, sans décret ni document délivré : décret à enregistrer (même règle que
   * {@code fn_decret_a_regulariser}, V56). Écrit en sous-requêtes pour les comptages, comme {@link
   * #AVIS_INSTANCE_MANQUANT} : la fonction coûtait environ 25 s par comptage sur 48 000 dossiers.
   */
  static final Condition DECRET_A_REGULARISER =
      DEMANDE
          .STATUT
          .in(StatutDemande.decision, StatutDemande.droits_payes)
          .and(DECRET_REQUIS)
          .and(DSL.not(DECRET_ENREGISTRE))
          .and(
              DSL.notExists(
                  DSL.selectOne()
                      .from(DOCUMENT_DELIVRE)
                      .where(DOCUMENT_DELIVRE.DEMANDE_ID.eq(DEMANDE.ID))));

  /**
   * Prête pour la décision : décision attendue, avis des instances enregistrés et, s'il est requis,
   * dossier transmis par le Secrétaire général (même règle que {@code fn_files_demande}, V55).
   */
  static final Condition PRET_POUR_DECISION =
      ATTEND_DECISION
          .and(DSL.not(AVIS_INSTANCE_MANQUANT))
          .and(DSL.not(VISA_REQUIS_FICHE).or(VISA_TRANSMIS));

  /** La fiche du dépôt demande des avis techniques (V18, {@code fn_avis_requis}). */
  static final Field<Boolean> AVIS_REQUIS =
      DSL.field(DSL.cardinality(PROFILS_AVIS_REQUIS).gt(0)).as("avis_requis");

  static final Field<Boolean> DOCUMENT_REVOQUE =
      DSL.field(DOCUMENT_REVOQUE_COND).as("document_revoque");

  /** Dernier changement de statut (historique tenu par la base). */
  private static final Field<java.time.Instant> DERNIER_CHANGEMENT_STATUT =
      DSL.field(
          DSL.select(DSL.max(HISTORIQUE_STATUT_DEMANDE.CREATED_AT))
              .from(HISTORIQUE_STATUT_DEMANDE)
              .where(HISTORIQUE_STATUT_DEMANDE.DEMANDE_ID.eq(DEMANDE.ID)));

  /** Paiement des frais (ou de l'attestation) : date du paiement payé le plus récent. */
  private static final Field<java.time.Instant> FRAIS_PAYES_LE =
      DSL.field(
          DSL.select(DSL.max(PAIEMENT.DATE_PAIEMENT))
              .from(PAIEMENT)
              .where(PAIEMENT.DEMANDE_ID.eq(DEMANDE.ID))
              .and(PAIEMENT.OBJET.in(ObjetPaiement.FRAIS_DOSSIER, ObjetPaiement.ATTESTATION))
              .and(PAIEMENT.STATUT.eq(StatutPaiement.paye)));

  /**
   * Entrée dans l'étape actuelle (US-07.6) : dernier changement de statut, ou paiement des frais
   * d'une demande déposée — le statut ne change pas, mais la demande passe de « Paiement des frais
   * » au contrôle du guichet (frise, file « À examiner »). Le temps d'attente repart donc à chaque
   * changement d'étape.
   */
  static final Field<java.time.Instant> ETAPE_DEPUIS_BRUT =
      DSL.greatest(
          DERNIER_CHANGEMENT_STATUT,
          DSL.when(DEMANDE.STATUT.eq(StatutDemande.deposee), FRAIS_PAYES_LE));

  static final Field<java.time.Instant> ETAPE_DEPUIS = ETAPE_DEPUIS_BRUT.as("etape_depuis");

  /** Passages du dossier à l'étape actuelle (V11), lus sous la RLS : toujours 0 pour un usager. */
  static final Field<Integer> PASSAGES_BRUT =
      DSL.field(
          DSL.selectCount()
              .from(PASSAGE_DOSSIER)
              .where(PASSAGE_DOSSIER.DEMANDE_ID.eq(DEMANDE.ID))
              .and(PASSAGE_DOSSIER.CREATED_AT.ge(ETAPE_DEPUIS_BRUT)));

  static final Field<Integer> PASSAGES = PASSAGES_BRUT.as("passages");

  /** Dossier « Bloqué » : en cours et passé au moins 3 fois à l'étape actuelle. */
  static final Condition CONDITION_BLOQUE =
      DEMANDE
          .STATUT
          .in(VueDemandes.STATUTS_ACTIFS.stream().map(StatutDemande::lookupLiteral).toList())
          .and(PASSAGES_BRUT.ge(Passage.SEUIL_BLOCAGE));

  /** Colonne calculée : la demande est « à traiter » par le profil connecté. */
  static final String A_TRAITER_PAR_MOI = "a_traiter_par_moi";

  /** L'avis technique du profil connecté est attendu (« Avis à rendre », US-05.3). */
  static final String AVIS_A_RENDRE_PAR_MOI = "avis_a_rendre_par_moi";

  /** Colonne calculée : la demande est en retard sur le délai du catalogue, à ce jour. */
  static final String EN_RETARD = "en_retard";

  static final String JOURS_RESTANTS = "jours_restants";

  static final String PROCHE = "proche_depassement";

  static final String MOTIF_PAUSE_COL = "motif_pause";

  static final String DELAI_DEMARRE_COL = "delai_demarre";

  SelectOnConditionStep<? extends Record> selection(RegleATraiter.Filtre moi) {
    Field<Boolean> aTraiterParMoi =
        DSL.field(moi == null ? DSL.falseCondition() : conditionATraiter(moi))
            .as(A_TRAITER_PAR_MOI);
    // Distingue l'avis technique à rendre de l'avis des instances que le guichet enregistre.
    Field<Boolean> avisARendreParMoi =
        DSL.field(
                moi == null || !moi.groupes().contains(GroupeATraiter.AVIS_A_RENDRE)
                    ? DSL.falseCondition()
                    : condition(GroupeATraiter.AVIS_A_RENDRE, moi.profilCode()))
            .as(AVIS_A_RENDRE_PAR_MOI);
    Instant maintenant = Instant.now();
    Field<Boolean> enRetard = DSL.field(conditionEnRetard(maintenant)).as(EN_RETARD);
    Field<Integer> joursRestants =
        DSL.when(enCoursDepose(), joursRestants(maintenant)).as(JOURS_RESTANTS);
    Field<Boolean> proche = DSL.field(conditionProcheDepassement(maintenant)).as(PROCHE);
    Field<String> motifPause = DSL.when(enCoursDepose(), MOTIF_PAUSE).as(MOTIF_PAUSE_COL);
    Field<Boolean> demarre = DSL.field(DELAI_DEMARRE).as(DELAI_DEMARRE_COL);
    // Étape d'où vient le complément en cours (contrôle ou instruction) : avancement de la frise.
    Field<String> origine =
        DSL.field(
                DSL.select(COMPLEMENT.STATUT_ORIGINE.cast(String.class))
                    .from(COMPLEMENT)
                    .where(COMPLEMENT.DEMANDE_ID.eq(DEMANDE.ID))
                    .and(COMPLEMENT.REPONDU_LE.isNull())
                    .and(COMPLEMENT.CLOS_LE.isNull())
                    .limit(1))
            .as(ORIGINE_COMPLEMENT_COL);
    return dsl.select(
            DEMANDE.ID,
            DEMANDE.NUMERO,
            DEMANDE.STATUT,
            DEMANDE.SUPERFICIE_HA,
            DEMANDE.CREATED_AT,
            DEMANDE.DATE_DEPOT,
            DEMANDE.MOTIF_REJET,
            TYPE_DOCUMENT.CODE,
            SIGLE,
            LIBELLE_DOCUMENT,
            LIBELLE_DOCUMENT_EN,
            UTILISATEUR.ID,
            UTILISATEUR.PRENOM,
            UTILISATEUR.NOM,
            UTILISATEUR.EMAIL,
            ORGANISATION.RAISON_SOCIALE,
            PREFECTURE.ID,
            PREFECTURE.NOM,
            SUBSTANCE.CODE,
            SUBSTANCE.LIBELLE_FR,
            FRAIS_PAYES,
            PAIEMENT_EN_VERIFICATION,
            DOCUMENT_REVOQUE,
            ETAPE_DEPUIS,
            PASSAGES,
            aTraiterParMoi,
            avisARendreParMoi,
            enRetard,
            joursRestants,
            proche,
            motifPause,
            demarre,
            origine,
            AVIS_REQUIS,
            INSTANCES_REQUISES,
            VISA_REQUIS,
            DECRET_REQUIS_CHAMP,
            CIRCUIT_EN_COURS,
            AVIS_CONFORME_DEFAVORABLE,
            DROITS_ECHEANCE,
            DROITS_JOURS_OUVRABLES,
            DSL.field(PAIEMENT_DROITS_DEPASSE).as(DROITS_DEPASSE_COL))
        .from(DEMANDE)
        .join(TYPE_DOCUMENT)
        .on(TYPE_DOCUMENT.ID.eq(DEMANDE.TYPE_DOCUMENT_ID))
        .join(UTILISATEUR)
        .on(UTILISATEUR.ID.eq(DEMANDE.DEMANDEUR_ID))
        .leftJoin(ORGANISATION)
        .on(ORGANISATION.ID.eq(DEMANDE.ORGANISATION_ID))
        .leftJoin(PREFECTURE)
        .on(PREFECTURE.ID.eq(DEMANDE.PREFECTURE_ID))
        .leftJoin(SUBSTANCE)
        .on(SUBSTANCE.ID.eq(DEMANDE.SUBSTANCE_ID));
  }

  static DemandeDetail detail(Record r) {
    return new DemandeDetail(
        r.get(DEMANDE.ID),
        r.get(DEMANDE.NUMERO),
        r.get(DEMANDE.STATUT).getLiteral(),
        r.get(TYPE_DOCUMENT.CODE),
        r.get(SIGLE),
        r.get(LIBELLE_DOCUMENT),
        r.get(LIBELLE_DOCUMENT_EN),
        new DemandeDetail.Demandeur(
            r.get(UTILISATEUR.ID),
            r.get(UTILISATEUR.PRENOM),
            r.get(UTILISATEUR.NOM),
            r.get(UTILISATEUR.EMAIL),
            r.get(ORGANISATION.RAISON_SOCIALE)),
        r.get(PREFECTURE.ID),
        r.get(PREFECTURE.NOM),
        r.get(SUBSTANCE.CODE),
        r.get(SUBSTANCE.LIBELLE_FR),
        r.get(DEMANDE.SUPERFICIE_HA),
        r.get(DEMANDE.CREATED_AT),
        r.get(DEMANDE.DATE_DEPOT),
        Boolean.TRUE.equals(r.get(FRAIS_PAYES)),
        Boolean.TRUE.equals(r.get(PAIEMENT_EN_VERIFICATION)),
        r.get(DEMANDE.MOTIF_REJET),
        r.get(ETAPE_DEPUIS) == null ? r.get(DEMANDE.CREATED_AT) : r.get(ETAPE_DEPUIS),
        Boolean.TRUE.equals(r.get(A_TRAITER_PAR_MOI, Boolean.class)),
        passages(r),
        passages(r) >= Passage.SEUIL_BLOCAGE
            && VueDemandes.STATUTS_ACTIFS.contains(r.get(DEMANDE.STATUT).getLiteral()),
        Boolean.TRUE.equals(r.get(EN_RETARD, Boolean.class)),
        r.get(JOURS_RESTANTS, Integer.class),
        Boolean.TRUE.equals(r.get(PROCHE, Boolean.class)),
        r.get(MOTIF_PAUSE_COL, String.class) != null,
        r.get(MOTIF_PAUSE_COL, String.class),
        Boolean.TRUE.equals(r.get(DELAI_DEMARRE_COL, Boolean.class)),
        r.get(ORIGINE_COMPLEMENT_COL, String.class),
        Boolean.TRUE.equals(r.get(AVIS_REQUIS)),
        Boolean.TRUE.equals(r.get(DOCUMENT_REVOQUE)),
        circuit(r),
        Boolean.TRUE.equals(r.get(AVIS_CONFORME_DEFAVORABLE)),
        Boolean.TRUE.equals(r.get(AVIS_A_RENDRE_PAR_MOI, Boolean.class)),
        delaiDroits(r),
        null);
  }

  /** Délai de paiement des droits lu avec la demande (V57), {@code null} sans délai. */
  static DemandeDetail.DelaiDroits delaiDroits(Record r) {
    LocalDate echeance = r.get(DROITS_ECHEANCE);
    Integer jours = r.get(DROITS_JOURS_OUVRABLES);
    return echeance == null || jours == null
        ? null
        : new DemandeDetail.DelaiDroits(
            echeance, jours, Boolean.TRUE.equals(r.get(DROITS_DEPASSE_COL, Boolean.class)));
  }

  /** Circuit du décret lu avec la demande (dates : seulement dans la frise de suivi). */
  static RegleSuivi.Circuit circuit(Record r) {
    return new RegleSuivi.Circuit(
        Boolean.TRUE.equals(r.get(INSTANCES_REQUISES)),
        Boolean.TRUE.equals(r.get(VISA_REQUIS)),
        r.get(CIRCUIT_EN_COURS),
        null,
        null,
        Boolean.TRUE.equals(r.get(DECRET_REQUIS_CHAMP)),
        null);
  }

  /** Le profil est celui des agents d'un service instructeur (CPDM, DNM ; V51). */
  public boolean estProfilServiceInstructeur(String profilCode) {
    return dsl.fetchExists(
        DSL.selectOne()
            .from(SERVICE_INSTRUCTEUR)
            .join(PROFIL)
            .on(PROFIL.ID.eq(SERVICE_INSTRUCTEUR.PROFIL_ID))
            .where(PROFIL.CODE.eq(profilCode)));
  }

  /**
   * Le profil est celui du guichet unique (service instructeur CPDM, V51) : il enregistre les
   * dépôts au nom du Secrétariat central et décide du rejet des dossiers dont les droits ne sont
   * pas payés dans le délai (V57, L7-Q10, L7-SC).
   */
  public boolean estProfilGuichetUnique(String profilCode) {
    return dsl.fetchExists(
        DSL.selectOne()
            .from(SERVICE_INSTRUCTEUR)
            .join(PROFIL)
            .on(PROFIL.ID.eq(SERVICE_INSTRUCTEUR.PROFIL_ID))
            .where(PROFIL.CODE.eq(profilCode))
            .and(SERVICE_INSTRUCTEUR.CODE.eq(SERVICE_GUICHET_UNIQUE)));
  }

  /**
   * Le profil porte un signataire dont les titres sont attribués par décret présidentiel (CPDM pour
   * le Président de la République, V55) : il enregistre le Conseil des ministres, le décret et
   * délivre la notice.
   */
  public boolean portePresidentiel(String profilCode) {
    return dsl.fetchExists(
        DSL.selectOne()
            .from(TITRE_SIGNATAIRE)
            .join(PROFIL)
            .on(PROFIL.ID.eq(TITRE_SIGNATAIRE.PROFIL_ID))
            .where(PROFIL.CODE.eq(profilCode))
            .and(TITRE_SIGNATAIRE.DECRET_PRESIDENTIEL.isTrue()));
  }

  private static int passages(Record r) {
    Integer n = r.get(PASSAGES);
    return n == null ? 0 : n;
  }
}
