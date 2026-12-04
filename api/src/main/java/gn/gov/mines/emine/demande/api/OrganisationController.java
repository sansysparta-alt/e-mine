package gn.gov.mines.emine.demande.api;

import gn.gov.mines.emine.demande.application.ServiceOrganisation;
import gn.gov.mines.emine.demande.domaine.Organisation;
import gn.gov.mines.emine.demande.infrastructure.OrganisationRepository.Saisie;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Organisation de l'investisseur (US-01.9) : il la déclare avec ses dirigeants, actionnaires et
 * pièces ; la CPDM la vérifie avant tout dépôt à son nom. Aucune validation automatique.
 */
@RestController
@RequestMapping("/api/v1/organisations")
@Tag(name = "Organisations")
class OrganisationController {

  private final ServiceOrganisation service;

  OrganisationController(ServiceOrganisation service) {
    this.service = service;
  }

  @GetMapping("/mon")
  @Operation(
      operationId = "lireMonOrganisation",
      summary = "L'organisation que je déclare (null : aucune déclarée)")
  MonOrganisationDto mon() {
    return new MonOrganisationDto(service.mon().map(OrganisationDto::depuis).orElse(null));
  }

  @PutMapping("/mon")
  @PreAuthorize("hasAuthority('PERM_DEPOSER')")
  @Operation(
      operationId = "declarerMonOrganisation",
      summary = "Déclare mon organisation, ou met à jour la mienne (remise à vérifier)")
  MonOrganisationDto declarer(@Valid @RequestBody DeclarationOrganisationDto d) {
    return new MonOrganisationDto(OrganisationDto.depuis(service.declarer(d.versSaisie())));
  }

