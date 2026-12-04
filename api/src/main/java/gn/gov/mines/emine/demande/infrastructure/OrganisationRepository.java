package gn.gov.mines.emine.demande.infrastructure;

import gn.gov.mines.emine.demande.domaine.Organisation;
import gn.gov.mines.emine.demande.domaine.Organisation.Actionnaire;
import gn.gov.mines.emine.demande.domaine.Organisation.Dirigeant;
import gn.gov.mines.emine.demande.domaine.Organisation.PieceOrganisation;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import org.jooq.DSLContext;
import org.jooq.Record;
import org.springframework.stereotype.Repository;

/**
 * Organisation déclarée, ses dirigeants, actionnaires et pièces (V61). Les droits et la remise « à
 * vérifier » sont gardés par la base ; ici, lecture et écriture seulement.
 */
@Repository
public class OrganisationRepository {

  /** Données saisies par le déclarant. */
  public record Saisie(
      String raisonSociale,
      String nif,
      String rccm,
      String adresse,
      String telephone,
      String email,
      Long capitalSocial,
      List<Dirigeant> dirigeants,
      List<Actionnaire> actionnaires) {}

  /** Ligne de la file de vérification de la CPDM. */
  public record LigneAVerifier(
      long id, String raisonSociale, String nif, String statut, java.time.Instant declareeLe) {}

  private final DSLContext dsl;

  public OrganisationRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  public Optional<Organisation> lire(long id) {
    return dsl.resultQuery("SELECT * FROM organisation WHERE id = ? AND deleted_at IS NULL", id)
        .fetchOptional(this::organisation);
  }

  public Optional<Long> organisationDe(long utilisateurId) {
    return dsl.resultQuery("SELECT organisation_id FROM utilisateur WHERE id = ?", utilisateurId)
        .fetchOptional(r -> r.get(0, Long.class));
  }

  public long creer(long utilisateurId, Saisie s) {
    long id =
        dsl.resultQuery(
                "INSERT INTO organisation (raison_sociale, nif, rccm, type_org, adresse, telephone,"
                    + " email, capital_social, declaree_par) VALUES (?, ?, ?, 'investisseur', ?, ?,"
                    + " ?, ?, ?) RETURNING id",
                s.raisonSociale(),
                s.nif(),
                s.rccm(),
                s.adresse(),
                s.telephone(),
                s.email(),
                s.capitalSocial(),
                utilisateurId)
            .fetchSingle(0, Long.class);
    dsl.execute("UPDATE utilisateur SET organisation_id = ? WHERE id = ?", id, utilisateurId);
    remplacerListes(id, s);
    return id;
  }

  /** Met à jour les données ; {@code aVerifier} remet l'organisation à vérifier (changement). */
  public void modifier(long id, Saisie s, boolean aVerifier) {
    dsl.execute(
        "UPDATE organisation SET raison_sociale = ?, nif = ?, rccm = ?, adresse = ?, telephone ="
            + " ?, email = ?, capital_social = ? WHERE id = ?",
        s.raisonSociale(),
        s.nif(),
        s.rccm(),
        s.adresse(),
        s.telephone(),
        s.email(),
        s.capitalSocial(),
        id);
    remplacerListes(id, s);
    if (aVerifier) {
      dsl.execute(
          "UPDATE organisation SET statut_verification = 'a_verifier' WHERE id = ?"
              + " AND statut_verification <> 'a_verifier'",
          id);
    }
  }

  private void remplacerListes(long id, Saisie s) {
    dsl.execute(
        "UPDATE organisation_dirigeant SET deleted_at = now() WHERE organisation_id = ?"
            + " AND deleted_at IS NULL",
        id);
    dsl.execute(
        "UPDATE organisation_actionnaire SET deleted_at = now() WHERE organisation_id = ?"
            + " AND deleted_at IS NULL",
        id);
    for (Dirigeant d : s.dirigeants()) {
      dsl.execute(
          "INSERT INTO organisation_dirigeant (organisation_id, nom, fonction) VALUES (?, ?, ?)",
          id,
          d.nom(),
          d.fonction());
    }
    for (Actionnaire a : s.actionnaires()) {
      dsl.execute(
          "INSERT INTO organisation_actionnaire (organisation_id, nom, nationalite, part_pourcent)"
              + " VALUES (?, ?, ?, ?)",
          id,
          a.nom(),
          a.nationalite(),
          a.partPourcent());
    }
  }

  /** Décision de la CPDM ; la base refuse tout autre profil et pose l'auteur et la date. */
  public void decider(long id, boolean verifiee, String motif) {
    dsl.execute(
        "UPDATE organisation SET statut_verification = ?, motif_refus = ? WHERE id = ?",
        verifiee ? "verifiee" : "refusee",
        verifiee ? null : motif,
        id);
  }

  /** Une pièce ajoutée ou remplacée change la preuve : l'organisation est à vérifier de nouveau. */
  public void remettreAVerifier(long id) {
    dsl.execute(
        "UPDATE organisation SET statut_verification = 'a_verifier' WHERE id = ?"
            + " AND statut_verification <> 'a_verifier'",
        id);
  }

