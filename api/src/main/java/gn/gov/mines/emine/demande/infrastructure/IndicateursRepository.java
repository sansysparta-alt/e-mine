package gn.gov.mines.emine.demande.infrastructure;

import static gn.gov.mines.emine.shared.jooq.Tables.DELAI_DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.HISTORIQUE_STATUT_DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.PAIEMENT;
import static gn.gov.mines.emine.shared.jooq.Tables.TYPE_DOCUMENT;
import static gn.gov.mines.emine.shared.jooq.Tables.VERSION_REGLE_DELAI;

import gn.gov.mines.emine.demande.domaine.ActiviteMensuelle;
import gn.gov.mines.emine.demande.domaine.Indicateurs;
import gn.gov.mines.emine.demande.domaine.Periode;
import gn.gov.mines.emine.demande.domaine.RegleDelais;
import gn.gov.mines.emine.shared.jooq.enums.StatutDemande;
import gn.gov.mines.emine.shared.jooq.enums.StatutPaiement;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.jooq.Condition;
import org.jooq.DSLContext;
import org.jooq.Field;
import org.jooq.Record;
import org.jooq.impl.DSL;
import org.springframework.stereotype.Repository;

/**
 * Indicateurs du tableau de bord (correctifs ergonomie), calculés par la base sur les demandes et
 * paiements visibles (RLS). Toujours appelé dans une transaction.
 */
@Repository
public class IndicateursRepository {

  /**
   * Date de délivrance : passage au statut « délivrée », tenu dans l'état du délai du dossier
   * ({@code delai_demande}, V43 ; une lecture par clé au lieu d'un parcours de l'historique).
   */
  private static final Field<Instant> DELIVREE_LE =
      DSL.field(
          DSL.select(DELAI_DEMANDE.as("dd_delivree").DELIVREE_LE)
              .from(DELAI_DEMANDE.as("dd_delivree"))
              .where(DELAI_DEMANDE.as("dd_delivree").DEMANDE_ID.eq(DEMANDE.ID)));

  private final DSLContext dsl;

