package gn.gov.mines.emine.catalogue;

import java.util.List;

/**
 * Document du catalogue (l'un des 15), avec ses tarifs en vigueur. API publique du module {@code
 * catalogue} : le module {@code demande} s'en sert pour le formulaire et le dépôt.
 *
 * @param id identifiant {@code type_document.id}
 * @param code code à 3 lettres (PEX, COR…)
 * @param libelleFr libellé de l'application (D2)
 * @param libelleEn libellé anglais, {@code null} s'il n'est pas encore renseigné
 * @param famille workflow du document (Titres miniers, Attestations…)
 * @param delaiJours délai réglementaire de traitement
 * @param piecesRequises pièces clés, découpées depuis {@code type_document.pieces_cles}
 * @param signataire signataire paramétré dans le catalogue (D4), libellé affiché
 * @param signataireProfil code du profil qui décide et signe ce document (D4, V9), par exemple
 *     {@code MINISTRE}
 * @param tarifs montants en vigueur, en GNF entiers
 * @param piecesRequisesEn pièces en anglais, dans le même ordre (vide : repli sur le français)
 * @param instruitParEn service instructeur en anglais, ou {@code null}
 * @param actif document proposé au dépôt ; un document retiré du catalogue (US-02.2) ne se dépose
 *     plus, mais ses demandes en cours vont à leur terme
 * @param avisInstances instances consultées sans compte dont l'avis est requis avant la décision,
 *     enregistré par le service instructeur (V50, L7-Q8), dans l'ordre de la fiche
 * @param visaSecretaireGeneral le dossier passe par le parapheur du Secrétaire général avant la
 *     décision (document du Ministre ou du Président, V50)
 */
public record TypeDocument(
    short id,
    String code,
    String libelleFr,
    String libelleEn,
    Famille famille,
    int delaiJours,
    boolean renouvelable,
    List<String> piecesRequises,
    String instruitPar,
    String signataire,
    String signataireProfil,
    Tarifs tarifs,
    List<AvisRequis> avisRequis,
    boolean actif,
    List<String> piecesRequisesEn,
    String instruitParEn,
    String sigle,
    String categorie,
    String serviceRegistre,
    boolean valeursProvisoires,
    Integer dureeValiditeMois,
    List<InstanceAvis> avisInstances,
    boolean visaSecretaireGeneral) {

  public TypeDocument {
    piecesRequises = List.copyOf(piecesRequises);
    avisRequis = List.copyOf(avisRequis);
    avisInstances = avisInstances == null ? List.of() : List.copyOf(avisInstances);
    piecesRequisesEn = piecesRequisesEn == null ? List.of() : List.copyOf(piecesRequisesEn);
  }

  /**
   * Avis technique motivé requis avant la décision (US-05.3, table {@code type_document_avis}).
   *
   * @param profilCode profil qui rend l'avis ({@code DNM}, {@code GEOLOGUE}, {@code INSPECTEUR})
   * @param libelle libellé du profil
   */
  public record AvisRequis(String profilCode, String libelle) {}

  /**
   * Instance consultée sans compte (Comité technique des titres, Commission nationale des Mines,
   * Service juridique ; table {@code instance_avis}, V50).
   *
   * @param code {@code COMITE_TECHNIQUE}, {@code COMMISSION_NATIONALE}, {@code SERVICE_JURIDIQUE}
   * @param conforme avis conforme : défavorable, il n'ouvre que le rejet motivé
   */
  public record InstanceAvis(String code, String libelleFr, String libelleEn, boolean conforme) {}

  /** Codes des instances dont l'avis est requis, dans l'ordre de la fiche. */
  public List<String> codesInstances() {
    return avisInstances.stream().map(InstanceAvis::code).toList();
  }

  /** Codes des profils dont l'avis est requis, dans l'ordre du catalogue. */
  public List<String> profilsAvis() {
    return avisRequis.stream().map(AvisRequis::profilCode).toList();
  }

  /** Workflow (famille) du document. */
  public record Famille(String code, String libelle) {}

  /**
   * Tarifs en vigueur (version active la plus récente, date d'effet passée), en GNF entiers ;
   * {@code null} si le document n'a pas ce tarif.
   */
  public record Tarifs(Long fraisDossierGnf, Long droitsGnf, Long attestationGnf) {

    /** Montant à payer au dépôt : frais de dossier, ou paiement unique d'une attestation. */
    public Long aPayerAuDepotGnf() {
      return fraisDossierGnf != null ? fraisDossierGnf : attestationGnf;
    }
  }
}
