package gn.gov.mines.emine.catalogue.domaine;

import gn.gov.mines.emine.catalogue.domaine.VersionFiche.ContenuFiche;
import gn.gov.mines.emine.catalogue.domaine.VersionFiche.Profil;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Règles de la fiche d'un document (US-02.2) : forme des pièces, changements d'une version par
 * rapport à la fiche en vigueur (ancienne et nouvelle valeur, affichées au Ministre), et action
 * attendue de chaque profil sur une proposition.
 */
public final class RegleFiche {

  /** Nombre de pièces requises d'une fiche. */
  public static final int PIECES_MAX = 20;

  /** Longueur d'une pièce (la virgule sépare les pièces dans {@code pieces_cles}). */
  public static final int PIECE_MAX = 200;

  private RegleFiche() {}

  /**
   * Pièces saisies, nettoyées (espaces, lignes vides, doublons sans tenir compte de la casse) ;
   * vide si une pièce contient une virgule ou dépasse la longueur, ou si la liste est vide ou trop
   * longue.
   */
  public static Optional<List<String>> pieces(List<String> saisies) {
    LinkedHashSet<String> vues = new LinkedHashSet<>();
    List<String> pieces = new ArrayList<>();
    for (String s : saisies == null ? List.<String>of() : saisies) {
      String p = s == null ? "" : s.strip().replaceAll("\\s+", " ");
      if (p.isEmpty()) {
        continue;
      }
      if (p.contains(",") || p.length() < 2 || p.length() > PIECE_MAX) {
        return Optional.empty();
      }
      if (vues.add(p.toLowerCase(Locale.FRENCH))) {
        pieces.add(p);
      }
    }
    return pieces.isEmpty() || pieces.size() > PIECES_MAX
        ? Optional.empty()
        : Optional.of(List.copyOf(pieces));
  }

  /**
   * Pièces en anglais (US-02.9) : aucune (repli sur le français), ou une traduction pour chaque
   * pièce française, dans le même ordre ; vide si la liste est incomplète ou mal formée.
   */
  public static Optional<List<String>> piecesEn(List<String> saisies, int nombreFr) {
    List<String> nettes =
        (saisies == null ? List.<String>of() : saisies)
            .stream().map(p -> p == null ? "" : p.strip().replaceAll("\\s+", " ")).toList();
    if (nettes.stream().allMatch(String::isEmpty)) {
      return Optional.of(List.of());
    }
    if (nettes.size() != nombreFr
        || nettes.stream()
            .anyMatch(p -> p.contains(",") || p.length() < 2 || p.length() > PIECE_MAX)) {
      return Optional.empty();
    }
    return Optional.of(List.copyOf(nettes));
  }

  /** Pièces au format de la base ({@code pieces_cles}) : séparées par une virgule. */
  public static String piecesCles(List<String> pieces) {
    return String.join(", ", pieces);
  }

  /**
   * Un champ modifié par une version.
   *
   * @param champ {@code sigle}, {@code libelleFr}, {@code libelleEn}, {@code pieces}, {@code
   *     piecesEn}, {@code delaiJours}, {@code instruitPar}, {@code instruitParEn}, {@code
   *     signataire}, {@code avis}, {@code instances}, {@code categorie}, {@code serviceRegistre},
   *     {@code actif}, {@code fraisDossierGnf}, {@code droitsGnf}, {@code attestationGnf} (montants
   *     en GNF entiers) ou {@code valeursProvisoires}
   * @param avant valeur de la fiche de référence, en texte ({@code null} si vide)
   * @param apres valeur proposée, en texte ({@code null} si vide)
   */
  public record Changement(String champ, String avant, String apres) {}