  public IndicateursRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  public Indicateurs calculer(Periode periode, Instant maintenant) {
    Instant debut = periode.debut(maintenant);
    // Un seul parcours des dossiers visibles (RLS) : chaque indicateur est un comptage filtré par
    // document, avec les conditions des listes filtrées ; les totaux en sont les sommes (lot 7 :
    // treize parcours de 50 000 dossiers auparavant).
    // Règle unique des délais (RegleDelais) : jours de traitement à la délivrance, jour de départ
    // non compté (V57), pauses déduites ; « dans le délai » = jours de traitement ≤ délai du
    // catalogue. Figés à la délivrance dans l'état du délai tenu par la base (delai_demande, V43).
    // Délai moyen : un document délivré le jour même a pris une journée (1 jour, jamais 0).
    Field<Integer> joursTraitement = DELAI_DEMANDE.JOURS_FIGES;
    Field<Integer> joursMoyenne = DSL.greatest(DSL.inline(1), DELAI_DEMANDE.JOURS_FIGES);
    Condition delivreePeriode =
        DEMANDE.STATUT.eq(StatutDemande.delivree).and(DELAI_DEMANDE.DELIVREE_LE.ge(debut));
    Field<Integer> enCours =
        DSL.count().filterWhere(DEMANDE.STATUT.in(DemandeRepository.STATUTS_EN_COURS));
    Field<Integer> enRetard =
        DSL.count().filterWhere(DemandeRepository.conditionEnRetard(maintenant));
    Field<Integer> delivrees = DSL.count().filterWhere(delivreePeriode);
    Field<Integer> dansLeDelai =
        DSL.count()
            .filterWhere(
                delivreePeriode.and(joursTraitement.le(DEMANDE.DELAI_JOURS.cast(Integer.class))));
    Field<BigDecimal> sommeJours = DSL.sum(joursMoyenne).filterWhere(delivreePeriode);
    Field<Integer> joursConnus = DSL.count(joursTraitement).filterWhere(delivreePeriode);
    // Rejets de la période : affichés à part, hors du pourcentage « dans le délai ».
    Field<Integer> rejetees =
        DSL.count()
            .filterWhere(
                DEMANDE
                    .STATUT
                    .in(StatutDemande.rejetee, StatutDemande.archivee)
                    .and(passeAuStatutDepuis(StatutDemande.rejetee, debut)));
    Field<Integer> proches =
        DSL.count().filterWhere(DemandeRepository.conditionProcheDepassement(maintenant));
    Field<Integer> complements =
        DSL.count().filterWhere(DEMANDE.STATUT.eq(StatutDemande.complement_requis));
    Field<Integer> fraisAttendus =
        DSL.count()
            .filterWhere(
                DEMANDE
                    .STATUT
                    .eq(StatutDemande.deposee)
                    .and(DSL.not(DemandeRepository.FRAIS_PAYES_COND)));
    Field<Integer> bloques = DSL.count().filterWhere(DemandeRepository.CONDITION_BLOQUE);
    Field<Integer> traitesParMoi =
        DSL.count()
            .filterWhere(DemandeRepository.conditionTraiteParMoi(Periode.debutDuJour(maintenant)));

    Map<Short, Record> parDocument = new HashMap<>();
    dsl.select(
            DEMANDE.TYPE_DOCUMENT_ID,
            enCours,
            enRetard,
            delivrees,
            dansLeDelai,
            sommeJours,
            joursConnus,
            rejetees,
            proches,
            complements,
            fraisAttendus,
            bloques,
            traitesParMoi)
        // Regroupé par identifiant, sans jointure au catalogue (code lu ci-dessous) : la RLS fausse
        // l'estimation du nombre de lignes et la jointure devenait une boucle sur tout le
        // catalogue.
        .from(DEMANDE)
        .leftJoin(DELAI_DEMANDE)
        .on(DELAI_DEMANDE.DEMANDE_ID.eq(DEMANDE.ID))
        .where(DEMANDE.DELETED_AT.isNull())
        .groupBy(DEMANDE.TYPE_DOCUMENT_ID)
        .fetch()
        .forEach(r -> parDocument.put(r.value1(), r));

    Map<String, Long> encaissements = new HashMap<>();
    dsl.select(TYPE_DOCUMENT.CODE, DSL.sum(PAIEMENT.MONTANT_RECU_GNF))
        .from(PAIEMENT)
        .join(DEMANDE)
        .on(DEMANDE.ID.eq(PAIEMENT.DEMANDE_ID))
        .join(TYPE_DOCUMENT)
        .on(TYPE_DOCUMENT.ID.eq(DEMANDE.TYPE_DOCUMENT_ID))
        .where(PAIEMENT.STATUT.eq(StatutPaiement.paye))
        // Un complément payé n'est pas une recette de plus : le paiement initial porte le total.
        .and(PAIEMENT.COMPLEMENT_DE.isNull())
        .and(PAIEMENT.DATE_PAIEMENT.ge(debut))
        .groupBy(TYPE_DOCUMENT.CODE)
        .fetch()
        .forEach(
            r -> encaissements.put(r.value1(), r.value2() == null ? 0L : r.value2().longValue()));

    List<Indicateurs.ParDocument> lignes = new ArrayList<>();
    for (var td :
        dsl.select(TYPE_DOCUMENT.CODE, TYPE_DOCUMENT.DELAI_JOURS, TYPE_DOCUMENT.ID)
            .from(TYPE_DOCUMENT)
            .orderBy(TYPE_DOCUMENT.ID)
            .fetch()) {
      String code = td.value1();
      Record r = parDocument.get(td.value3());
      Indicateurs.ParDocument ligne =
          new Indicateurs.ParDocument(
              code,
              nombre(r, enCours),
              nombre(r, enRetard),
              td.value2(),
              nombre(r, delivrees),
              nombre(r, dansLeDelai),
              nombre(r, rejetees),
              moyenne(r == null ? null : r.get(sommeJours), nombre(r, joursConnus)),
              encaissements.getOrDefault(code, 0L));
      if (ligne.enCours()
              + ligne.enRetard()
              + ligne.delivrees()
              + ligne.rejetees()
              + ligne.encaissementsGnf()
          > 0) {
        lignes.add(ligne);
      }
    }

    BigDecimal totalJours =
        parDocument.values().stream()
            .map(r -> r.get(sommeJours))
            .filter(java.util.Objects::nonNull)
            .reduce(BigDecimal.ZERO, BigDecimal::add);
    return new Indicateurs(
        periode,
        debut,
        maintenant,
        total(parDocument, enRetard),
        total(parDocument, proches),
        total(parDocument, complements),
        total(parDocument, fraisAttendus),
        total(parDocument, bloques),
        total(parDocument, traitesParMoi),
        total(parDocument, delivrees),
        total(parDocument, dansLeDelai),
        total(parDocument, rejetees),
        moyenne(totalJours, total(parDocument, joursConnus)),
        somme(encaissements),
        lignes,
        parametresDelai());
  }

  private static long nombre(Record r, Field<Integer> f) {
    return r == null ? 0L : r.get(f).longValue();
  }

  private static long total(Map<Short, Record> parDocument, Field<Integer> f) {
    return parDocument.values().stream().mapToLong(r -> nombre(r, f)).sum();
  }

  /**
   * Moyenne arrondie à un chiffre après la virgule (comme {@code avg} puis {@link #arrondi}), ou
   * {@code null} sans valeur. Dix décimales avant l'arrondi suffisent : pour n dossiers, une
   * moyenne qui n'est pas une demi-unité exacte en est éloignée d'au moins 1/(20 n).
   */
  private static Double moyenne(BigDecimal somme, long nombre) {
    return somme == null || nombre == 0
        ? null
        : arrondi(somme.divide(BigDecimal.valueOf(nombre), 10, RoundingMode.HALF_UP));
  }

