package gn.gov.mines.emine.catalogue;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * Document du catalogue tel que publié par l'API : fiche en vigueur (catalogue public) ou fiche
 * d'une demande (module {@code demande}).
 *
 * @param piecesRequisesEn pièces en anglais, dans le même ordre (vide : afficher le français)
 * @param instruitParEn service instructeur en anglais ({@code null} : afficher le français)
 * @param sigle sigle officiel à afficher (PR, PESI…) ; {@code code} reste l'identifiant technique
 * @param categorie catégorie du décret : TITRES_CPDM, AUTORISATIONS_DNM, EXPLOSIFS, AUTRES
 * @param serviceRegistre service qui tient le registre : CPDM ou DNM
 * @param valeursProvisoires pièces, délai et frais provisoires, à confirmer par le Ministère
 * @param dureeValiditeMois durée de validité du document délivré, en mois ; vide : à confirmer
 * @param avisInstances instances consultées sans compte dont l'avis est requis avant la décision,
 *     enregistré par le service instructeur (V50)
 * @param visaSecretaireGeneral le dossier passe par le parapheur du Secrétaire général avant la
 *     décision (document du Ministre ou du Président)
 */
public record TypeDocumentDto(
    String code,
    String libelleFr,
    @Schema(nullable = true) String libelleEn,
    Famille famille,
    int delaiJours,
    boolean renouvelable,
    List<String> piecesRequises,
    String instruitPar,
    String signataire,
    Tarifs tarifs,
    List<AvisRequis> avisRequis,
    List<String> piecesRequisesEn,
    @Schema(nullable = true) String instruitParEn,
    String sigle,
    String categorie,
    String serviceRegistre,
    boolean valeursProvisoires,
    @Schema(nullable = true) Integer dureeValiditeMois,
    List<InstanceAvisDto> avisInstances,
    boolean visaSecretaireGeneral) {

  public record Famille(String code, String libelle) {}

  /**
   * Instance consultée sans compte (V50).
   *
   * @param conforme avis conforme : défavorable, il n'ouvre que le rejet motivé
   */
  public record InstanceAvisDto(
      String code, String libelleFr, String libelleEn, boolean conforme) {}

  /** Avis technique motivé requis avant la décision (US-05.3), dans l'ordre du catalogue. */
  public record AvisRequis(String profil, String libelle) {}

  /** Montants en GNF entiers ; {@code null} si le document n'a pas ce tarif. */
  public record Tarifs(
      @Schema(nullable = true) Long fraisDossierGnf,
      @Schema(nullable = true) Long droitsGnf,
      @Schema(nullable = true) Long attestationGnf,
      @Schema(nullable = true) Long aPayerAuDepotGnf) {}

  public static TypeDocumentDto depuis(TypeDocument t) {
    return new TypeDocumentDto(
        t.code(),
        t.libelleFr(),
        t.libelleEn(),
        new Famille(t.famille().code(), t.famille().libelle()),
        t.delaiJours(),
        t.renouvelable(),
        t.piecesRequises(),
        t.instruitPar(),
        t.signataire(),
        new Tarifs(
            t.tarifs().fraisDossierGnf(),
            t.tarifs().droitsGnf(),
            t.tarifs().attestationGnf(),
            t.tarifs().aPayerAuDepotGnf()),
        t.avisRequis().stream().map(a -> new AvisRequis(a.profilCode(), a.libelle())).toList(),
        t.piecesRequisesEn(),
        t.instruitParEn(),
        t.sigle(),
        t.categorie(),
        t.serviceRegistre(),
        t.valeursProvisoires(),
        t.dureeValiditeMois(),
        t.avisInstances().stream()
            .map(i -> new InstanceAvisDto(i.code(), i.libelleFr(), i.libelleEn(), i.conforme()))
            .toList(),
        t.visaSecretaireGeneral());
  }
}
