package gn.gov.mines.emine.delivrance.domaine;

import java.time.Instant;

/**
 * Contenu du document officiel délivré (US-06.1), rendu par le gabarit générique paramétré par le
 * catalogue. Aucune valeur n'est calculée par le gabarit : tout est fourni ici.
 *
 * @param numero numéro du document {@code <CODE>-AAAA-NNNN}, attribué par la base (V10)
 * @param sigle sigle officiel de la fiche gardée par la demande (PR, PESI…, L7-Q4), jamais le code
 *     technique du catalogue
 * @param libelleDocument libellé de l'application (D2)
 * @param titulaire prénom et nom du demandeur
 * @param organisation raison sociale, ou {@code null} pour une personne physique
 * @param demandeNumero numéro de la demande {@code DEM-AAAA-NNNNNN}
 * @param decisionLe date de la décision favorable
 * @param observations observations de la décision, ou {@code null}
 * @param signataireFonction signataire du catalogue (D4), par exemple « Ministre »
 * @param signataireNom prénom et nom de la personne qui signe
 * @param delivreLe date de délivrance
 * @param urlVerification adresse publique de vérification (encodée dans le QR)
 * @param codeVerification code de vérification du registre
 * @param decretNumero titre attribué par décret présidentiel (US-02.12) : numéro du décret ; le
 *     document est alors la notice d'enregistrement du titre, scellée par le cachet de la
 *     plateforme
 * @param decretDate date du décret
 * @param decretCopieSha256 empreinte de la copie du décret signé jointe au registre
 */
public record ContenuDocument(
    String numero,
    String sigle,
    String libelleDocument,
    String titulaire,
    String organisation,
    String demandeNumero,
    Instant decisionLe,
    String observations,
    String signataireFonction,
    String signataireNom,
    Instant delivreLe,
    String urlVerification,
    String codeVerification,
    java.time.LocalDate valideJusquAu,
    String decretNumero,
    java.time.LocalDate decretDate,
    String decretCopieSha256) {

  /** Document signé par son signataire (pas une notice d'enregistrement). */
  public ContenuDocument(
      String numero,
      String sigle,
      String libelleDocument,
      String titulaire,
      String organisation,
      String demandeNumero,
      Instant decisionLe,
      String observations,
      String signataireFonction,
      String signataireNom,
      Instant delivreLe,
      String urlVerification,
      String codeVerification,
      java.time.LocalDate valideJusquAu) {
    this(
        numero,
        sigle,
        libelleDocument,
        titulaire,
        organisation,
        demandeNumero,
        decisionLe,
        observations,
        signataireFonction,
        signataireNom,
        delivreLe,
        urlVerification,
        codeVerification,
        valideJusquAu,
        null,
        null,
        null);
  }

  /** Notice d'enregistrement d'un titre attribué par décret présidentiel (US-02.12). */
  public boolean notice() {
    return decretNumero != null;
  }
}
