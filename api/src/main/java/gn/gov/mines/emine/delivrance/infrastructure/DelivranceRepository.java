package gn.gov.mines.emine.delivrance.infrastructure;

import static gn.gov.mines.emine.shared.jooq.Tables.ACTE_PRESIDENTIEL;
import static gn.gov.mines.emine.shared.jooq.Tables.AVIS_DECISION;
import static gn.gov.mines.emine.shared.jooq.Tables.DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.DOCUMENT_DELIVRE;
import static gn.gov.mines.emine.shared.jooq.Tables.PIECE_JOINTE;
import static gn.gov.mines.emine.shared.jooq.Tables.TYPE_DOCUMENT;
import static gn.gov.mines.emine.shared.jooq.Tables.UTILISATEUR;

import gn.gov.mines.emine.delivrance.domaine.DocumentDelivre;
import gn.gov.mines.emine.shared.jooq.enums.NatureAvis;
import gn.gov.mines.emine.shared.jooq.enums.SensAvis;
import gn.gov.mines.emine.shared.jooq.enums.StatutDemande;
import gn.gov.mines.emine.shared.jooq.enums.StatutDocument;
import java.time.Instant;
import java.util.Optional;
import org.jooq.Condition;
import org.jooq.DSLContext;
import org.jooq.Field;
import org.jooq.Record;
import org.jooq.SelectOnConditionStep;
import org.jooq.impl.DSL;
import org.springframework.stereotype.Repository;

/**
 * Registre des documents délivrés (jOOQ). Toujours appelé dans une transaction ; numéro et code de
 * vérification sont tirés par la base (V10, {@code gen_random_uuid}), jamais en Java.
 */
@Repository
public class DelivranceRepository {

  private final DSLContext dsl;

  public DelivranceRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  /**
   * Numéro {@code <SIGLE>-AAAA-NNNN} réservé par le compteur de la base (annulé si la transaction
   * l'est), selon le sigle de la version gardée par la demande (V49).
   */
  public String prochainNumero(long demandeId) {
    return dsl.select(
            DSL.field(
                "fn_prochain_numero_document((SELECT type_document_id FROM demande WHERE id = {0}),"
                    + " {0})",
                String.class, DSL.val(demandeId)))
        .fetchOne(0, String.class);
  }

  /** Code de vérification aléatoire (128 bits) tiré par la base, comme la valeur par défaut. */
  public String nouveauCode() {
    return dsl.select(DSL.field("replace(gen_random_uuid()::text, '-', '')", String.class))
        .fetchOne(0, String.class);
  }

  /**
   * Droits payés → délivrée. Verrouille la ligne de la demande : une seconde délivrance simultanée
   * trouve 0 ligne et s'arrête. Les transitions et l'historique restent ceux des triggers.
   */
  public int passerADelivree(long demandeId) {
    return dsl.update(DEMANDE)
        .set(DEMANDE.STATUT, StatutDemande.delivree)
        .where(DEMANDE.ID.eq(demandeId))
        .and(DEMANDE.STATUT.eq(StatutDemande.droits_payes))
        .and(DEMANDE.DELETED_AT.isNull())
        .execute();
  }

  /** Inscrit le document signé au registre et renvoie son identifiant. */
  public long inscrire(
      String numero,
      short typeDocumentId,
      long demandeId,
      long signataireId,
      String signature,
      Instant horodatage,
      String empreinte,
      String code,
      java.time.LocalDate valideJusquAu) {
    return dsl.insertInto(DOCUMENT_DELIVRE)
        .set(DOCUMENT_DELIVRE.NUMERO, numero)
        .set(DOCUMENT_DELIVRE.TYPE_DOCUMENT_ID, typeDocumentId)
        .set(DOCUMENT_DELIVRE.DEMANDE_ID, demandeId)
        .set(DOCUMENT_DELIVRE.SIGNATAIRE_ID, signataireId)
        .set(DOCUMENT_DELIVRE.SIGNATURE_HSM, signature)
        .set(DOCUMENT_DELIVRE.HORODATAGE, horodatage)
        .set(DOCUMENT_DELIVRE.EMPREINTE_SHA256, empreinte)
        .set(DOCUMENT_DELIVRE.CODE_QR, code)
        .set(DOCUMENT_DELIVRE.DELIVRE_LE, horodatage)
        .set(DOCUMENT_DELIVRE.VALIDE_JUSQU_AU, valideJusquAu)
        .returning(DOCUMENT_DELIVRE.ID)
        .fetchOne(DOCUMENT_DELIVRE.ID);
  }

