package gn.gov.mines.emine.demande.domaine;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Organisation déclarée par l'investisseur (US-01.9, V61) : personne morale pour laquelle il agit,
 * vérifiée par la CPDM avant d'être utilisée dans un dépôt. Aucune validation automatique.
 *
 * @param statutVerification {@code a_verifier}, {@code verifiee} ou {@code refusee}
 * @param capitalSocial capital social en GNF entiers ({@code null} : non déclaré)
 */
public record Organisation(
    long id,
    String raisonSociale,
    String nif,
    String rccm,
    String adresse,
    String telephone,
    String email,
    Long capitalSocial,
    String statutVerification,
    Instant verifieeLe,
    String motifRefus,
    List<Dirigeant> dirigeants,
    List<Actionnaire> actionnaires,
    List<PieceOrganisation> pieces) {

  /** Nationalité guinéenne dans les parts du capital (code pays ISO 3166-1 alpha-2). */
  public static final String NATIONALITE_GUINEENNE = "GN";

  /** Types de pièces de l'organisation. */
  public static final List<String> TYPES_PIECES =
      List.of("statuts", "extrait_rccm", "repartition_capital");

  /** Document désigné par un type de pièce ou un manque, dans {@code manquesDepot}. */
  public static final String MANQUE_ORGANISATION = "organisation";

  public static final String MANQUE_ORGANISATION_NON_VERIFIEE = "organisationNonVerifiee";
  public static final String MANQUE_CAPITAL = "capitalGuineen";

  public record Dirigeant(String nom, String fonction) {}

  /** Part du capital : {@code nationalite} en code pays, {@code partPourcent} de 0,01 à 100. */
  public record Actionnaire(String nom, String nationalite, BigDecimal partPourcent) {}

  public record PieceOrganisation(
      long id,
      String typePiece,
      String nomFichier,
      String typeMime,
      long tailleOctets,
      String stockageCle,
      Instant deposeLe) {}

  /** Total des parts déclarées, en pourcentage. */
  public BigDecimal totalParts() {
    return actionnaires.stream()
        .map(Actionnaire::partPourcent)
        .reduce(BigDecimal.ZERO, BigDecimal::add);
  }

  /** Part des actionnaires de nationalité guinéenne, en pourcentage. */
  public BigDecimal partGuineenne() {
    return actionnaires.stream()
        .filter(a -> NATIONALITE_GUINEENNE.equals(a.nationalite()))
        .map(Actionnaire::partPourcent)
        .reduce(BigDecimal.ZERO, BigDecimal::add);
  }

  /** Répartition complète (total 100 %) : la CPDM confirme ensuite le caractère guinéen. */
  public boolean repartitionComplete() {
    return totalParts().compareTo(new BigDecimal("100")) == 0;
  }

  /**
   * Éléments qui manquent pour déposer au nom de cette organisation.
   *
   * @param organisation l'organisation du demandeur ({@code null} : aucune déclarée)
   * @param capitalGuineenExige la fiche exige la preuve d'un capital 100 % guinéen (PESI, L7-Q11) ;
   *     la plateforme ne décide pas du caractère guinéen, la CPDM le confirme
   */
  public static List<String> manquesDepot(Organisation organisation, boolean capitalGuineenExige) {
    List<String> manques = new ArrayList<>();
    if (organisation == null) {
      if (capitalGuineenExige) {
        manques.add(MANQUE_ORGANISATION);
        manques.add(MANQUE_CAPITAL);
      }
      return manques;
    }
    if (!"verifiee".equals(organisation.statutVerification())) {
      manques.add(MANQUE_ORGANISATION_NON_VERIFIEE);
    }
    if (capitalGuineenExige) {
      boolean piecesPresentes =
          organisation.pieces().stream()
              .map(PieceOrganisation::typePiece)
              .toList()
              .containsAll(TYPES_PIECES);
      if (!organisation.repartitionComplete() || !piecesPresentes) {
        manques.add(MANQUE_CAPITAL);
      }
    }
    return manques;
  }
}