  /** Changements de {@code apres} par rapport à {@code avant}, dans l'ordre de la fiche. */
  public static List<Changement> changements(ContenuFiche avant, ContenuFiche apres) {
    List<Changement> c = new ArrayList<>();
    ajouter(c, "sigle", avant.sigle(), apres.sigle());
    ajouter(c, "libelleFr", avant.libelleFr(), apres.libelleFr());
    ajouter(c, "libelleEn", avant.libelleEn(), apres.libelleEn());
    ajouter(c, "pieces", String.join(" · ", avant.pieces()), String.join(" · ", apres.pieces()));
    ajouter(
        c, "piecesEn", String.join(" · ", avant.piecesEn()), String.join(" · ", apres.piecesEn()));
    ajouter(
        c, "delaiJours", String.valueOf(avant.delaiJours()), String.valueOf(apres.delaiJours()));
    ajouter(c, "instruitPar", avant.instruitPar(), apres.instruitPar());
    ajouter(c, "instruitParEn", avant.instruitParEn(), apres.instruitParEn());
    ajouter(c, "categorie", avant.categorie(), apres.categorie());
    ajouter(c, "serviceRegistre", avant.serviceRegistre(), apres.serviceRegistre());
    ajouter(c, "signataire", avant.signataire(), apres.signataire());
    ajouter(c, "avis", avis(avant.avis()), avis(apres.avis()));
    ajouter(c, "instances", instances(avant.instances()), instances(apres.instances()));
    ajouter(c, "actif", String.valueOf(avant.actif()), String.valueOf(apres.actif()));
    ajouter(c, "fraisDossierGnf", texte(avant.fraisDossierGnf()), texte(apres.fraisDossierGnf()));
    ajouter(c, "droitsGnf", texte(avant.droitsGnf()), texte(apres.droitsGnf()));
    ajouter(c, "attestationGnf", texte(avant.attestationGnf()), texte(apres.attestationGnf()));
    ajouter(
        c,
        "dureeValiditeMois",
        texteEntier(avant.dureeValiditeMois()),
        texteEntier(apres.dureeValiditeMois()));
    ajouter(
        c,
        "valeursProvisoires",
        String.valueOf(avant.valeursProvisoires()),
        String.valueOf(apres.valeursProvisoires()));
    return List.copyOf(c);
  }

  /** La version change-t-elle un montant du barème (US-02.3) ? */
  public static boolean changeTarifs(ContenuFiche avant, ContenuFiche apres) {
    return !Objects.equals(avant.fraisDossierGnf(), apres.fraisDossierGnf())
        || !Objects.equals(avant.droitsGnf(), apres.droitsGnf())
        || !Objects.equals(avant.attestationGnf(), apres.attestationGnf());
  }

  /**
   * Les objets payés pour un document (frais, droits, attestation) ne changent pas par une version
   * de fiche : ils décident du circuit de paiement.
   */
  public static boolean memesObjets(ContenuFiche avant, ContenuFiche apres) {
    return (avant.fraisDossierGnf() == null) == (apres.fraisDossierGnf() == null)
        && (avant.droitsGnf() == null) == (apres.droitsGnf() == null)
        && (avant.attestationGnf() == null) == (apres.attestationGnf() == null);
  }

  private static String texteEntier(Integer n) {
    return n == null ? null : String.valueOf(n);
  }

  private static String texte(Long montant) {
    return montant == null ? null : String.valueOf(montant);
  }

  /**
   * Préfixes des numéros de demande, de paiement, de reçu et de remboursement : un sigle ne les
   * reprend pas, il préfixe les numéros des documents délivrés (V49).
   */
  public static final Set<String> SIGLES_RESERVES = Set.of("DEM", "PAY", "REC", "RMB");

  /** Sigle officiel : 2 à 5 majuscules, suivies au besoin d'un tiret et de 1 à 4 majuscules. */
  public static boolean sigleValide(String sigle) {
    return sigle != null && sigle.matches("^[A-Z]{2,5}(-[A-Z]{1,4})?$");
  }

  /** La version change-t-elle le signataire (valeur juridique des documents) ? */
  public static boolean changeSignataire(ContenuFiche avant, ContenuFiche apres) {
    return !Objects.equals(avant.signataire(), apres.signataire());
  }

  private static String instances(List<VersionFiche.InstanceConsultee> instances) {
    return instances.stream()
        .map(VersionFiche.InstanceConsultee::libelle)
        .collect(Collectors.joining(" · "));
  }

  private static String avis(List<Profil> avis) {
    return avis.stream().map(Profil::libelle).collect(Collectors.joining(" · "));
  }

  private static void ajouter(List<Changement> c, String champ, String avant, String apres) {
    String a = vide(avant);
    String b = vide(apres);
    if (!Objects.equals(a, b)) {
      c.add(new Changement(champ, a, b));
    }
  }

  private static String vide(String s) {
    return s == null || s.isBlank() ? null : s.strip();
  }

  /** Action attendue du profil connecté sur une proposition ouverte. */
  public enum Action {
    /** Le Ministre doit approuver ou refuser (orange, « À approuver »). */
    DECIDER,
    /** L'administrateur attend la décision du Ministre ; il peut retirer sa proposition. */
    ATTENDRE,
    /** Rien à faire (lecture seule). */
    AUCUNE
  }

  /**
   * Action du profil connecté sur une proposition ouverte.
   *
   * @param peutValider droit « approuver le catalogue » (Ministre)
   * @param peutParametrer droit « paramétrer » (administrateur technique)
   */
  public static Action action(boolean peutValider, boolean peutParametrer) {
    if (peutValider) {
      return Action.DECIDER;
    }
    return peutParametrer ? Action.ATTENDRE : Action.AUCUNE;
  }
}
