package gn.gov.mines.emine.instruction.domaine;

import java.time.Instant;

/**
 * Une action du parapheur du Secrétaire général (US-02.13).
 *
 * @param action {@code transmise}, {@code renvoyee} ou {@code presentee}
 * @param motif motif du renvoi, {@code null} sinon
 * @param auteur prénom et nom de l'auteur
 * @param auteurProfil libellé de son profil
 */
public record VisaParapheur(
    String action, String motif, String auteur, String auteurProfil, Instant le) {}
