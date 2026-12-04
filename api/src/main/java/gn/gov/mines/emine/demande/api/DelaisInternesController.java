package gn.gov.mines.emine.demande.api;

import gn.gov.mines.emine.demande.application.ServiceDelaisInternes;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Délais internes de la CPDM et de la DNM (V60, décision L7-Q7) : réglés par le responsable du
 * service, appliqués aux nouveaux dossiers, tracés ; leur somme ne dépasse jamais le délai légal.
 * L'administrateur attribue à un agent du guichet le droit de régler ceux de la CPDM.
 */
@RestController
@RequestMapping("/api/v1/parametres/delais-internes")
@Tag(name = "Demandes")
class DelaisInternesController {

  private final ServiceDelaisInternes service;

  DelaisInternesController(ServiceDelaisInternes service) {
    this.service = service;
  }

  @GetMapping
  @PreAuthorize(
      "hasAnyAuthority('PERM_REGLER_DELAIS_DNM', 'PERM_REGLER_DELAIS_CPDM', 'PERM_PARAMETRER')")
  @Operation(
      operationId = "lireDelaisInternes",
      summary = "Délais légaux et délais internes en vigueur, par fiche")
  DelaisInternesDto lire() {
    var d = service.lire();
    return new DelaisInternesDto(
        d.fiches().stream()
            .map(
                f ->
                    new DelaiInterneFicheDto(
                        f.code(),
                        f.libelleFr(),
                        f.libelleEn(),
                        f.delaiLegalJours(),
                        f.dnmJours(),
                        f.cpdmJours()))
            .toList(),
        d.peutReglerDnm(),
        d.peutReglerCpdm());
  }

  @PostMapping
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasAnyAuthority('PERM_REGLER_DELAIS_DNM', 'PERM_REGLER_DELAIS_CPDM')")
  @Operation(
      operationId = "reglerDelaiInterne",
      summary = "Règle le délai interne d'un service pour une fiche (somme ≤ délai légal)")
  void regler(@Valid @RequestBody ReglageDelaiInterneDto r) {
    service.regler(r.codeFiche(), r.service(), r.jours(), r.motif());
  }

  @GetMapping("/agents")
  @PreAuthorize("hasAuthority('PERM_PARAMETRER')")
  @Operation(
      operationId = "listerAgentsDelaisInternes",
      summary = "Agents du guichet CPDM et droit de régler les délais internes de la CPDM")
  List<AgentDelaisInternesDto> agents() {
    return service.agents().stream()
        .map(
            a ->
                new AgentDelaisInternesDto(
                    a.id(), a.nom(), a.prenom(), a.attribueLe() != null, a.attribueLe(), a.motif()))
        .toList();
  }

  @PostMapping("/agents/{utilisateurId}/attribution")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasAuthority('PERM_PARAMETRER')")
  @Operation(
      operationId = "attribuerDroitDelaisCpdm",
      summary = "Attribue à un agent du guichet le droit de régler les délais internes de la CPDM")
  void attribuer(@PathVariable long utilisateurId, @Valid @RequestBody MotifDroitDto m) {
    service.attribuer(utilisateurId, m.motif());
  }

  @PostMapping("/agents/{utilisateurId}/retrait")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasAuthority('PERM_PARAMETRER')")
  @Operation(operationId = "retirerDroitDelaisCpdm", summary = "Retire ce droit à l'agent")
  void retirer(@PathVariable long utilisateurId, @Valid @RequestBody MotifDroitDto m) {
    service.retirer(utilisateurId, m.motif());
  }

  /**
   * Délais internes vus par le profil connecté.
   *
   * @param peutReglerDnm droit de régler ceux de la DNM (Directeur)
   * @param peutReglerCpdm droit de régler ceux de la CPDM (agent désigné)
   */
  record DelaisInternesDto(
      List<DelaiInterneFicheDto> fiches, boolean peutReglerDnm, boolean peutReglerCpdm) {}

  /**
   * Une fiche.
   *
   * @param delaiLegalJours délai légal de la fiche (gouvernance du catalogue)
   * @param dnmJours délai interne de la DNM ({@code null} : non réglé)
   * @param cpdmJours délai interne de la CPDM ({@code null} : non réglé)
   */
  record DelaiInterneFicheDto(
      String code,
      String libelleFr,
      @Schema(nullable = true) String libelleEn,
      int delaiLegalJours,
      @Schema(nullable = true) Integer dnmJours,
      @Schema(nullable = true) Integer cpdmJours) {}

  /**
   * Réglage d'un délai interne.
   *
   * @param service {@code CPDM} ou {@code DNM}
   * @param motif pourquoi ce réglage (10 à 2 000 caractères)
   */
  record ReglageDelaiInterneDto(
      @NotBlank @Pattern(regexp = "^[A-Z]{3}$") String codeFiche,
      @NotBlank @Pattern(regexp = "^(CPDM|DNM)$") String service,
      @Min(1) @Max(365) int jours,
      @NotBlank @Size(min = 10, max = 2000) String motif) {}

  /**
   * Agent du guichet CPDM.
   *
   * @param peutRegler a le droit de régler les délais internes de la CPDM
   * @param attribueLe date de l'attribution
   * @param motif motif de l'attribution
   */
  record AgentDelaisInternesDto(
      long id,
      String nom,
      String prenom,
      boolean peutRegler,
      @Schema(nullable = true) Instant attribueLe,
      @Schema(nullable = true) String motif) {}

  /** Motif d'une attribution ou d'un retrait (10 à 2 000 caractères). */
  record MotifDroitDto(@NotBlank @Size(min = 10, max = 2000) String motif) {}
}