  /**
   * Activité des {@link ActiviteMensuelle#NOMBRE_MOIS} derniers mois, mois en cours compris, du
   * plus ancien au plus récent ; un mois sans activité vaut zéro.
   */
  public List<ActiviteMensuelle> evolutionMensuelle(Instant maintenant) {
    YearMonth courant = YearMonth.from(maintenant.atZone(Periode.FUSEAU));
    YearMonth premier = courant.minusMonths(ActiviteMensuelle.NOMBRE_MOIS - 1L);
    Instant debut = premier.atDay(1).atStartOfDay(Periode.FUSEAU).toInstant();
    Condition visible = DEMANDE.DELETED_AT.isNull();

    Map<LocalDate, Long> deposees =
        parMois(DEMANDE.DATE_DEPOT, visible.and(DEMANDE.DATE_DEPOT.ge(debut)));
    Map<LocalDate, Long> delivrees =
        parMois(
            DELIVREE_LE,
            visible.and(DEMANDE.STATUT.eq(StatutDemande.delivree)).and(DELIVREE_LE.ge(debut)));
    Map<LocalDate, Long> encaissements = new HashMap<>();
    Field<LocalDate> moisPaiement = mois(PAIEMENT.DATE_PAIEMENT);
    dsl.select(moisPaiement, DSL.sum(PAIEMENT.MONTANT_RECU_GNF))
        .from(PAIEMENT)
        .join(DEMANDE)
        .on(DEMANDE.ID.eq(PAIEMENT.DEMANDE_ID))
        .where(PAIEMENT.STATUT.eq(StatutPaiement.paye))
        // Même règle que la carte « Encaissements » : le complément n'est pas une recette de plus.
        .and(PAIEMENT.COMPLEMENT_DE.isNull())
        .and(PAIEMENT.DATE_PAIEMENT.ge(debut))
        // Groupé par position : le mois est une expression avec paramètres.
        .groupBy(DSL.inline(1))
        .fetch()
        .forEach(
            r -> encaissements.put(r.value1(), r.value2() == null ? 0L : r.value2().longValue()));

    List<ActiviteMensuelle> mois = new ArrayList<>();
    for (YearMonth m = premier; !m.isAfter(courant); m = m.plusMonths(1)) {
      LocalDate jour = m.atDay(1);
      mois.add(
          new ActiviteMensuelle(
              jour,
              deposees.getOrDefault(jour, 0L),
              delivrees.getOrDefault(jour, 0L),
              encaissements.getOrDefault(jour, 0L)));
    }
    return mois;
  }

  /** Premier jour du mois de l'instant, à l'heure de Conakry. */
  private static Field<LocalDate> mois(Field<Instant> instant) {
    return DSL.field(
        "date_trunc('month', {0} AT TIME ZONE 'Africa/Conakry')::date", LocalDate.class, instant);
  }

  private Map<LocalDate, Long> parMois(Field<Instant> instant, Condition condition) {
    Field<LocalDate> mois = mois(instant);
    Map<LocalDate, Long> nombres = new HashMap<>();
    dsl.select(mois, DSL.count())
        .from(DEMANDE)
        .where(condition)
        // Groupé par position : le mois est une expression avec paramètres (sous-requête).
        .groupBy(DSL.inline(1))
        .fetch()
        .forEach(r -> nombres.put(r.value1(), r.value2().longValue()));
    return nombres;
  }

  /** Règle des délais en vigueur aujourd'hui (V27 : version approuvée dont la date est arrivée). */
  public RegleDelais.Parametres parametresDelai() {
    return ParametresDelaiRepository.parametres(
        dsl.selectFrom(VERSION_REGLE_DELAI)
            .where(VERSION_REGLE_DELAI.VERSION.eq(ParametresDelaiRepository.EN_VIGUEUR))
            .fetchSingle());
  }

  /**
   * La demande est passée au statut donné depuis cet instant (historique tenu par la base) : même
   * résultat que « dernier passage ≥ instant », en semi-jointure.
   */
  private static Condition passeAuStatutDepuis(StatutDemande statut, Instant depuis) {
    return DSL.exists(
        DSL.selectOne()
            .from(HISTORIQUE_STATUT_DEMANDE)
            .where(HISTORIQUE_STATUT_DEMANDE.DEMANDE_ID.eq(DEMANDE.ID))
            .and(HISTORIQUE_STATUT_DEMANDE.NOUVEAU_STATUT.eq(statut))
            .and(HISTORIQUE_STATUT_DEMANDE.CREATED_AT.ge(depuis)));
  }

  private static long somme(Map<String, Long> nombres) {
    return nombres.values().stream().mapToLong(Long::longValue).sum();
  }

  /** Moyenne arrondie à un chiffre après la virgule, ou {@code null}. */
  private static Double arrondi(BigDecimal valeur) {
    return valeur == null ? null : valeur.setScale(1, RoundingMode.HALF_UP).doubleValue();
  }
}
