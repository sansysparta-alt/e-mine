package gn.gov.mines.emine.delivrance.application;

import gn.gov.mines.emine.delivrance.infrastructure.ActesPublicsRepository;
import gn.gov.mines.emine.delivrance.infrastructure.ActesPublicsRepository.Notice;
import gn.gov.mines.emine.shared.pagination.PageResultat;
import gn.gov.mines.emine.shared.pagination.Pagination;
import java.util.Locale;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Actes publiés (L7-Q9) : la notice des titres et autorisations signés, sans connexion et sans
 * donnée personnelle. Le périmètre (types publiés, société titulaire exigée, documents révoqués
 * exclus) est porté par la base (V63).
 */
@Service
public class ServiceActesPublics {

  private final ActesPublicsRepository repository;

  public ServiceActesPublics(ActesPublicsRepository repository) {
    this.repository = repository;
  }

  /** Page de notices, de la plus récente à la plus ancienne ; {@code sigle} filtre un type. */
  @Transactional(readOnly = true)
  public PageResultat<Notice> page(String sigle, Pagination pagination) {
    String filtre =
        sigle == null || sigle.isBlank() ? null : sigle.strip().toUpperCase(Locale.ROOT);
    var page = repository.page(filtre, pagination.taille(), pagination.decalage());
    return new PageResultat<>(page.notices(), pagination.page(), pagination.taille(), page.total());
  }
}
