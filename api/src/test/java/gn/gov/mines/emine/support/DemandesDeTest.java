package gn.gov.mines.emine.support;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;

/**
 * Prépare des demandes et des paiements directement en base (en propriétaire du schéma, hors RLS)
 * pour les tests du paiement. Les triggers s'appliquent comme en production.
 */
public final class DemandesDeTest {

  private DemandesDeTest() {}

  /** Demande déposée par la persona (identifiant Keycloak) pour ce type de document. */
  public static long deposee(String keycloakId, String typeDocument) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO demande (type_document_id, demandeur_id, statut)"
                    + " SELECT td.id, u.id, 'deposee' FROM type_document td, utilisateur u"
                    + " WHERE td.code = ? AND u.keycloak_id = ?::uuid RETURNING id")) {
      ps.setString(1, typeDocument);
      ps.setString(2, keycloakId);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getLong(1);
    }
  }

  /** Brouillon (pas encore déposé) de la persona pour ce type de document. */
  public static long brouillon(String keycloakId, String typeDocument) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO demande (type_document_id, demandeur_id)"
                    + " SELECT td.id, u.id FROM type_document td, utilisateur u"
                    + " WHERE td.code = ? AND u.keycloak_id = ?::uuid RETURNING id")) {
      ps.setString(1, typeDocument);
      ps.setString(2, keycloakId);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getLong(1);
    }
  }

  /** Fait suivre à la demande les statuts donnés, par les transitions autorisées. */
  public static void changerStatut(long demande, String... statuts) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement("UPDATE demande SET statut = ?::statut_demande WHERE id = ?")) {
      for (String s : statuts) {
        ps.setString(1, s);
        ps.setLong(2, demande);
        ps.executeUpdate();
      }
    }
  }

  /** Passe un paiement aux statuts donnés (transitions contrôlées par la base). */
  public static void changerStatutPaiement(String reference, String... statuts)
      throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "UPDATE paiement SET statut = ?::statut_paiement WHERE reference = ?")) {
      for (String s : statuts) {
        ps.setString(1, s);
        ps.setString(2, reference);
        ps.executeUpdate();
      }
    }
  }

  /** Fait expirer la référence d'un paiement (date limite passée d'une minute). */
  public static void expirerPaiement(String reference) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "UPDATE paiement SET date_expiration = now() - interval '1 minute'"
                    + " WHERE reference = ?")) {
      ps.setString(1, reference);
      ps.executeUpdate();
    }
  }

  /** Statut d'un paiement, lu hors RLS. */
  public static String statutPaiement(String reference) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement("SELECT statut::text FROM paiement WHERE reference = ?")) {
      ps.setString(1, reference);
      ResultSet rs = ps.executeQuery();
      return rs.next() ? rs.getString(1) : null;
    }
  }

  /** Paiement TrésorPay de l'objet donné, mené jusqu'à « payé » (les triggers s'appliquent). */
  public static void payer(long demande, String objet, long montant) throws SQLException {
    String reference;
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO paiement (demande_id, objet, moyen, montant_gnf)"
                    + " VALUES (?, ?::objet_paiement, 'TRESORPAY', ?) RETURNING reference")) {
      ps.setLong(1, demande);
      ps.setString(2, objet);
      ps.setLong(3, montant);
      ResultSet rs = ps.executeQuery();
      rs.next();
      reference = rs.getString(1);
    }
    changerStatutPaiement(reference, "en_attente", "paye");
  }

  /** Pièce jointe fictive (aucun fichier dans le stockage) d'un type donné. */
  public static void piece(long demande, String typePiece) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO piece_jointe (demande_id, type_piece, nom_fichier, mime_type,"
                    + " taille_octets, empreinte_sha256, stockage_cle, depose_par)"
                    + " SELECT d.id, ?, 'piece.pdf', 'application/pdf', 1000, repeat('a', 64),"
                    + " 'tests/' || gen_random_uuid(), d.demandeur_id FROM demande d WHERE d.id = ?")) {
      ps.setString(1, typePiece);
      ps.setLong(2, demande);
      ps.executeUpdate();
    }
  }

  /** Statut d'une demande et son motif de rejet, lus hors RLS. */
  public static String[] statutEtMotif(long demande) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT statut::text, motif_rejet, date_recevabilite IS NOT NULL FROM demande"
                    + " WHERE id = ?")) {
      ps.setLong(1, demande);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return new String[] {rs.getString(1), rs.getString(2), String.valueOf(rs.getBoolean(3))};
    }
  }

  /** Auteur (identifiant Keycloak) du dernier changement de statut de la demande. */
  public static String auteurDernierStatut(long demande) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT u.keycloak_id::text FROM historique_statut_demande h"
                    + " JOIN utilisateur u ON u.id = h.auteur_id WHERE h.demande_id = ?"
                    + " ORDER BY h.id DESC LIMIT 1")) {
      ps.setLong(1, demande);
      ResultSet rs = ps.executeQuery();
      return rs.next() ? rs.getString(1) : null;
    }
  }

  /**
   * Mène la demande (déposée) jusqu'à « droits payés » comme le ferait le parcours : frais payés,
   * recevable, décision favorable du signataire (inscrite dans avis_decision), droits payés.
   */
  public static void pretePourLaDelivrance(
      long demande, String signataireKeycloakId, String objetFrais, long frais, Long droits)
      throws SQLException {
    payer(demande, objetFrais, frais);
    changerStatut(demande, "recevable");
    avisRendus(demande);
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO avis_decision (demande_id, auteur_id, nature, sens, motif)"
                    + " SELECT ?, id, 'decision', 'favorable', 'Dossier conforme.'"
                    + " FROM utilisateur WHERE keycloak_id = ?::uuid")) {
      ps.setLong(1, demande);
      ps.setString(2, signataireKeycloakId);
      ps.executeUpdate();
    }
    changerStatut(demande, "decision");
    if (droits != null) {
      payer(demande, "DROITS", droits);
    } else {
      changerStatut(demande, "droits_payes");
    }
  }

  /**
   * Complément ouvert il y a {@code joursAvant} jours par l'agent (identifiant Keycloak) : la
   * demande passe de {@code origine} à « complément requis » ; la base pose le délai de 5 jours.
   */
  public static void complementOuvert(
      long demande, String agentKeycloakId, String origine, int joursAvant, String... pieces)
      throws SQLException {
    changerStatut(demande, "complement_requis");
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO complement (demande_id, demande_par, statut_origine, motif,"
                    + " pieces_demandees, demande_le, date_limite)"
                    + " SELECT ?, u.id, ?::statut_demande, 'Merci de compléter le dossier.', ?,"
                    + " now() - make_interval(days => ?), now()"
                    + " FROM utilisateur u WHERE u.keycloak_id = ?::uuid")) {
      ps.setLong(1, demande);
      ps.setString(2, origine);
      ps.setArray(3, c.createArrayOf("text", pieces));
      ps.setInt(4, joursAvant);
      ps.setString(5, agentKeycloakId);
      ps.executeUpdate();
    }
  }

  /** Réponse au complément ouvert il y a {@code joursAvant} jours, inscrite hors RLS. */
  public static void complementRepondu(long demande, int joursAvant) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "UPDATE complement co SET repondu_le = now() - make_interval(days => ?),"
                    + " repondu_par = d.demandeur_id FROM demande d"
                    + " WHERE d.id = co.demande_id AND co.demande_id = ?"
                    + " AND co.repondu_le IS NULL AND co.clos_le IS NULL")) {
      ps.setInt(1, joursAvant);
      ps.setLong(2, demande);
      ps.executeUpdate();
    }
  }

  /**
   * Frais de dossier payés il y a {@code joursAvant} jours (départ du délai, US-05.6) : recule le
   * paiement des frais existant, ou en inscrit un payé à cette date.
   */
  public static void fraisPayesIlYA(long demande, int joursAvant) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement maj =
            c.prepareStatement(
                "UPDATE paiement SET date_paiement = now() - make_interval(days => ?)"
                    + " WHERE demande_id = ? AND objet IN ('FRAIS_DOSSIER', 'ATTESTATION')"
                    + " AND statut = 'paye'")) {
      maj.setInt(1, joursAvant);
      maj.setLong(2, demande);
      if (maj.executeUpdate() > 0) {
        return;
      }
      try (PreparedStatement ps =
          c.prepareStatement(
              "INSERT INTO paiement (demande_id, objet, moyen, montant_gnf, statut, date_paiement)"
                  + " SELECT d.id, 'FRAIS_DOSSIER', 'TRESORPAY', 1000, 'paye',"
                  + " now() - make_interval(days => ?) FROM demande d WHERE d.id = ?")) {
        ps.setInt(1, joursAvant);
        ps.setLong(2, demande);
        ps.executeUpdate();
      }
    }
  }

  /** Recule au nombre de jours donné le dernier passage de la demande à ce statut (historique). */
  public static void statutIlYA(long demande, String statut, int joursAvant) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "UPDATE historique_statut_demande SET created_at = now() - make_interval(days => ?)"
                    + " WHERE id = (SELECT max(id) FROM historique_statut_demande"
                    + " WHERE demande_id = ? AND nouveau_statut = ?::statut_demande)")) {
      ps.setInt(1, joursAvant);
      ps.setLong(2, demande);
      ps.setString(3, statut);
      ps.executeUpdate();
    }
  }

  /** Date de dépôt de la demande ramenée à {@code joursAvant} jours. */
  public static void deposeeIlYA(long demande, int joursAvant) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "UPDATE demande SET date_depot = now() - make_interval(days => ?) WHERE id = ?")) {
      ps.setInt(1, joursAvant);
      ps.setLong(2, demande);
      ps.executeUpdate();
    }
  }

  /**
   * Nombre d'événements notifiés (un e-mail par événement ; chaque événement écrit aussi un SMS et
   * une notification interne selon ses canaux, US-07.2).
   */
  public static int notifications(long demande, String modele) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "SELECT count(*) FROM notification WHERE demande_id = ? AND modele = ?"
                    + " AND canal = 'email'")) {
      ps.setLong(1, demande);
      ps.setString(2, modele);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getInt(1);
    }
  }

  /**
   * US-05.3 : pour une demande recevable dont le document requiert des avis, la fait passer à
   * l'instruction, inscrit un avis favorable de chaque profil requis (persona du seed) et la passe
   * à « avis rendu ». Sans avis requis, la demande reste recevable. Puis le circuit du décret
   * (US-02.13) : avis favorable de chaque instance requise et transmission du Secrétaire général,
   * s'ils sont requis ({@link #circuitDuDecret}). Renvoie le nombre d'avis techniques inscrits.
   */
  public static int avisRendus(long demande) throws SQLException {
    int n = avisTechniquesRendus(demande);
    circuitDuDecret(demande);
    return n;
  }

  /**
   * US-02.13 : pour une demande qui attend la décision, avis favorable de chaque instance requise
   * par la fiche du dépôt (copie interne fictive, agent du service instructeur) puis, si le
   * document passe par le parapheur, transmission au signataire par le Secrétaire général. Les
   * gardes de la base s'appliquent (V51).
   */
  public static void circuitDuDecret(long demande) throws SQLException {
    avisInstances(demande, true);
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO visa_secretaire_general (demande_id, action, auteur_id)"
                    + " SELECT ?, 'transmise', u.id FROM utilisateur u JOIN profil p"
                    + " ON p.id = u.profil_id WHERE p.code = 'SECRETAIRE_GENERAL'"
                    + " AND fn_au_parapheur(?) ORDER BY u.id LIMIT 1")) {
      ps.setLong(1, demande);
      ps.setLong(2, demande);
      ps.executeUpdate();
    }
    decretEnregistre(demande);
  }

  /**
   * US-02.12 : pour un titre attribué par décret présidentiel transmis par le Secrétaire général,
   * délibération adoptée du Conseil des ministres et décret enregistrés par le premier agent du
   * profil qui porte le signataire (copies internes fictives). Sans effet pour un autre document.
   */
  public static void decretEnregistre(long demande) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement requis =
            c.prepareStatement(
                "SELECT fn_decret_requis(d.id) AND COALESCE(fn_attend_decision(d.id), false)"
                    + " AND fn_avis_instances_manquants(d.id) = 0"
                    + " AND (NOT fn_visa_requis(d.id) OR fn_dernier_visa(d.id) = 'transmise'),"
                    + " (SELECT u.id FROM utilisateur u WHERE u.profil_id = d.signataire_profil_id"
                    + " ORDER BY u.id LIMIT 1) FROM demande d WHERE d.id = ?");
        PreparedStatement copie =
            c.prepareStatement(
                "INSERT INTO piece_jointe (demande_id, type_piece, nom_fichier, mime_type,"
                    + " taille_octets, empreinte_sha256, stockage_cle, depose_par, interne)"
                    + " VALUES (?, 'COPIE_AVIS_INSTANCE', 'acte.pdf', 'application/pdf', 1000,"
                    + " repeat('c', 64), 'tests/' || gen_random_uuid(), ?, true) RETURNING id");
        PreparedStatement acte =
            c.prepareStatement(
                "INSERT INTO acte_presidentiel (demande_id, nature, adopte, numero, date_acte,"
                    + " motif, piece_jointe_id, enregistre_par) VALUES (?, ?, ?, ?,"
                    + " fn_aujourdhui_conakry(), ?, ?, ?)")) {
      requis.setLong(1, demande);
      ResultSet rs = requis.executeQuery();
      if (!rs.next() || !rs.getBoolean(1)) {
        return;
      }
      long agent = rs.getLong(2);
      String[][] actes = {
        {"conseil_ministres", "true", null, "Projet de décret adopté en Conseil des ministres."},
        {"decret", null, "D/2026/" + demande + "/PRG/SGG", null}
      };
      for (String[] a : actes) {
        copie.setLong(1, demande);
        copie.setLong(2, agent);
        ResultSet p = copie.executeQuery();
        p.next();
        acte.setLong(1, demande);
        acte.setString(2, a[0]);
        if (a[1] == null) {
          acte.setNull(3, java.sql.Types.BOOLEAN);
        } else {
          acte.setBoolean(3, Boolean.parseBoolean(a[1]));
        }
        acte.setString(4, a[2]);
        acte.setString(5, a[3]);
        acte.setLong(6, p.getLong(1));
        acte.setLong(7, agent);
        acte.executeUpdate();
      }
    }
  }

  /**
   * Avis de chaque instance requise encore attendue (copie interne fictive, enregistré par le
   * premier agent du service instructeur), du sens donné. Renvoie le nombre d'avis inscrits.
   */
  public static int avisInstances(long demande, boolean favorable) throws SQLException {
    int n = 0;
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement attendues =
            c.prepareStatement(
                "SELECT r.instance_id, (SELECT u.id FROM demande d"
                    + " JOIN version_document v ON v.id = d.version_document_id"
                    + " JOIN service_instructeur s ON s.code = v.service_registre"
                    + " JOIN utilisateur u ON u.profil_id = s.profil_id"
                    + " WHERE d.id = ? ORDER BY u.id LIMIT 1)"
                    + " FROM unnest(fn_instances_requises(?)) AS r(instance_id)"
                    + " WHERE NOT EXISTS (SELECT 1 FROM avis_instance a WHERE a.demande_id = ?"
                    + " AND a.instance_id = r.instance_id)");
        PreparedStatement copie =
            c.prepareStatement(
                "INSERT INTO piece_jointe (demande_id, type_piece, nom_fichier, mime_type,"
                    + " taille_octets, empreinte_sha256, stockage_cle, depose_par, interne)"
                    + " VALUES (?, 'COPIE_AVIS_INSTANCE', 'avis.pdf', 'application/pdf', 1000,"
                    + " repeat('b', 64), 'tests/' || gen_random_uuid(), ?, true) RETURNING id");
        PreparedStatement avis =
            c.prepareStatement(
                "INSERT INTO avis_instance (demande_id, instance_id, favorable, date_avis, motif,"
                    + " piece_jointe_id, enregistre_par) VALUES (?, ?, ?, fn_aujourdhui_conakry(),"
                    + " 'Avis de l''instance : dossier conforme.', ?, ?)")) {
      attendues.setLong(1, demande);
      attendues.setLong(2, demande);
      attendues.setLong(3, demande);
      ResultSet rs = attendues.executeQuery();
      while (rs.next()) {
        short instance = rs.getShort(1);
        long agent = rs.getLong(2);
        copie.setLong(1, demande);
        copie.setLong(2, agent);
        ResultSet p = copie.executeQuery();
        p.next();
        avis.setLong(1, demande);
        avis.setShort(2, instance);
        avis.setBoolean(3, favorable);
        avis.setLong(4, p.getLong(1));
        avis.setLong(5, agent);
        n += avis.executeUpdate();
      }
    }
    return n;
  }

  /** Avis techniques des profils requis (US-05.3), sans le circuit du décret. */
  public static int avisTechniquesRendus(long demande) throws SQLException {
    if (avisRequis(demande) == 0) {
      return 0;
    }
    changerStatut(demande, "en_instruction");
    int n;
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps =
            c.prepareStatement(
                "INSERT INTO avis_decision (demande_id, auteur_id, nature, sens, motif)"
                    + " SELECT d.id, (SELECT u.id FROM utilisateur u WHERE u.profil_id ="
                    + " r.profil_id ORDER BY u.id LIMIT 1), 'avis', 'favorable',"
                    + " 'Avis favorable : dossier technique conforme.' FROM demande d,"
                    + " unnest(fn_avis_requis(d.id)) AS r(profil_id) WHERE d.id = ?")) {
      ps.setLong(1, demande);
      n = ps.executeUpdate();
    }
    changerStatut(demande, "avis_rendu");
    return n;
  }

  /** Nombre d'avis requis pour la demande : ceux de la fiche en vigueur à son dépôt (V18). */
  public static int avisRequis(long demande) throws SQLException {
    try (Connection c = BaseDeDonneesDeTest.connexionOwner();
        PreparedStatement ps = c.prepareStatement("SELECT cardinality(fn_avis_requis(?))")) {
      ps.setLong(1, demande);
      ResultSet rs = ps.executeQuery();
      rs.next();
      return rs.getInt(1);
    }
  }
}