  @PostMapping(path = "/mon/pieces", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasAuthority('PERM_DEPOSER')")
  @Operation(
      operationId = "ajouterPieceOrganisation",
      summary = "Joint une pièce : statuts, extrait RCCM ou répartition du capital")
  PieceOrganisationDto ajouterPiece(
      @RequestParam("typePiece") @Pattern(regexp = "^(statuts|extrait_rccm|repartition_capital)$")
          String typePiece,
      @RequestPart("fichier") MultipartFile fichier)
      throws IOException {
    return PieceOrganisationDto.depuis(
        service.ajouterPiece(typePiece, fichier.getOriginalFilename(), fichier.getBytes()));
  }

  @GetMapping("/mon/manques-depot")
  @PreAuthorize("hasAuthority('PERM_DEPOSER')")
  @Operation(
      operationId = "listerManquesDepotOrganisation",
      summary = "Ce qui manque à mon organisation pour déposer ce type de document")
  List<String> manquesDepot(@RequestParam @Pattern(regexp = "^[A-Z]{3}$") String typeDocument) {
    return service.manquesPourDocument(typeDocument);
  }

  @DeleteMapping("/mon/pieces/{pieceId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasAuthority('PERM_DEPOSER')")
  @Operation(
      operationId = "retirerPieceOrganisation",
      summary = "Retire une pièce de mon organisation (remise à vérifier)")
  void retirerPiece(@PathVariable long pieceId) {
    service.retirerPiece(pieceId);
  }

  @GetMapping(value = "/{id}/pieces/{pieceId}/contenu", produces = MediaType.ALL_VALUE)
  @Operation(operationId = "telechargerPieceOrganisation", summary = "Télécharger une pièce")
  ResponseEntity<InputStreamResource> telecharger(
      @PathVariable long id,
      @PathVariable long pieceId,
      @RequestParam(defaultValue = "false") boolean inline) {
    var c = service.contenuPiece(id, pieceId);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(c.piece().typeMime()))
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(c.piece().nomFichier())
                .build()
                .toString())
        .body(new InputStreamResource(c.flux()));
  }

  // --- CPDM ---------------------------------------------------------------------------------

  @GetMapping
  @PreAuthorize("hasAuthority('PERM_INSTRUIRE')")
  @Operation(
      operationId = "listerOrganisationsAVerifier",
      summary = "Organisations à vérifier par la CPDM, les plus anciennes d'abord")
  List<LigneOrganisationDto> aVerifier() {
    return service.aVerifier().stream()
        .map(l -> new LigneOrganisationDto(l.id(), l.raisonSociale(), l.nif(), l.declareeLe()))
        .toList();
  }

  @GetMapping("/{id}")
  @PreAuthorize("hasAuthority('PERM_INSTRUIRE')")
  @Operation(operationId = "lireOrganisation", summary = "Organisation à vérifier par la CPDM")
  OrganisationDto lire(@PathVariable long id) {
    return OrganisationDto.depuis(service.lire(id));
  }

  @PostMapping("/{id}/verification")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasAuthority('PERM_INSTRUIRE')")
  @Operation(
      operationId = "verifierOrganisation",
      summary = "La CPDM vérifie l'organisation, ou la refuse avec un motif")
  void verifier(@PathVariable long id, @Valid @RequestBody DecisionOrganisationDto d) {
    if (!d.verifiee() && (d.motif() == null || d.motif().strip().length() < 10)) {
      throw new gn.gov.mines.emine.shared.erreur.ErreurMetier(
          gn.gov.mines.emine.shared.erreur.CodeErreur.VAL_001, java.util.Map.of("champ", "motif"));
    }
    service.decider(id, d.verifiee(), d.motif());
  }

  // --- DTO ----------------------------------------------------------------------------------

  /** L'organisation du demandeur ({@code null} : aucune déclarée). */
  record MonOrganisationDto(@Schema(nullable = true) OrganisationDto organisation) {}

  /**
   * Organisation.
   *
   * @param statutVerification {@code a_verifier}, {@code verifiee} ou {@code refusee}
   * @param capitalSocial capital social en GNF entiers
   * @param partGuineennePourcent part des actionnaires de nationalité guinéenne ; la CPDM confirme
   */
  record OrganisationDto(
      long id,
      String raisonSociale,
      @Schema(nullable = true) String nif,
      @Schema(nullable = true) String rccm,
      @Schema(nullable = true) String adresse,
      @Schema(nullable = true) String telephone,
      @Schema(nullable = true) String email,
      @Schema(nullable = true) Long capitalSocial,
      String statutVerification,
      @Schema(nullable = true) Instant verifieeLe,
      @Schema(nullable = true) String motifRefus,
      List<DirigeantDto> dirigeants,
      List<ActionnaireDto> actionnaires,
      BigDecimal totalPartsPourcent,
      BigDecimal partGuineennePourcent,
      List<PieceOrganisationDto> pieces) {

    static OrganisationDto depuis(Organisation o) {
      return new OrganisationDto(
          o.id(),
          o.raisonSociale(),
          o.nif(),
          o.rccm(),
          o.adresse(),
          o.telephone(),
          o.email(),
          o.capitalSocial(),
          o.statutVerification(),
          o.verifieeLe(),
          o.motifRefus(),
          o.dirigeants().stream().map(d -> new DirigeantDto(d.nom(), d.fonction())).toList(),
          o.actionnaires().stream()
              .map(a -> new ActionnaireDto(a.nom(), a.nationalite(), a.partPourcent()))
              .toList(),
          o.totalParts(),
          o.partGuineenne(),
          o.pieces().stream().map(PieceOrganisationDto::depuis).toList());
    }
  }

  record DirigeantDto(
      @NotBlank @Size(min = 2, max = 120) String nom,
      @NotBlank @Size(min = 2, max = 120) String fonction) {}

  /** Part du capital : nationalité en code pays ISO (GN : guinéenne). */
  record ActionnaireDto(
      @NotBlank @Size(min = 2, max = 120) String nom,
      @NotBlank @Pattern(regexp = "^[A-Z]{2}$") String nationalite,
      @NotNull @DecimalMin("0.01") @DecimalMax("100") BigDecimal partPourcent) {}

  /**
   * Déclaration de l'organisation.
   *
   * @param capitalSocial en GNF entiers
   */
  record DeclarationOrganisationDto(
      @NotBlank @Size(min = 2, max = 200) String raisonSociale,
      @NotBlank @Pattern(regexp = "^[A-Za-z0-9-]{8,20}$") String nif,
      @NotBlank @Size(min = 8, max = 20) String rccm,
      @NotBlank @Size(min = 3, max = 300) String adresse,
      @Schema(nullable = true) @Pattern(regexp = "^\\+224[0-9]{9}$") String telephone,
      @Schema(nullable = true) @Email String email,
      @NotNull @Min(0) Long capitalSocial,
      @NotNull @Size(min = 1, max = 20) List<@Valid DirigeantDto> dirigeants,
      @NotNull @Size(max = 50) List<@Valid ActionnaireDto> actionnaires) {

    Saisie versSaisie() {
      return new Saisie(
          raisonSociale.strip(),
          nif.strip(),
          rccm.strip(),
          adresse.strip(),
          telephone,
          email,
          capitalSocial,
          dirigeants.stream()
              .map(d -> new Organisation.Dirigeant(d.nom().strip(), d.fonction().strip()))
              .toList(),
          actionnaires.stream()
              .map(
                  a ->
                      new Organisation.Actionnaire(
                          a.nom().strip(), a.nationalite(), a.partPourcent()))
              .toList());
    }
  }

  record PieceOrganisationDto(
      long id,
      String typePiece,
      String nomFichier,
      String typeMime,
      long tailleOctets,
      Instant deposeLe) {

    static PieceOrganisationDto depuis(Organisation.PieceOrganisation p) {
      return new PieceOrganisationDto(
          p.id(), p.typePiece(), p.nomFichier(), p.typeMime(), p.tailleOctets(), p.deposeLe());
    }
  }

  /** Ligne de la file de vérification. */
  record LigneOrganisationDto(long id, String raisonSociale, String nif, Instant declareeLe) {}

  /**
   * Décision de la CPDM.
   *
   * @param motif obligatoire (10 caractères au moins) pour un refus
   */
  record DecisionOrganisationDto(
      boolean verifiee, @Schema(nullable = true) @Size(max = 2000) String motif) {}
}
