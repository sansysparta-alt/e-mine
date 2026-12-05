package gn.gov.mines.emine.delivrance.domaine;

import java.util.List;

/**
 * Registres de la CPDM et de la DNM (US-02.16, V58) : chaque service consulte le sien ; le Ministre
 * et le Secrétaire général (droit « consulter ») voient les deux. Les lignes sont écrites par la
 * base seule, jamais par l'application.
 */
public final class RegleRegistres {

  public static final String CPDM = "CPDM";
  public static final String DNM = "DNM";

  /** Ordre d'affichage des registres. */
  public static final List<String> TOUS = List.of(CPDM, DNM);

  private RegleRegistres() {}

  /**
   * Registres qu'un profil interne peut consulter : le guichet unique tient celui de la CPDM
   * (Secrétariat central, L7-SC), les agents et le Directeur national celui de la DNM.
   */
  public static List<String> visibles(String profilCode, boolean consulterTout) {
    if (consulterTout || "MINISTRE".equals(profilCode)) {
      return TOUS;
    }
    return switch (profilCode) {
      case "GUICHET" -> List.of(CPDM);
      case "DNM", "DIRECTEUR" -> List.of(DNM);
      default -> List.of();
    };
  }

  /** Numéro d'ordre affiché : {@code CPDM 2026/000123}. */
  public static String reference(String registre, int annee, int numeroOrdre) {
    return registre + " " + annee + "/" + String.format("%06d", numeroOrdre);
  }
}
