package gn.gov.mines.emine.instruction.api;

import gn.gov.mines.emine.instruction.application.ServiceDelaiDroits;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Droits non payés dans le délai (US-02.16, L7-Q10) : le guichet unique (CPDM) prononce le rejet
 * motivé, jamais la plateforme d'elle-même. Réservé au droit « instruire » ; le service vérifie le
 * profil du guichet unique et l'échéance.
 */
@RestController
@RequestMapping("/api/v1/demandes/{id}/rejet-paiement-depasse")
@Tag(name = "Instruction")
@PreAuthorize("hasAuthority('PERM_INSTRUIRE')")
class DelaiDroitsController {

  private final ServiceDelaiDroits service;

  DelaiDroitsController(ServiceDelaiDroits service) {
    this.service = service;
  }

  @PostMapping
  @Operation(
      operationId = "rejeterPaiementDepasse",
      summary =
          "Rejet motivé d'un dossier dont les droits ne sont pas payés dans le délai (guichet"
              + " unique)")
  ResultatRejetPaiementDto rejeter(
      @PathVariable long id, @Valid @RequestBody MotifRejetPaiementDto corps) {
    return new ResultatRejetPaiementDto(id, service.rejeter(id, corps.motif()));
  }

  /** Motif communiqué au demandeur (10 à 2000 caractères). */
  record MotifRejetPaiementDto(@NotBlank String motif) {}

  /** Nouveau statut de la demande ({@code rejetee}). */
  record ResultatRejetPaiementDto(long demandeId, String statut) {}
}