  /**
   * Révoque le document : statut « non valide » et motif (contrainte du schéma). Renvoie 0 s'il
   * était déjà révoqué. L'audit de la base trace l'auteur et l'heure.
   */
  public int revoquer(long id, String motif) {
    return dsl.update(DOCUMENT_DELIVRE)
        .set(DOCUMENT_DELIVRE.STATUT, StatutDocument.non_valide)
        .set(DOCUMENT_DELIVRE.MOTIF_INVALIDATION, motif)
        .where(DOCUMENT_DELIVRE.ID.eq(id))
        .and(DOCUMENT_DELIVRE.STATUT.eq(StatutDocument.valide))
        .execute();
  }

  /** Document délivré pour cette demande, s'il existe. */
  public Optional<DocumentDelivre> parDemande(long demandeId) {
    return selection()
        .where(DOCUMENT_DELIVRE.DEMANDE_ID.eq(demandeId))
        .fetchOptional(this::document);
  }

  /** Un document délivré et le numéro de sa demande (liste « Documents délivrés »). */
  public record LigneDocument(DocumentDelivre document, String numeroDemande) {}

  /** Filtre de validité de la liste « Documents délivrés » ({@code null} : tous). */
  public enum Validite {
    VALIDES,
    REVOQUES
  }

  /** Nombre de documents par validité, pour la recherche en cours (compteurs des filtres). */
  public record Compteurs(long tous, long valides, long revoques) {}

  /** Une page de la liste et les compteurs de ses filtres. */
  public record PageDocuments(
      gn.gov.mines.emine.shared.pagination.PageResultat<LigneDocument> page, Compteurs compteurs) {}

  /**
   * Documents délivrés visibles du profil connecté, du plus récent au plus ancien. Le registre n'a
   * pas de RLS propre : la jointure sur {@code demande} (RLS) limite un usager à ses dossiers.
   * Recherche tolérante (accents, casse, ordre des mots) sur le numéro du document, celui de la
   * demande et le libellé du document en français et en anglais ; les compteurs suivent la
   * recherche, pas le filtre de validité (ils servent à choisir ce filtre).
   */
  public PageDocuments listerVisibles(
      gn.gov.mines.emine.shared.pagination.Pagination pagination,
      String recherche,
      Validite validite) {
    var demande = gn.gov.mines.emine.shared.jooq.Tables.DEMANDE;
    Condition cherche = conditionRecherche(recherche, demande.NUMERO);
    Condition estValide = DOCUMENT_DELIVRE.STATUT.eq(StatutDocument.valide);
    var compte =
        dsl.select(
                DSL.count(),
                DSL.count().filterWhere(estValide),
                DSL.count().filterWhere(DSL.not(estValide)))
            .from(DOCUMENT_DELIVRE)
            .join(demande)
            .on(demande.ID.eq(DOCUMENT_DELIVRE.DEMANDE_ID))
            .join(TYPE_DOCUMENT)
            .on(TYPE_DOCUMENT.ID.eq(DOCUMENT_DELIVRE.TYPE_DOCUMENT_ID))
            .where(cherche)
            .fetchOne();
    var compteurs = new Compteurs(compte.value1(), compte.value2(), compte.value3());
    Condition filtre =
        validite == null
            ? cherche
            : cherche.and(validite == Validite.VALIDES ? estValide : DSL.not(estValide));
    long total =
        validite == null
            ? compteurs.tous()
            : validite == Validite.VALIDES ? compteurs.valides() : compteurs.revoques();
    var elements =
        selection(demande.NUMERO)
            .join(demande)
            .on(demande.ID.eq(DOCUMENT_DELIVRE.DEMANDE_ID))
            .where(filtre)
            .orderBy(DOCUMENT_DELIVRE.DELIVRE_LE.desc(), DOCUMENT_DELIVRE.ID.desc())
            .limit(pagination.taille())
            .offset(pagination.decalage())
            .fetch(r -> new LigneDocument(document(r), r.get(demande.NUMERO)));
    return new PageDocuments(
        new gn.gov.mines.emine.shared.pagination.PageResultat<>(
            elements, pagination.page(), pagination.taille(), total),
        compteurs);
  }

