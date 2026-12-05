package gn.gov.mines.emine.delivrance.api;

import gn.gov.mines.emine.delivrance.application.ServiceActesPublics;
import gn.gov.mines.emine.delivrance.infrastructure.ActesPublicsRepository.Notice;
import gn.gov.mines.emine.shared.pagination.PageResultat;
import gn.gov.mines.emine.shared.pagination.Pagination;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Pattern;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Actes publiés (L7-Q9, V63) : notice des titres et autorisations signés, sans connexion. Aucun
 * champ personnel : seulement ce que {@link ActePublicDto} déclare, rien d'autre ne peut sortir.
 */
@RestController
@Tag(name = "Actes publiés")
class ActesPublicsController {

  private final ServiceActesPublics service;

  ActesPublicsController(ServiceActesPublics service) {
    this.service = service;
  }

  @GetMapping("/api/v1/actes-publies")
  @Operation(
      operationId = "listerActesPublies",
      summary =
          "Notices des actes signés publiés (type, numéro, société titulaire, substance,"
              + " préfecture, date), sans connexion ni donnée personnelle ; du plus récent au plus"
              + " ancien")
  ResponseEntity<PageActesPublicsDto> lister(
      @RequestParam(required = false) @Pattern(regexp = "^[A-Za-z]{2,5}(-[A-Za-z]{1,4})?$")
          String type,
      @RequestParam(required = false) Integer page,
      @RequestParam(required = false) Integer taille) {
    PageResultat<Notice> p = service.page(type, Pagination.de(page, taille));
    return ResponseEntity.ok()
        .cacheControl(CacheControl.noStore())
        .body(
            new PageActesPublicsDto(
                p.elements().stream().map(ActesPublicsController::dto).toList(),
                p.page(),
                p.taille(),
                p.total(),
                p.totalPages()));
  }

  private static ActePublicDto dto(Notice n) {
    return new ActePublicDto(
        n.numero(),
        n.sigle(),
        n.libelleFr(),
        n.libelleEn(),
        n.societeTitulaire(),
        n.substanceFr(),
        n.substanceEn(),
        n.prefecture(),
        n.dateActe(),
        n.codeQr());
  }

  /**
   * Notice publique d'un acte.
   *
   * @param societeTitulaire raison sociale de la société (jamais un nom de personne physique)
   * @param codeQr code de vérification publique : {@code /verifier/<code>} sur le site
   */
  record ActePublicDto(
      String numero,
      String sigle,
      String libelleFr,
      @Schema(nullable = true) String libelleEn,
      String societeTitulaire,
      @Schema(nullable = true) String substanceFr,
      @Schema(nullable = true) String substanceEn,
      @Schema(nullable = true) String prefecture,
      LocalDate dateActe,
      String codeQr) {}

  record PageActesPublicsDto(
      List<ActePublicDto> elements, int page, int taille, long total, int totalPages) {}
}
