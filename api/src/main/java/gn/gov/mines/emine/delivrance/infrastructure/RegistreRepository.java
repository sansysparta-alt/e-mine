package gn.gov.mines.emine.delivrance.infrastructure;

import static gn.gov.mines.emine.shared.jooq.Tables.DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.DOCUMENT_DELIVRE;
import static gn.gov.mines.emine.shared.jooq.Tables.ORGANISATION;
import static gn.gov.mines.emine.shared.jooq.Tables.REGISTRE_ENTREE;
import static gn.gov.mines.emine.shared.jooq.Tables.TYPE_DOCUMENT;
import static gn.gov.mines.emine.shared.jooq.Tables.UTILISATEUR;
import static gn.gov.mines.emine.shared.jooq.Tables.VERSION_DOCUMENT;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.jooq.Condition;
import org.jooq.DSLContext;
import org.jooq.Field;
import org.jooq.Record;
import org.jooq.impl.DSL;
import org.springframework.stereotype.Repository;

/**
 * Lecture des registres (V58). Une seule requête par page, sans fonction appelée ligne à ligne
 * (index {@code (registre, annee, numero_ordre)}) ; la RLS limite la lecture aux agents et, pour
 * une ligne de dépôt, au demandeur.
 */
@Repository
public class RegistreRepository {

  private final DSLContext dsl;

  public RegistreRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  /** Ligne du registre, jointe à la demande, à la fiche du dépôt et au document délivré. */
  public record Ligne(
      String registre,
      int annee,
      int numeroOrdre,
      String nature,
      long demandeId,
      String demandeNumero,
      String documentNumero,
      String typeDocumentCode,
      String sigle,
      String libelleFr,
      String libelleEn,
      String demandeur,
      String auNomDe,
      Instant enregistreLe) {}

  private static final Field<String> SIGLE =
      DSL.coalesce(VERSION_DOCUMENT.SIGLE, TYPE_DOCUMENT.SIGLE, TYPE_DOCUMENT.CODE);
  private static final Field<String> LIBELLE_FR =
      DSL.coalesce(VERSION_DOCUMENT.LIBELLE_FR, TYPE_DOCUMENT.LIBELLE_FR);
  private static final Field<String> LIBELLE_EN =
      DSL.coalesce(VERSION_DOCUMENT.LIBELLE_EN, TYPE_DOCUMENT.LIBELLE_EN);
  private static final Field<String> DEMANDEUR =
      DSL.coalesce(
          ORGANISATION.RAISON_SOCIALE,
          DSL.concat(UTILISATEUR.PRENOM, DSL.inline(" "), UTILISATEUR.NOM));

  /** Page d'un registre pour une année, du plus récent au plus ancien. */
  public List<Ligne> page(String registre, int annee, String recherche, int decalage, int taille) {
    return dsl.select(colonnes())
        .from(REGISTRE_ENTREE)
        .join(DEMANDE)
        .on(DEMANDE.ID.eq(REGISTRE_ENTREE.DEMANDE_ID))
        .join(TYPE_DOCUMENT)
        .on(TYPE_DOCUMENT.ID.eq(DEMANDE.TYPE_DOCUMENT_ID))
        .leftJoin(VERSION_DOCUMENT)
        .on(VERSION_DOCUMENT.ID.eq(DEMANDE.VERSION_DOCUMENT_ID))
        .leftJoin(DOCUMENT_DELIVRE)
        .on(DOCUMENT_DELIVRE.ID.eq(REGISTRE_ENTREE.DOCUMENT_DELIVRE_ID))
        .join(UTILISATEUR)
        .on(UTILISATEUR.ID.eq(DEMANDE.DEMANDEUR_ID))
        .leftJoin(ORGANISATION)
        .on(ORGANISATION.ID.eq(DEMANDE.ORGANISATION_ID))
        .where(filtre(registre, annee, recherche))
        .orderBy(REGISTRE_ENTREE.NUMERO_ORDRE.desc())
        .limit(taille)
        .offset(decalage)
        .fetch(RegistreRepository::ligne);
  }