  /** Chaque mot recherché figure dans le numéro du document, de la demande ou le libellé. */
  static Condition conditionRecherche(String recherche, Field<String> numeroDemande) {
    if (recherche == null || recherche.isBlank()) {
      return DSL.noCondition();
    }
    Field<String> texte =
        normaliser(
            DSL.concat(
                DOCUMENT_DELIVRE.NUMERO,
                DSL.inline(" "),
                DSL.coalesce(numeroDemande, DSL.inline("")),
                DSL.inline(" "),
                TYPE_DOCUMENT.LIBELLE_FR,
                DSL.inline(" "),
                DSL.coalesce(TYPE_DOCUMENT.LIBELLE_EN, DSL.inline(""))));
    Condition c = DSL.noCondition();
    for (String mot : recherche.strip().split("\\s+")) {
      c = c.and(texte.contains(normaliser(DSL.val(mot))));
    }
    return c;
  }

  private static Field<String> normaliser(Field<String> texte) {
    return DSL.function("fn_normaliser", String.class, texte);
  }

  /** Document du registre par son code de vérification, s'il existe. */
  /** Dernier jour de validité du document (V47), vide si la durée est à confirmer. */
  public Optional<java.time.LocalDate> valideJusquAu(String code) {
    return dsl.select(DOCUMENT_DELIVRE.VALIDE_JUSQU_AU)
        .from(DOCUMENT_DELIVRE)
        .where(DOCUMENT_DELIVRE.CODE_QR.eq(code))
        .fetchOptional(DOCUMENT_DELIVRE.VALIDE_JUSQU_AU);
  }

  public Optional<DocumentDelivre> parCode(String code) {
    return selection().where(DOCUMENT_DELIVRE.CODE_QR.eq(code)).fetchOptional(this::document);
  }

  /** Dernière décision favorable : date et observations éventuelles. */
  public Optional<DecisionFavorable> decisionFavorable(long demandeId) {
    return dsl.select(AVIS_DECISION.RENDU_LE, AVIS_DECISION.MOTIF)
        .from(AVIS_DECISION)
        .where(AVIS_DECISION.DEMANDE_ID.eq(demandeId))
        .and(AVIS_DECISION.NATURE.eq(NatureAvis.decision))
        .and(AVIS_DECISION.SENS.eq(SensAvis.favorable))
        .orderBy(AVIS_DECISION.ID.desc())
        .limit(1)
        .fetchOptional(r -> new DecisionFavorable(r.value1(), r.value2()));
  }

  /** Date et observations de la décision favorable. */
  public record DecisionFavorable(Instant le, String observations) {}

  /**
   * Décret présidentiel enregistré par la CPDM (US-02.12, V55).
   *
   * @param copieSha256 empreinte de la copie du décret signé, jointe au registre
   */
  public record DecretEnregistre(String numero, java.time.LocalDate date, String copieSha256) {}

  /** Le titre de la demande est attribué par décret présidentiel (fiche du dépôt, V55). */
  public boolean decretRequis(long demandeId) {
    return Boolean.TRUE.equals(
        dsl.select(gn.gov.mines.emine.shared.jooq.Routines.fnDecretRequis(demandeId))
            .fetchOne(0, Boolean.class));
  }

  /** Décret présidentiel enregistré pour la demande (profils internes, RLS). */
  public Optional<DecretEnregistre> decret(long demandeId) {
    return dsl.select(
            ACTE_PRESIDENTIEL.NUMERO, ACTE_PRESIDENTIEL.DATE_ACTE, PIECE_JOINTE.EMPREINTE_SHA256)
        .from(ACTE_PRESIDENTIEL)
        .join(PIECE_JOINTE)
        .on(PIECE_JOINTE.ID.eq(ACTE_PRESIDENTIEL.PIECE_JOINTE_ID))
        .where(ACTE_PRESIDENTIEL.DEMANDE_ID.eq(demandeId))
        .and(ACTE_PRESIDENTIEL.NATURE.eq("decret"))
        .fetchOptional(r -> new DecretEnregistre(r.value1(), r.value2(), r.value3()));
  }

