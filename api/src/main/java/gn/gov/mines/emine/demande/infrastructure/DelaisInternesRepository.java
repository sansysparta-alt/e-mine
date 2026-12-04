package gn.gov.mines.emine.demande.infrastructure;

import java.time.Instant;
import java.util.List;
import org.jooq.DSLContext;
import org.springframework.stereotype.Repository;

/**
 * Délais internes de la CPDM et de la DNM et droit attribué à un agent (V60, décision L7-Q7). La
 * base contrôle les droits, le plafond du délai légal et la trace : ici, lecture et appels
 * seulement.
 */
@Repository
public class DelaisInternesRepository {

  /** Une fiche avec son délai légal et les délais internes en vigueur (null : aucun réglé). */
  public record LigneFiche(
      String code,
      String libelleFr,
      String libelleEn,
      int delaiLegalJours,
      Integer dnmJours,
      Integer cpdmJours) {}

  /** Un agent du guichet CPDM et son droit éventuel de régler les délais internes. */
  public record LigneAgent(long id, String nom, String prenom, Instant attribueLe, String motif) {}

  private final DSLContext dsl;

  public DelaisInternesRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  public List<LigneFiche> fiches() {
    return dsl.resultQuery(
            "SELECT t.code::text AS code, t.libelle_fr, t.libelle_en, t.delai_jours::int AS legal,"
                + " fn_delai_interne(t.id, 'DNM')::int AS dnm,"
                + " fn_delai_interne(t.id, 'CPDM')::int AS cpdm"
                + " FROM type_document t WHERE t.actif ORDER BY t.libelle_fr")
        .fetch(
            r ->
                new LigneFiche(
                    r.get("code", String.class),
                    r.get("libelle_fr", String.class),
                    r.get("libelle_en", String.class),
                    r.get("legal", Integer.class),
                    r.get("dnm", Integer.class),
                    r.get("cpdm", Integer.class)));
  }

  /** Règle un délai interne ; faux si le code de la fiche est inconnu. */
  public boolean regler(String code, String service, int jours, String motif) {
    return dsl.execute(
            "INSERT INTO delai_interne (type_document_id, service, jours, motif, fixe_par)"
                + " SELECT id, ?, ?::smallint, ?, fn_current_user_id() FROM type_document"
                + " WHERE code = ?",
            service,
            jours,
            motif,
            code)
        == 1;
  }

  public List<LigneAgent> agents() {
    return dsl.resultQuery(
            "SELECT u.id, u.nom, u.prenom, d.attribue_le, d.motif FROM utilisateur u"
                + " JOIN profil p ON p.id = u.profil_id AND p.code = 'GUICHET'"
                + " LEFT JOIN droit_attribue d ON d.utilisateur_id = u.id AND d.retire_le IS NULL"
                + " WHERE u.statut = 'actif' AND u.deleted_at IS NULL ORDER BY u.nom, u.prenom")
        .fetch(
            r ->
                new LigneAgent(
                    r.get("id", Long.class),
                    r.get("nom", String.class),
                    r.get("prenom", String.class),
                    r.get("attribue_le", java.time.OffsetDateTime.class) == null
                        ? null
                        : r.get("attribue_le", java.time.OffsetDateTime.class).toInstant(),
                    r.get("motif", String.class)));
  }

  public void attribuer(long utilisateurId, String motif) {
    dsl.execute(
        "INSERT INTO droit_attribue (utilisateur_id, permission, motif, attribue_par)"
            + " VALUES (?, 'REGLER_DELAIS_CPDM', ?, fn_current_user_id())",
        utilisateurId,
        motif);
  }

  /** Retire le droit de l'agent ; faux s'il n'en avait pas. */
  public boolean retirer(long utilisateurId, String motif) {
    return dsl.execute(
            "UPDATE droit_attribue SET motif_retrait = ? WHERE utilisateur_id = ?"
                + " AND permission = 'REGLER_DELAIS_CPDM' AND retire_le IS NULL",
            motif,
            utilisateurId)
        == 1;
  }
}
