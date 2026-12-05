package gn.gov.mines.emine.catalogue.domaine;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * Une version de la fiche d'un document du catalogue (US-02.2, V18) : proposée par
 * l'administrateur, approuvée ou refusée par le Ministre.
 *
 * @param numero numéro de version (v1, v2…), attribué par la base
 * @param statut {@code a_valider}, {@code programmee}, {@code publiee}, {@code remplacee}, {@code
 *     refusee} ou {@code retiree}
 * @param motif objet de la modification (motif de la désactivation le cas échéant)
 * @param proposeePar nom de l'administrateur, {@code null} pour la version initiale
 * @param decideePar nom de la personne qui a approuvé, refusé ou retiré
 * @param dateEffet jour d'entrée en vigueur de la fiche et de son barème (US-02.15, heure de
 *     Conakry)
 */
public record VersionFiche(
    int numero,
    String statut,
    ContenuFiche contenu,
    String motif,
    String proposeePar,
    Instant proposeeLe,
    String decideePar,
    Instant decideeLe,
    String motifRefus,
    LocalDate dateEffet) {

  public static final String A_VALIDER = "a_valider";
  public static final String PROGRAMMEE = "programmee";
  public static final String PUBLIEE = "publiee";
  public static final String REMPLACEE = "remplacee";
  public static final String REFUSEE = "refusee";
  public static final String RETIREE = "retiree";

  /** Versions publiées une fois (en vigueur ou remplacées) : l'historique de la fiche. */
  public boolean aEteEnVigueur() {
    return PUBLIEE.equals(statut) || REMPLACEE.equals(statut);
  }

  /** Versions approuvées par le Ministre (programmées comprises) : référence des changements. */
  public boolean aEteApprouvee() {
    return aEteEnVigueur() || PROGRAMMEE.equals(statut);
  }

  /**
   * Contenu d'une fiche.
   *
   * @param pieces pièces requises, dans l'ordre
   * @param signataire titre du signataire (D4) : Ministre, Directeur national des Mines…
   * @param avis profils qui rendent un avis technique avant la décision, dans l'ordre
   * @param actif document proposé au dépôt
   * @param fraisDossierGnf barème en GNF entiers (US-02.3), {@code null} si le document n'a pas cet
   *     objet de paiement ; de même pour les droits et l'attestation
   * @param sigle sigle officiel affiché partout (PR, PESI, AECP…, décision L7-Q4) ; le code
   *     technique ne change jamais
   * @param categorie catégorie du catalogue ({@link #CATEGORIES})
   * @param serviceRegistre service qui tient le registre : {@code CPDM} ou {@code DNM}
   * @param valeursProvisoires pièces, délai et frais provisoires, à confirmer par le Ministère
   * @param dureeValiditeMois durée de validité du document délivré, en mois ; {@code null} : à
   *     confirmer (V47)
   * @param instances instances consultées sans compte dont l'avis est requis, dans l'ordre (V50)
   * @param visaSecretaireGeneral parapheur du Secrétaire général avant la décision : suit le
   *     signataire (Ministre, Président), posé par la base ; ignoré dans une proposition
   */
  public record ContenuFiche(
      String libelleFr,
      String libelleEn,
      List<String> pieces,
      int delaiJours,
      String instruitPar,
      String signataire,
      List<Profil> avis,
      boolean actif,
      Long fraisDossierGnf,
      Long droitsGnf,
      Long attestationGnf,
      List<String> piecesEn,
      String instruitParEn,
      String sigle,
      String categorie,
      String serviceRegistre,
      boolean valeursProvisoires,
      Integer dureeValiditeMois,
      List<InstanceConsultee> instances,
      boolean visaSecretaireGeneral) {

    /** Catégories du catalogue selon le décret D/2014/012 (V44), dans l'ordre d'affichage. */
    public static final List<String> CATEGORIES =
        List.of("TITRES_CPDM", "AUTORISATIONS_DNM", "EXPLOSIFS", "AUTRES");

    /** Services qui tiennent un registre (décret D/2014/012). */
    public static final List<String> SERVICES_REGISTRE = List.of("CPDM", "DNM");

    public ContenuFiche {
      pieces = List.copyOf(pieces);
      avis = List.copyOf(avis);
      piecesEn = piecesEn == null ? List.of() : List.copyOf(piecesEn);
      instances = instances == null ? List.of() : List.copyOf(instances);
    }
  }

  /**
   * Instance consultée sans compte (Comité technique des titres, Commission nationale des Mines,
   * Service juridique), désignée par son code et ses libellés français et anglais.
   *
   * @param conforme avis conforme : défavorable, il n'ouvre que le rejet motivé
   */
  public record InstanceConsultee(
      String code, String libelle, String libelleEn, boolean conforme) {}

  /** Profil désigné par son code et son libellé. */
  public record Profil(String code, String libelle) {}
}
