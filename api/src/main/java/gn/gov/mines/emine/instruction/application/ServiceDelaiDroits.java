package gn.gov.mines.emine.instruction.application;

import gn.gov.mines.emine.auth.Permission;
import gn.gov.mines.emine.auth.UtilisateurConnecte;
import gn.gov.mines.emine.auth.UtilisateurCourant;
import gn.gov.mines.emine.demande.Demandes;
import gn.gov.mines.emine.instruction.domaine.RegleMotif;
import gn.gov.mines.emine.instruction.infrastructure.InstructionRepository;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import gn.gov.mines.emine.shared.jooq.enums.StatutDemande;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Droits non payés dans le délai (US-02.16, décret D/2014/012, décision L7-Q10) : l'usager est
 * rappelé avant l'échéance (jours ouvrables), puis le dossier est signalé « Délai de paiement
 * dépassé » au guichet unique (CPDM), qui décide du rejet motivé. La plateforme ne rejette rien
 * d'elle-même. La base contrôle aussi l'échéance et l'auteur du rejet (V57, DEM-020, PERM-001).
 */
@Service
public class ServiceDelaiDroits {

  private final Demandes demandes;
  private final InstructionRepository instruction;
  private final UtilisateurCourant utilisateurCourant;

  public ServiceDelaiDroits(
      Demandes demandes, InstructionRepository instruction, UtilisateurCourant utilisateurCourant) {
    this.demandes = demandes;
    this.instruction = instruction;
    this.utilisateurCourant = utilisateurCourant;
  }

  /**
   * Rejet motivé d'un dossier dont les droits ne sont pas payés dans le délai : PERM-001 hors du
   * guichet unique, DEM-020 si l'échéance n'est pas passée (ou un paiement est en cours), VAL-001
   * si le motif manque. Le motif est communiqué au demandeur.
   */
  @Transactional
  public String rejeter(long id, String motif) {
    RegleMotif.probleme(motif)
        .ifPresent(
            m -> {
              throw new ErreurMetier(
                  CodeErreur.VAL_001,
                  Map.of("champs", List.of(Map.of("champ", "motif", "message", m))));
            });
    UtilisateurConnecte moi =
        utilisateurCourant.get().orElseThrow(() -> new ErreurMetier(CodeErreur.AUTH_001));
    if (!moi.interne()
        || !moi.peut(Permission.INSTRUIRE)
        || !instruction.estGuichetUnique(moi.profilCode())) {
      throw new ErreurMetier(CodeErreur.PERM_001, Map.of());
    }
    Demandes.DemandeResume demande =
        demandes
            .lire(id)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DEM_002, Map.of("id", id)));
    if (!"decision".equals(demande.statut()) || !instruction.paiementDroitsDepasse(id)) {
      throw new ErreurMetier(CodeErreur.DEM_020, Map.of("id", id));
    }
    if (instruction.rejeterDepuis(id, StatutDemande.decision, RegleMotif.nettoyer(motif)) == 0) {
      throw new ErreurMetier(CodeErreur.DEM_001, Map.of("id", id));
    }
    return "rejetee";
  }

  /** Rappels et signalements du jour (tâche horaire). */
  @Transactional
  public int traiterLesDelais() {
    return instruction.traiterDelaisDroits();
  }
}
