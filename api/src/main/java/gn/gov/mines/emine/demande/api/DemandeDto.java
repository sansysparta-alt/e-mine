package gn.gov.mines.emine.demande.api;

import gn.gov.mines.emine.demande.domaine.DemandeDetail;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

/**
 * Demande telle que publiée par l'API. Les champs facultatifs sont à plat (et non des objets
 * imbriqués) pour que le client TypeScript généré reflète exactement leur nullabilité.
 *
 * @param numero {@code DEM-AAAA-NNNNNN}, attribué au dépôt ; {@code null} pour un brouillon
 * @param fraisPayes frais de dossier (ou attestation) payés, affiché « Frais payés »
 * @param paiementEnVerification la somme attendue (frais ou droits) est en cours de vérification
 *     par le service financier (virement déclaré, montant à vérifier) : rien à payer pour l'instant
 *     (US-04.7)
 * @param motifRejet motif de la non-recevabilité ou du rejet, {@code null} sinon
 * @param etapeDepuis entrée dans le statut actuel : l'écran affiche « En attente depuis N jours »
 * @param aTraiterParMoi la demande attend une action du profil connecté (règle « À traiter » de
 *     l'API) : l'écran adapte le libellé et le ton du statut sans recoder la règle
 * @param passages nombre de fois où un agent a passé le dossier à l'étape actuelle
 * @param bloque dossier passé au moins 3 fois à cette étape : signalé « Bloqué » aux décideurs
 * @param enRetard dossier en cours dont le délai du catalogue est dépassé (calculé par l'API)
 * @param joursRestants dossier en cours : jours restants sur le délai du catalogue, hors suspension
 *     (négatif = jours de retard), {@code null} sinon (US-05.6)
 * @param procheDepassement il reste au plus le seuil paramétré du délai (20 % et 2 jours au moins
 *     par défaut), sans retard ni pause
 * @param delaiSuspendu le délai est en pause (complément en cours, ou droits attendus)
 * @param motifSuspension motif de la pause : {@code complement} ou {@code droits}
 * @param delaiDemarre le délai a commencé (frais payés) ; sinon il attend le paiement des frais
 */
