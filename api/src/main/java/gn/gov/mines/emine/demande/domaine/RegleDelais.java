package gn.gov.mines.emine.demande.domaine;

import java.time.LocalDate;
import java.util.List;

/**
 * Délai de traitement d'un dossier (US-05.6) : <b>une seule règle</b>, calculée par la base ({@code
 * fn_jours_traitement}, V17) et réutilisée partout — jours restants de la fiche, filtres « en
 * retard » et « proche du dépassement », indicateurs, part des dossiers délivrés dans le délai et
 * délai moyen.
 *
 * <p>Le cahier des charges ne fixe que des « délais cibles » par document ({@code
 * type_document.delai_jours}). Choix du porteur du projet du 22/11/2026, paramétrables (table
 * {@code parametre_delai}) et à faire valider par le Ministère :
 *
 * <ul>
 *   <li>jours calendaires, à l'heure de Conakry, <b>jour de départ non compté</b> (V57, règle
 *       usuelle de computation des délais : 60 jours à partir du 03/12 mènent au 01/02 ; délivré le
 *       jour même = 0 jour) ;
 *   <li>départ au <b>paiement des frais</b> de dossier (ou du paiement unique d'une attestation) :
 *       avant, le délai ne court pas ; au dépôt pour un document sans frais au barème ;
 *   <li><b>pauses</b> pendant un complément et pendant l'attente du paiement des droits ;
 *   <li>fin à la délivrance ;
 *   <li><b>en retard</b> : jours de traitement supérieurs au délai (jours restants &lt; 0) ;
 *   <li><b>proche du dépassement</b> : en cours, sans pause, et il reste au plus {@value
 *       #SEUIL_POURCENT_DEFAUT} % du délai, {@value #SEUIL_MIN_JOURS_DEFAUT} jours au moins
 *       (valeurs par défaut) ;
 *   <li><b>droits</b> (V57, décret D/2014/012, L7-Q10) : à payer sous un délai en <b>jours
 *       ouvrables</b> (lundi à vendredi, hors jours fériés du calendrier), avec un rappel à l'usager
 *       avant l'échéance ; l'échéance passée, le dossier est signalé au guichet unique, qui décide
 *       du rejet motivé (aucune décision automatique).
 * </ul>
 */
public final class RegleDelais {

  /** Seuil « proche du dépassement » par défaut : part du délai restant, en pourcentage. */
  public static final int SEUIL_POURCENT_DEFAUT = 20;

  /** Seuil « proche du dépassement » minimal par défaut, en jours. */
  public static final int SEUIL_MIN_JOURS_DEFAUT = 2;

  private RegleDelais() {}

  /**
   * Paramètres en vigueur (table {@code parametre_delai}).
   *
   * @param depart {@code paiement_frais} ou {@code depot}
   * @param pauseComplement le délai est en pause pendant un complément
   * @param pauseDroits le délai est en pause pendant l'attente du paiement des droits
   * @param seuilProchePourcent seuil « proche du dépassement », en % du délai
   * @param seuilProcheMinJours seuil « proche du dépassement » minimal, en jours
   * @param delaiDroitsJours délai de paiement des droits, en jours ouvrables ({@code null} : aucun)
   * @param rappelDroitsJours rappel à l'usager, en jours ouvrables avant l'échéance des droits
   * @param joursFeries calendrier des jours fériés, par date
   */
  public record Parametres(
      String depart,
      boolean pauseComplement,
      boolean pauseDroits,
      int seuilProchePourcent,
      int seuilProcheMinJours,
      Integer delaiDroitsJours,
      Integer rappelDroitsJours,
      List<JourFerie> joursFeries) {

    public Parametres {
      joursFeries = joursFeries == null ? List.of() : List.copyOf(joursFeries);
    }
  }

  /**
   * Jour férié du calendrier (V57).
   *
   * @param libelleEn libellé anglais, {@code null} : repli sur le français
   * @param source texte qui fixe ce jour férié ; {@code null} : « à confirmer » (aucune date
   *     présentée comme officielle sans source)
   */
  public record JourFerie(LocalDate date, String libelleFr, String libelleEn, String source) {

    /** Sans source, le jour férié est une valeur de démonstration, à confirmer. */
    public boolean aConfirmer() {
      return source == null || source.isBlank();
    }
  }
}
