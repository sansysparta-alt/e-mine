package gn.gov.mines.emine.demande.domaine;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

/**
 * Demande lue en base (visible selon la RLS), avec son demandeur et ses référentiels.
 *
 * @param numero {@code DEM-AAAA-NNNNNN}, {@code null} tant que la demande est un brouillon (V5)
 * @param statut statut de la base ({@code brouillon}, {@code deposee}…)
 * @param fraisPayes frais de dossier (ou attestation) payés : condition de la recevabilité (V8)
 * @param paiementEnVerification la somme attendue à ce stade (frais ou droits) a fait l'objet d'un
 *     paiement en cours de vérification (virement déclaré, montant à vérifier) : le demandeur n'a
 *     rien à payer pour l'instant (US-04.7)
 * @param motifRejet motif communiqué au demandeur si la demande est rejetée, sinon {@code null}
 * @param etapeDepuis entrée dans le statut actuel (dernier changement de statut), pour le temps
 *     d'attente à l'étape
 * @param aTraiterParMoi la demande attend une action du profil connecté (règle « À traiter »)
 * @param passages nombre de fois où le dossier a été passé à l'étape actuelle (0 pour un usager)
 * @param bloque dossier en cours passé au moins {@link Passage#SEUIL_BLOCAGE} fois à cette étape
 * @param joursRestants dossier en cours : jours restants sur le délai du catalogue, hors suspension
 *     (négatif = jours de retard) ; {@code null} sinon (US-05.6)
 * @param procheDepassement dossier en cours proche du dépassement ({@link RegleDelais})
 * @param delaiSuspendu dossier en cours dont le délai est en pause (complément, droits attendus)
 * @param motifSuspension motif de la pause : {@code complement} ou {@code droits} ; {@code null}
 *     sans pause
 * @param delaiDemarre le délai du catalogue a commencé (au paiement des frais, selon le
 *     paramétrage, {@link RegleDelais})
 * @param enRetard dossier en cours dont le délai du catalogue est dépassé ({@link RegleDelais}) :
 *     même règle que l'indicateur et le filtre « en retard »
 * @param avisRequis la fiche du dépôt demande des avis techniques : la frise et l'avancement
 *     comptent l'étape « Instruction » (US-07.6)
 * @param sigle sigle officiel du document (L7-Q4), celui de la fiche du dépôt, à défaut celui de la
 *     fiche en vigueur ; affiché à la place du code technique
 * @param libelleDocument libellé du document dans la fiche du dépôt, à défaut dans la fiche en
 *     vigueur : sert quand la fiche a été retirée du catalogue
 * @param libelleDocumentEn le même en anglais, {@code null} s'il n'est pas traduit
 * @param avisConformeDefavorable un avis conforme (Comité technique des titres) est défavorable :
 *     seul le rejet motivé reste possible (US-02.13)
 * @param avisARendreParMoi l'avis technique du profil connecté est attendu (US-05.3) ; faux quand
 *     l'action attendue est d'enregistrer l'avis des instances (guichet, US-02.13)
 * @param circuit avis des instances consultées et parapheur du Secrétaire général de la fiche du
 *     dépôt (US-02.13) : étapes de la frise et de l'avancement
 * @param delaiDroits droits attendus avec un délai de paiement (V57, L7-Q10) ; {@code null} sinon
 */
public record DemandeDetail(
    long id,
    String numero,
    String statut,
    String typeDocumentCode,
    String sigle,
    String libelleDocument,
    String libelleDocumentEn,
    Demandeur demandeur,
    Short prefectureId,
    String prefectureNom,
    String substanceCode,
    String substanceLibelle,
    BigDecimal superficieHa,
    Instant creeLe,
    Instant deposeLe,
    boolean fraisPayes,
    boolean paiementEnVerification,
    String motifRejet,
    Instant etapeDepuis,
    boolean aTraiterParMoi,
    int passages,
    boolean bloque,
    boolean enRetard,
    Integer joursRestants,
    boolean procheDepassement,
    boolean delaiSuspendu,
    String motifSuspension,
    boolean delaiDemarre,
    String origineComplement,
    boolean avisRequis,
    boolean documentRevoque,
    RegleSuivi.Circuit circuit,
    boolean avisConformeDefavorable,
    boolean avisARendreParMoi,
    DelaiDroits delaiDroits,
    RegleSuivi.Avancement avancement) {

  /** La même demande, avec son avancement dans le circuit (calculé avec le catalogue). */
  public DemandeDetail avec(RegleSuivi.Avancement a) {
    return new DemandeDetail(
        id,
        numero,
        statut,
        typeDocumentCode,
        sigle,
        libelleDocument,
        libelleDocumentEn,
        demandeur,
        prefectureId,
        prefectureNom,
        substanceCode,
        substanceLibelle,
        superficieHa,
        creeLe,
        deposeLe,
        fraisPayes,
        paiementEnVerification,
        motifRejet,
        etapeDepuis,
        aTraiterParMoi,
        passages,
        bloque,
        enRetard,
        joursRestants,
        procheDepassement,
        delaiSuspendu,
        motifSuspension,
        delaiDemarre,
        origineComplement,
        avisRequis,
        documentRevoque,
        circuit,
        avisConformeDefavorable,
        avisARendreParMoi,
        delaiDroits,
        a);
  }

  public boolean estBrouillon() {
    return "brouillon".equals(statut);
  }

  /**
   * Délai de paiement des droits (V57, décret D/2014/012, L7-Q10) : jours ouvrables, rappel à
   * l'usager avant l'échéance, puis dossier signalé au guichet unique, qui décide du rejet motivé.
   *
   * @param echeance dernier jour pour payer (heure de Conakry)
   * @param joursOuvrablesRestants jours ouvrables d'ici l'échéance (négatif : dépassée)
   * @param depasse échéance passée sans paiement des droits en cours ni payé : « Délai de paiement
   *     dépassé »
   */
  public record DelaiDroits(LocalDate echeance, int joursOuvrablesRestants, boolean depasse) {}

  /** Auteur de la demande et son organisation éventuelle. */
  public record Demandeur(long id, String prenom, String nom, String email, String organisation) {}
}
