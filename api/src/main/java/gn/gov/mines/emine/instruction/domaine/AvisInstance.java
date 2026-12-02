package gn.gov.mines.emine.instruction.domaine;

import java.time.Instant;
import java.time.LocalDate;

/**
 * Avis d'une instance consultée sans compte, enregistré par le service instructeur (US-02.13).
 *
 * @param instanceCode {@code COMITE_TECHNIQUE}, {@code COMMISSION_NATIONALE}, {@code
 *     SERVICE_JURIDIQUE}
 * @param dateAvis date de l'avis de l'instance (copie signée hors plateforme)
 * @param copieId pièce jointe interne qui porte la copie de l'avis
 * @param enregistrePar prénom et nom de l'agent qui l'a enregistré
 */
public record AvisInstance(
    String instanceCode,
    boolean favorable,
    LocalDate dateAvis,
    String motif,
    long copieId,
    String copieNom,
    String enregistrePar,
    Instant enregistreLe) {}
