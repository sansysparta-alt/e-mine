package gn.gov.mines.emine.delivrance.application;

import gn.gov.mines.emine.auth.Permission;
import gn.gov.mines.emine.auth.UtilisateurConnecte;
import gn.gov.mines.emine.auth.UtilisateurCourant;
import gn.gov.mines.emine.delivrance.domaine.RegleRegistres;
import gn.gov.mines.emine.delivrance.infrastructure.GenerateurRecepissePdf;
import gn.gov.mines.emine.delivrance.infrastructure.RegistreRepository;
import gn.gov.mines.emine.delivrance.infrastructure.RegistreRepository.Ligne;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import gn.gov.mines.emine.shared.pagination.PageResultat;
import gn.gov.mines.emine.shared.pagination.Pagination;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Registres de la CPDM et de la DNM et récépissé de dépôt (US-02.16, V58). Les lignes sont écrites
 * par la base au dépôt et à la délivrance ; l'application ne fait que les lire.
 */
@Service
public class ServiceRegistres {

  private final RegistreRepository registres;
  private final GenerateurRecepissePdf pdf;
  private final UtilisateurCourant utilisateurCourant;

  public ServiceRegistres(
      RegistreRepository registres,
      GenerateurRecepissePdf pdf,
      UtilisateurCourant utilisateurCourant) {
    this.registres = registres;
    this.pdf = pdf;
    this.utilisateurCourant = utilisateurCourant;
  }

  /** Récépissé prêt à télécharger : numéro de la demande (nom du fichier) et contenu PDF. */
  public record RecepissePdf(String numero, byte[] contenu) {}

  /** Registres que l'utilisateur connecté peut consulter (vide pour un usager). */
  public List<String> visibles() {
    UtilisateurConnecte moi =
        utilisateurCourant.get().orElseThrow(() -> new ErreurMetier(CodeErreur.AUTH_001));
    if (!moi.interne()) {
      return List.of();
    }
    return RegleRegistres.visibles(moi.profilCode(), moi.peut(Permission.CONSULTER));
  }

  /** Page d'un registre : PERM-001 si le service de l'utilisateur ne le tient pas. */
  @Transactional(readOnly = true)
  public PageResultat<Ligne> page(
      String registre, int annee, String recherche, Pagination pagination) {
    if (!visibles().contains(registre)) {
      throw new ErreurMetier(CodeErreur.PERM_001, Map.of());
    }
    String motif = recherche == null || recherche.isBlank() ? null : recherche.strip();
    return new PageResultat<>(
        registres.page(registre, annee, motif, pagination.decalage(), pagination.taille()),
        pagination.page(),
        pagination.taille(),
        registres.compter(registre, annee, motif));
  }

  /** Récépissé de dépôt : DEM-002 si la demande n'est pas déposée ou n'est pas visible (RLS). */
  @Transactional(readOnly = true)
  public RecepissePdf recepisse(long demandeId) {
    Ligne depot =
        registres
            .depot(demandeId)
            .orElseThrow(() -> new ErreurMetier(CodeErreur.DEM_002, Map.of("id", demandeId)));
    return new RecepissePdf(depot.demandeNumero(), pdf.generer(depot));
  }
}