  public List<LigneAVerifier> aVerifier() {
    return dsl.resultQuery(
            "SELECT id, raison_sociale, nif, statut_verification, created_at FROM organisation"
                + " WHERE deleted_at IS NULL AND statut_verification = 'a_verifier'"
                + " ORDER BY updated_at, id")
        .fetch(
            r ->
                new LigneAVerifier(
                    r.get("id", Long.class),
                    r.get("raison_sociale", String.class),
                    r.get("nif", String.class),
                    r.get("statut_verification", String.class),
                    r.get("created_at", OffsetDateTime.class).toInstant()));
  }

  public PieceOrganisation ajouterPiece(
      long organisationId,
      String type,
      String nom,
      String mime,
      long taille,
      String empreinte,
      String cle,
      long deposePar) {
    // Une seule pièce par type : la précédente est retirée.
    dsl.execute(
        "UPDATE organisation_piece SET deleted_at = now() WHERE organisation_id = ? AND type_piece"
            + " = ? AND deleted_at IS NULL",
        organisationId,
        type);
    return dsl.resultQuery(
            "INSERT INTO organisation_piece (organisation_id, type_piece, nom_fichier, mime_type,"
                + " taille_octets, empreinte_sha256, stockage_cle, depose_par) VALUES (?, ?, ?, ?,"
                + " ?, ?, ?, ?) RETURNING *",
            organisationId,
            type,
            nom,
            mime,
            taille,
            empreinte,
            cle,
            deposePar)
        .fetchSingle(this::piece);
  }

  /** Retire une pièce (suppression logique) ; {@code true} si elle existait. */
  public boolean retirerPiece(long organisationId, long pieceId) {
    return dsl.execute(
            "UPDATE organisation_piece SET deleted_at = now() WHERE id = ? AND organisation_id = ?"
                + " AND deleted_at IS NULL",
            pieceId,
            organisationId)
        > 0;
  }

  public Optional<PieceOrganisation> piece(long organisationId, long pieceId) {
    return dsl.resultQuery(
            "SELECT * FROM organisation_piece WHERE id = ? AND organisation_id = ? AND deleted_at"
                + " IS NULL",
            pieceId,
            organisationId)
        .fetchOptional(this::piece);
  }

  /** Instantané de l'organisation au dépôt : la demande le garde (V61). */
  public void figerAuDepot(long demandeId, long organisationId) {
    dsl.execute(
        "UPDATE demande SET organisation_id = ?, organisation_depot = (SELECT jsonb_build_object("
            + "'raisonSociale', o.raison_sociale, 'nif', o.nif, 'rccm', o.rccm, 'siege', o.adresse,"
            + " 'capitalSocial', o.capital_social, 'dirigeants', COALESCE((SELECT"
            + " jsonb_agg(jsonb_build_object('nom', d.nom, 'fonction', d.fonction) ORDER BY d.id)"
            + " FROM organisation_dirigeant d WHERE d.organisation_id = o.id AND d.deleted_at IS"
            + " NULL), '[]'), 'actionnaires', COALESCE((SELECT jsonb_agg(jsonb_build_object('nom',"
            + " a.nom, 'nationalite', a.nationalite, 'partPourcent', a.part_pourcent) ORDER BY"
            + " a.id) FROM organisation_actionnaire a WHERE a.organisation_id = o.id AND"
            + " a.deleted_at IS NULL), '[]')) FROM organisation o WHERE o.id = ?) WHERE id = ?",
        organisationId,
        organisationId,
        demandeId);
  }

  private Organisation organisation(Record r) {
    long id = r.get("id", Long.class);
    OffsetDateTime verifieeLe = r.get("verifiee_le", OffsetDateTime.class);
    return new Organisation(
        id,
        r.get("raison_sociale", String.class),
        r.get("nif", String.class),
        r.get("rccm", String.class),
        r.get("adresse", String.class),
        r.get("telephone", String.class),
        r.get("email", String.class),
        r.get("capital_social", Long.class),
        r.get("statut_verification", String.class),
        verifieeLe == null ? null : verifieeLe.toInstant(),
        r.get("motif_refus", String.class),
        dsl.resultQuery(
                "SELECT nom, fonction FROM organisation_dirigeant WHERE organisation_id = ? AND"
                    + " deleted_at IS NULL ORDER BY id",
                id)
            .fetch(d -> new Dirigeant(d.get("nom", String.class), d.get("fonction", String.class))),
        dsl.resultQuery(
                "SELECT nom, nationalite::text AS nationalite, part_pourcent FROM"
                    + " organisation_actionnaire WHERE organisation_id = ? AND deleted_at IS NULL"
                    + " ORDER BY id",
                id)
            .fetch(
                a ->
                    new Actionnaire(
                        a.get("nom", String.class),
                        a.get("nationalite", String.class),
                        a.get("part_pourcent", BigDecimal.class))),
        dsl.resultQuery(
                "SELECT * FROM organisation_piece WHERE organisation_id = ? AND deleted_at IS NULL"
                    + " ORDER BY id",
                id)
            .fetch(this::piece));
  }

  private PieceOrganisation piece(Record r) {
    return new PieceOrganisation(
        r.get("id", Long.class),
        r.get("type_piece", String.class),
        r.get("nom_fichier", String.class),
        r.get("mime_type", String.class),
        r.get("taille_octets", Long.class),
        r.get("stockage_cle", String.class),
        r.get("created_at", OffsetDateTime.class).toInstant());
  }
}
