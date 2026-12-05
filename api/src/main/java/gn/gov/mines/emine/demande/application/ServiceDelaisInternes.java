package gn.gov.mines.emine.demande.application;

import gn.gov.mines.emine.auth.Permission;
import gn.gov.mines.emine.auth.UtilisateurConnecte;
import gn.gov.mines.emine.auth.UtilisateurCourant;
import gn.gov.mines.emine.demande.infrastructure.DelaisInternesRepository;
import gn.gov.mines.emine.demande.infrastructure.DelaisInternesRepository.LigneAgent;
import gn.gov.mines.emine.demande.infrastructure.DelaisInternesRepository.LigneFiche;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Délais internes (V60, décision L7-Q7) : le Directeur règle ceux de la DNM, un agent du guichet
 * désigné par l'administrateur ceux de la CPDM ; leur somme ne dépasse jamais le délai légal de la
 * fiche. Droits contrôlés ici et, indépendamment, par la base.
 */
@Service
public class ServiceDelaisInternes {

  /**
   * Délais vus par le profil connecté.
   *
   * @param peutReglerDnm droit de régler les délais de la DNM
   * @param peutReglerCpdm droit de régler les délais de la CPDM (attribué)
   */
  public record Detail(List<LigneFiche> fiches, boolean peutReglerDnm, boolean peutReglerCpdm) {}

  private final DelaisInternesRepository repository;
  private final UtilisateurCourant utilisateurCourant;

  public ServiceDelaisInternes(
      DelaisInternesRepository repository, UtilisateurCourant utilisateurCourant) {
    this.repository = repository;
    this.utilisateurCourant = utilisateurCourant;
  }

  @Transactional(readOnly = true)
  public Detail lire() {
    UtilisateurConnecte moi = connecte();
    return new Detail(
        repository.fiches(),
        moi.peut(Permission.REGLER_DELAIS_DNM),
        moi.peut(Permission.REGLER_DELAIS_CPDM));
  }

  @Transactional
  public void regler(String codeFiche, String service, int jours, String motif) {
    Permission requise =
        "DNM".equals(service) ? Permission.REGLER_DELAIS_DNM : Permission.REGLER_DELAIS_CPDM;
    if (!connecte().peut(requise)) {
      throw new ErreurMetier(CodeErreur.PERM_001);
    }
    if (!repository.regler(codeFiche, service, jours, motif.strip())) {
      throw new ErreurMetier(CodeErreur.DOC_012);
    }
  }

  @Transactional(readOnly = true)
  public List<LigneAgent> agents() {
    exigerAdministrateur();
    return repository.agents();
  }

  @Transactional
  public void attribuer(long utilisateurId, String motif) {
    exigerAdministrateur();
    repository.attribuer(utilisateurId, motif.strip());
  }

  @Transactional
  public void retirer(long utilisateurId, String motif) {
    exigerAdministrateur();
    if (!repository.retirer(utilisateurId, motif.strip())) {
      throw new ErreurMetier(CodeErreur.VAL_001);
    }
  }

  private void exigerAdministrateur() {
    if (!connecte().peut(Permission.PARAMETRER)) {
      throw new ErreurMetier(CodeErreur.PERM_001);
    }
  }

  private UtilisateurConnecte connecte() {
    return utilisateurCourant.get().orElseThrow(() -> new ErreurMetier(CodeErreur.AUTH_001));
  }
}