  public long compter(String registre, int annee, String recherche) {
    var requete = dsl.selectCount().from(REGISTRE_ENTREE);
    if (recherche == null) {
      return requete.where(filtre(registre, annee, null)).fetchOne(0, long.class);
    }
    return requete
        .join(DEMANDE)
        .on(DEMANDE.ID.eq(REGISTRE_ENTREE.DEMANDE_ID))
        .leftJoin(DOCUMENT_DELIVRE)
        .on(DOCUMENT_DELIVRE.ID.eq(REGISTRE_ENTREE.DOCUMENT_DELIVRE_ID))
        .where(filtre(registre, annee, recherche))
        .fetchOne(0, long.class);
  }

  /** Ligne de dépôt d'une demande (récépissé), si la RLS la montre. */
  public Optional<Ligne> depot(long demandeId) {
    return dsl.select(colonnes())
        .from(REGISTRE_ENTREE)
        .join(DEMANDE)
        .on(DEMANDE.ID.eq(REGISTRE_ENTREE.DEMANDE_ID))
        .join(TYPE_DOCUMENT)
        .on(TYPE_DOCUMENT.ID.eq(DEMANDE.TYPE_DOCUMENT_ID))
        .leftJoin(VERSION_DOCUMENT)
        .on(VERSION_DOCUMENT.ID.eq(DEMANDE.VERSION_DOCUMENT_ID))
        .leftJoin(DOCUMENT_DELIVRE)
        .on(DOCUMENT_DELIVRE.ID.eq(REGISTRE_ENTREE.DOCUMENT_DELIVRE_ID))
        .join(UTILISATEUR)
        .on(UTILISATEUR.ID.eq(DEMANDE.DEMANDEUR_ID))
        .leftJoin(ORGANISATION)
        .on(ORGANISATION.ID.eq(DEMANDE.ORGANISATION_ID))
        .where(REGISTRE_ENTREE.DEMANDE_ID.eq(demandeId))
        .and(REGISTRE_ENTREE.NATURE.eq("depot"))
        .fetchOptional(RegistreRepository::ligne);
  }

  private static Condition filtre(String registre, int annee, String recherche) {
    Condition c =
        REGISTRE_ENTREE.REGISTRE.eq(registre).and(REGISTRE_ENTREE.ANNEE.eq((short) annee));
    if (recherche != null) {
      String motif = recherche.toUpperCase() + "%";
      c = c.and(DEMANDE.NUMERO.like(motif).or(DOCUMENT_DELIVRE.NUMERO.like(motif)));
    }
    return c;
  }

  private static List<Field<?>> colonnes() {
    return List.of(
        REGISTRE_ENTREE.REGISTRE,
        REGISTRE_ENTREE.ANNEE,
        REGISTRE_ENTREE.NUMERO_ORDRE,
        REGISTRE_ENTREE.NATURE,
        REGISTRE_ENTREE.DEMANDE_ID,
        DEMANDE.NUMERO,
        DOCUMENT_DELIVRE.NUMERO,
        TYPE_DOCUMENT.CODE,
        SIGLE,
        LIBELLE_FR,
        LIBELLE_EN,
        DEMANDEUR,
        REGISTRE_ENTREE.AU_NOM_DE,
        REGISTRE_ENTREE.ENREGISTRE_LE);
  }

  private static Ligne ligne(Record r) {
    return new Ligne(
        r.get(REGISTRE_ENTREE.REGISTRE),
        r.get(REGISTRE_ENTREE.ANNEE),
        r.get(REGISTRE_ENTREE.NUMERO_ORDRE),
        r.get(REGISTRE_ENTREE.NATURE),
        r.get(REGISTRE_ENTREE.DEMANDE_ID),
        r.get(DEMANDE.NUMERO),
        r.get(DOCUMENT_DELIVRE.NUMERO),
        r.get(TYPE_DOCUMENT.CODE),
        r.get(SIGLE),
        r.get(LIBELLE_FR),
        r.get(LIBELLE_EN),
        r.get(DEMANDEUR),
        r.get(REGISTRE_ENTREE.AU_NOM_DE),
        r.get(REGISTRE_ENTREE.ENREGISTRE_LE));
  }
}