  /**
   * Décrets d'un document délivré, pour la vérification publique : numéro et date du décret
   * d'attribution et, s'il y en a un, du décret d'abrogation (V55).
   */
  public record DecretsDuDocument(
      String decretNumero,
      java.time.LocalDate decretDate,
      String abrogationNumero,
      java.time.LocalDate abrogationDate) {}

  public Optional<DecretsDuDocument> decretsDuDocument(String code) {
    return dsl.selectFrom(gn.gov.mines.emine.shared.jooq.Routines.fnDecretDuDocument(code))
        .fetchOptional(
            r ->
                new DecretsDuDocument(
                    r.get(0, String.class),
                    r.get(1, java.time.LocalDate.class),
                    r.get(2, String.class),
                    r.get(3, java.time.LocalDate.class)));
  }

  private SelectOnConditionStep<? extends Record> selection(
      org.jooq.SelectField<?>... supplementaires) {
    return dsl.select(supplementaires)
        .select(
            DOCUMENT_DELIVRE.ID,
            DOCUMENT_DELIVRE.NUMERO,
            DOCUMENT_DELIVRE.DEMANDE_ID,
            DOCUMENT_DELIVRE.STATUT,
            DOCUMENT_DELIVRE.MOTIF_INVALIDATION,
            DOCUMENT_DELIVRE.REVOQUE_LE,
            DOCUMENT_DELIVRE.REVOQUE_AUTORITE,
            DOCUMENT_DELIVRE.REVOQUE_AUTORITE_EN,
            DOCUMENT_DELIVRE.DELIVRE_LE,
            DOCUMENT_DELIVRE.EMPREINTE_SHA256,
            DOCUMENT_DELIVRE.CODE_QR,
            DOCUMENT_DELIVRE.SIGNATURE_HSM,
            TYPE_DOCUMENT.CODE,
            UTILISATEUR.PRENOM,
            UTILISATEUR.NOM)
        .from(DOCUMENT_DELIVRE)
        .join(TYPE_DOCUMENT)
        .on(TYPE_DOCUMENT.ID.eq(DOCUMENT_DELIVRE.TYPE_DOCUMENT_ID))
        .join(UTILISATEUR)
        .on(UTILISATEUR.ID.eq(DOCUMENT_DELIVRE.SIGNATAIRE_ID));
  }

  private DocumentDelivre document(Record r) {
    return new DocumentDelivre(
        r.get(DOCUMENT_DELIVRE.ID),
        r.get(DOCUMENT_DELIVRE.NUMERO),
        r.get(TYPE_DOCUMENT.CODE),
        r.get(DOCUMENT_DELIVRE.DEMANDE_ID),
        r.get(DOCUMENT_DELIVRE.STATUT) == StatutDocument.valide,
        r.get(DOCUMENT_DELIVRE.MOTIF_INVALIDATION),
        r.get(DOCUMENT_DELIVRE.REVOQUE_LE),
        r.get(DOCUMENT_DELIVRE.REVOQUE_AUTORITE),
        r.get(DOCUMENT_DELIVRE.REVOQUE_AUTORITE_EN),
        r.get(DOCUMENT_DELIVRE.DELIVRE_LE),
        r.get(DOCUMENT_DELIVRE.EMPREINTE_SHA256),
        r.get(DOCUMENT_DELIVRE.CODE_QR),
        estScelleParLaPlateforme(r.get(DOCUMENT_DELIVRE.SIGNATURE_HSM))
            ? CACHET_PLATEFORME
            : (r.get(UTILISATEUR.PRENOM) + " " + r.get(UTILISATEUR.NOM)).strip(),
        r.get(DOCUMENT_DELIVRE.SIGNATURE_HSM));
  }

  /** Marque, dans la signature inscrite au registre, d'une notice scellée par la plateforme. */
  public static final String MARQUE_CACHET = DocumentDelivre.MARQUE_CACHET;

  /** Nom porté par une notice et son scellé : jamais le nom d'une personne (US-02.12). */
  public static final String CACHET_PLATEFORME = "Cachet électronique de la plateforme e-mine";

  private static boolean estScelleParLaPlateforme(String signature) {
    return signature != null && signature.contains(MARQUE_CACHET);
  }
}
