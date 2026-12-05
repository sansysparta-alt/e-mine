package gn.gov.mines.emine.delivrance.api;

import gn.gov.mines.emine.delivrance.application.ServiceRegistres;
import gn.gov.mines.emine.delivrance.domaine.RegleRegistres;
import gn.gov.mines.emine.delivrance.infrastructure.RegistreRepository.Ligne;
import gn.gov.mines.emine.shared.pagination.PageResultat;
import gn.gov.mines.emine.shared.pagination.Pagination;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Registres de la CPDM et de la DNM (consultation par le service qui les tient) et récépissé de
 * dépôt (demandeur et agents, selon la RLS) — US-02.16, V58.
 */
@RestController
@Validated
@Tag(name = "Délivrance")
class RegistresController {

  private final ServiceRegistres service;

  RegistresController(ServiceRegistres service) {
    this.service = service;
  }

  @GetMapping("/api/v1/registres")
  @Operation(
      operationId = "listerRegistres",
      summary = "Registres que l'utilisateur connecté peut consulter (CPDM, DNM)")
  List<String> registres() {
    return service.visibles();
  }

  @GetMapping("/api/v1/registres/{registre}")
  @Operation(
      operationId = "lireRegistre",
      summary =
          "Page d'un registre pour une année, du numéro d'ordre le plus récent au plus ancien ;"
              + " recherche par début de numéro de demande ou de document")
  PageRegistreDto lire(
      @PathVariable @Pattern(regexp = "^(CPDM|DNM)$") String registre,
      @RequestParam(required = false) @Min(2000) @Max(2100) Integer annee,
      @RequestParam(required = false) @Size(max = 40) String recherche,
      @RequestParam(required = false) Integer page,
      @RequestParam(required = false) Integer taille) {
    int an = annee != null ? annee : LocalDate.now(ZoneId.of("Africa/Conakry")).getYear();
    PageResultat<Ligne> p = service.page(registre, an, recherche, Pagination.de(page, taille));
    return new PageRegistreDto(
        p.elements().stream().map(RegistresController::dto).toList(),
        registre,
        an,
        p.page(),
        p.taille(),
        p.total(),
        p.totalPages());
  }

  @GetMapping(path = "/api/v1/demandes/{id}/recepisse", produces = MediaType.APPLICATION_PDF_VALUE)
  @Operation(
      operationId = "telechargerRecepisse",
      summary =
          "Récépissé de dépôt PDF (numéro d'ordre au registre), à télécharger ou à afficher dans"
              + " le visualiseur (inline=true)",
      responses =
          @ApiResponse(
              responseCode = "200",
              content =
                  @Content(
                      mediaType = MediaType.APPLICATION_PDF_VALUE,
                      schema = @Schema(type = "string", format = "binary"))))
  ResponseEntity<byte[]> recepisse(
      @PathVariable long id, @RequestParam(defaultValue = "false") boolean inline) {
    ServiceRegistres.RecepissePdf r = service.recepisse(id);
    return ResponseEntity.ok()
        .contentType(MediaType.APPLICATION_PDF)
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename("recepisse-" + r.numero() + ".pdf")
                .build()
                .toString())
        .header("X-Content-Type-Options", "nosniff")
        .cacheControl(CacheControl.noStore())
        .body(r.contenu());
  }

  private static LigneRegistreDto dto(Ligne l) {
    return new LigneRegistreDto(
        RegleRegistres.reference(l.registre(), l.annee(), l.numeroOrdre()),
        l.numeroOrdre(),
        l.nature(),
        l.demandeId(),
        l.demandeNumero(),
        l.documentNumero(),
        l.sigle(),
        l.libelleFr(),
        l.libelleEn(),
        l.demandeur(),
        l.auNomDe(),
        l.enregistreLe());
  }

  /**
   * Ligne d'un registre.
   *
   * @param nature {@code depot} (demande déposée), {@code acte} (document délivré) ou {@code copie}
   *     (copie portée à ce registre, L7-Q3)
   */
  record LigneRegistreDto(
      String reference,
      int numeroOrdre,
      String nature,
      long demandeId,
      String demandeNumero,
      String documentNumero,
      String sigle,
      String libelleFr,
      String libelleEn,
      String demandeur,
      String auNomDe,
      Instant enregistreLe) {}

  record PageRegistreDto(
      List<LigneRegistreDto> elements,
      String registre,
      int annee,
      int page,
      int taille,
      long total,
      int totalPages) {}
}
