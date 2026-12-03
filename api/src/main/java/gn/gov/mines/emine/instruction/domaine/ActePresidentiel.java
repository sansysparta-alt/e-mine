package gn.gov.mines.emine.instruction.domaine;

import java.time.Instant;
import java.time.LocalDate;

/**
 * Acte d'un titre attribué par décret présidentiel, pris hors plateforme et enregistré par le
 * service qui porte le signataire au catalogue (CPDM), avec sa copie (US-02.12, V55).
 *
 * @param nature {@code conseil_ministres}, {@code decret} ou {@code abrogation}
 * @param adopte délibération du Conseil des ministres : projet de décret adopté ; {@code null} pour
 *     un décret
 * @param numero numéro du décret (d'attribution ou d'abrogation), {@code null} pour la délibération
 * @param dateActe date de la séance ou de signature du décret
 * @param motif motif (délibération, abrogation), {@code null} pour le décret
 * @param copieId pièce jointe interne qui porte la copie
 * @param enregistrePar prénom et nom de l'agent qui l'a enregistré
 */
public record ActePresidentiel(
    String nature,
    Boolean adopte,
    String numero,
    LocalDate dateActe,
    String motif,
    long copieId,
    String copieNom,
    String enregistrePar,
    Instant enregistreLe) {

  public static final String CONSEIL_MINISTRES = "conseil_ministres";
  public static final String DECRET = "decret";
  public static final String ABROGATION = "abrogation";
}