record DemandeDto(
    long id,
    @Schema(nullable = true) String numero,
    String statut,
    String typeDocumentCode,
    @Schema(description = "Sigle officiel du document (PR, PESI…), affiché à la place du code")
        String sigle,
    @Schema(description = "Libellé du document dans la fiche du dépôt (français)")
        String libelleDocument,
    @Schema(nullable = true, description = "Le même en anglais") String libelleDocumentEn,
    Demandeur demandeur,
    @Schema(nullable = true) Short prefectureId,
    @Schema(nullable = true) String prefectureNom,
    @Schema(nullable = true) String substanceCode,
    @Schema(nullable = true) String substanceLibelle,
    @Schema(nullable = true) BigDecimal superficieHa,
    Instant creeLe,
    @Schema(nullable = true) Instant deposeLe,
    boolean fraisPayes,
    boolean paiementEnVerification,
    @Schema(nullable = true) String motifRejet,
    Instant etapeDepuis,
    boolean aTraiterParMoi,
    int passages,
    boolean bloque,
    boolean enRetard,
    @Schema(nullable = true) Integer joursRestants,
    boolean procheDepassement,
    boolean delaiSuspendu,
    @Schema(
            nullable = true,
            allowableValues = {"complement", "droits"})
        String motifSuspension,
    boolean delaiDemarre,
    @Schema(
            description =
                "Le document délivré a été révoqué : la demande reste délivrée dans le circuit,"
                    + " mais s'affiche « Document révoqué » partout")
        boolean documentRevoque,
    @Schema(
            nullable = true,
            allowableValues = {"avis-instances", "renvoi", "visa", "conseil-ministres", "decret"},
            description =
                "Demande qui attend la décision (US-02.13) : avis des instances consultées à"
                    + " enregistrer, dossier renvoyé par le Secrétaire général au service"
                    + " instructeur, ou dossier au parapheur du Secrétaire général ; titre"
                    + " attribué par décret (US-02.12) : délibération du Conseil des ministres,"
                    + " puis décret à enregistrer ; absent sinon")
        String etapeCircuit,
    @Schema(
            description =
                "Un avis conforme (Comité technique des titres) est défavorable : seul le rejet"
                    + " motivé reste possible (profils internes)")
        boolean avisConformeDefavorable,
    @Schema(
            description =
                "Titre attribué par décret présidentiel (PEI, PESI, CM ; US-02.12) : la décision"
                    + " est le décret, la notice d'enregistrement est scellée par la plateforme"
                    + " ; aucun vocabulaire de signature à l'écran")
        boolean parDecret,
    @Schema(
            description =
                "L'avis technique du profil connecté est attendu (« Avis à rendre », US-05.3) ;"
                    + " faux quand l'action attendue est d'enregistrer l'avis des instances")
        boolean avisARendreParMoi,
    @Schema(
            nullable = true,
            description =
                "Droits attendus avec un délai de paiement en jours ouvrables (décret"
                    + " D/2014/012, US-02.16) ; absent sinon")
        DelaiDroitsDemandeDto delaiDroits,
    @Schema(
            nullable = true,
            description =
                "Étape en cours dans le circuit (« Étape 3 sur 6 »), d'après la frise de suivi ;"
                    + " dernière étape pour une demande délivrée ; absente pour un brouillon, une"
                    + " demande rejetée ou archivée")
        Avancement avancement) {

  /** Rang de l'étape en cours parmi les étapes qui s'appliquent au document. */
  record Avancement(int etape, int total) {}

  /** Auteur de la demande. */
  record Demandeur(
      String prenom, String nom, String email, @Schema(nullable = true) String organisation) {}

  static DemandeDto depuis(DemandeDetail d) {
    return new DemandeDto(
        d.id(),
        d.numero(),
        d.statut(),
        d.typeDocumentCode(),
        d.sigle(),
        d.libelleDocument(),
        d.libelleDocumentEn(),
        new Demandeur(
            d.demandeur().prenom(),
            d.demandeur().nom(),
            d.demandeur().email(),
            d.demandeur().organisation()),
        d.prefectureId(),
        d.prefectureNom(),
        d.substanceCode(),
        d.substanceLibelle(),
        d.superficieHa(),
        d.creeLe(),
        d.deposeLe(),
        d.fraisPayes(),
        d.paiementEnVerification(),
        d.motifRejet(),
        d.etapeDepuis(),
        d.aTraiterParMoi(),
        d.passages(),
        d.bloque(),
        d.enRetard(),
        d.joursRestants(),
        d.procheDepassement(),
        d.delaiSuspendu(),
        d.motifSuspension(),
        d.delaiDemarre(),
        d.documentRevoque(),
        d.circuit() == null ? null : d.circuit().etapeEnCours(),
        d.avisConformeDefavorable(),
        d.circuit() != null && d.circuit().decretRequis(),
        d.avisARendreParMoi(),
        d.delaiDroits() == null
            ? null
            : new DelaiDroitsDemandeDto(
                d.delaiDroits().echeance(),
                d.delaiDroits().joursOuvrablesRestants(),
                d.delaiDroits().depasse()),
        d.avancement() == null
            ? null
            : new Avancement(d.avancement().etape(), d.avancement().total()));
  }

  /**
   * Délai de paiement des droits (US-02.16).
   *
   * @param echeance dernier jour pour payer (heure de Conakry)
   * @param joursOuvrablesRestants jours ouvrables d'ici l'échéance (négatif : dépassée)
   * @param depasse « Délai de paiement dépassé » : le guichet unique peut prononcer le rejet motivé
   */
  public record DelaiDroitsDemandeDto(
      LocalDate echeance, int joursOuvrablesRestants, boolean depasse) {}
}
