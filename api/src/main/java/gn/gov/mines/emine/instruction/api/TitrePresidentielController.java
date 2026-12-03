package gn.gov.mines.emine.instruction.api;

import gn.gov.mines.emine.demande.Demandes.FichierJoint;
import gn.gov.mines.emine.instruction.application.ServiceTitrePresidentiel;
import gn.gov.mines.emine.instruction.application.ServiceTitrePresidentiel.EtatTitre;
import gn.gov.mines.emine.instruction.domaine.ActePresidentiel;
import gn.gov.mines.emine.shared.erreur.CodeErreur;
import gn.gov.mines.emine.shared.erreur.ErreurMetier;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Titre attribué par décret présidentiel (US-02.12) : délibération du Conseil des ministres,
 * décret, rejet motivé et décret d'abrogation, enregistrés par la CPDM avec leur copie. Profils
 * internes seulement.
 */
@RestController
@RequestMapping("/api/v1/demandes/{id}/titre-presidentiel")
@Tag(name = "Instruction")
@Validated
class TitrePresidentielController {

  private final ServiceTitrePresidentiel service;

  TitrePresidentielController(ServiceTitrePresidentiel service) {
    this.service = service;
  }

  @GetMapping
  @Operation(
      operationId = "lireTitrePresidentiel",
      summary =
          "Circuit d'un titre attribué par décret : Conseil des ministres, décret, abrogation")
  EtatTitrePresidentielDto lire(@PathVariable long id) {
    return EtatTitrePresidentielDto.depuis(service.etat(id));
  }

  @PostMapping(value = "/conseil-ministres", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasAuthority('PERM_INSTRUIRE')")
  @Operation(
      operationId = "enregistrerConseilMinistres",
      summary =
          "Enregistrer la délibération du Conseil des ministres : projet adopté ou non, date,"
              + " motif (10 à 2000 caractères) et copie (PDF, JPG ou PNG, 10 Mo au plus)")
  void conseil(
      @PathVariable long id,
      @RequestParam("adopte") boolean adopte,
      @RequestParam("dateActe") String dateActe,
      @RequestParam("motif") String motif,
      @RequestPart("fichier") MultipartFile fichier)
      throws IOException {
    service.enregistrerConseil(
        id, adopte, date(dateActe), motif, fichier.getOriginalFilename(), fichier.getBytes());
  }

  @PostMapping(value = "/decret", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @PreAuthorize("hasAuthority('PERM_INSTRUIRE')")
  @Operation(
      operationId = "enregistrerDecretPresidentiel",
      summary =
          "Enregistrer le décret présidentiel signé hors plateforme : numéro, date et copie ; il"
              + " fait la décision favorable")
  ResultatTitrePresidentielDto decret(
      @PathVariable long id,
      @RequestParam("numero") String numero,
      @RequestParam("dateActe") String dateActe,
      @RequestPart("fichier") MultipartFile fichier)
      throws IOException {
    return new ResultatTitrePresidentielDto(
        id,
        service.enregistrerDecret(
            id, numero, date(dateActe), fichier.getOriginalFilename(), fichier.getBytes()));
  }

  @PostMapping("/rejet")
  @PreAuthorize("hasAuthority('PERM_INSTRUIRE')")
  @Operation(
      operationId = "rejeterTitrePresidentiel",
      summary =
          "Rejet motivé d'un titre présidentiel : projet non adopté par le Conseil des ministres,"
              + " ou avis conforme défavorable")
  ResultatTitrePresidentielDto rejeter(
      @PathVariable long id, @Valid @RequestBody MotifTitrePresidentielDto corps) {
    return new ResultatTitrePresidentielDto(id, service.rejeter(id, corps.motif()));
  }

  @PostMapping(value = "/abrogation", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasAuthority('PERM_INSTRUIRE')")
  @Operation(
      operationId = "enregistrerAbrogation",
      summary =
          "Enregistrer le décret d'abrogation : numéro, date, motif et copie ; la notice devient"
              + " non valide à la vérification publique")
  void abroger(
      @PathVariable long id,
      @RequestParam("numero") String numero,
      @RequestParam("dateActe") String dateActe,
      @RequestParam("motif") String motif,
      @RequestPart("fichier") MultipartFile fichier)
      throws IOException {
    service.abroger(
        id, numero, date(dateActe), motif, fichier.getOriginalFilename(), fichier.getBytes());
  }

  @GetMapping(value = "/{nature}/copie", produces = MediaType.ALL_VALUE)
  @Operation(
      operationId = "telechargerCopieActePresidentiel",
      summary = "Copie d'un acte enregistré (ou affichage dans le visualiseur : inline=true)")
  ResponseEntity<InputStreamResource> copie(
      @PathVariable long id,
      @PathVariable @Pattern(regexp = "^(conseil-ministres|decret|abrogation)$") String nature,
      @RequestParam(defaultValue = "false") boolean inline) {
    FichierJoint f = service.copie(id, nature.replace('-', '_'));
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(f.typeMime()))
        .header(
            HttpHeaders.CONTENT_DISPOSITION,
            (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(f.nomFichier(), StandardCharsets.UTF_8)
                .build()
                .toString())
        .header("X-Content-Type-Options", "nosniff")
        .body(new InputStreamResource(f.flux()));
  }

  private static LocalDate date(String texte) {
    try {
      return texte == null || texte.isBlank() ? null : LocalDate.parse(texte.strip());
    } catch (DateTimeParseException e) {
      throw new ErreurMetier(
          CodeErreur.VAL_001,
          Map.of(
              "champs",
              List.of(Map.of("champ", "dateActe", "message", "Date au format AAAA-MM-JJ."))));
    }
  }

  /** Motif du rejet (10 à 2000 caractères, contrôlé par le service). */
  record MotifTitrePresidentielDto(@Schema(nullable = true) String motif) {}

  /** Nouveau statut : {@code decision}, {@code droits_payes} ou {@code rejetee}. */
  record ResultatTitrePresidentielDto(long demandeId, String statut) {}

  /**
   * Circuit d'un titre attribué par décret présidentiel. Les actes sont à plat (champs {@code null}
   * tant qu'ils ne sont pas enregistrés : journal {@code docs/02} §6, US-02.12).
   *
   * @param decretRequis le titre est attribué par décret (sinon tout le reste est vide)
   * @param pretPourConseil avis enregistrés et dossier transmis par le Secrétaire général
   * @param conseilAdopte projet de décret adopté par le Conseil des ministres
   * @param peutConseil l'agent connecté peut enregistrer la délibération
   * @param peutDecret l'agent connecté peut enregistrer le décret
   * @param peutRejeter l'agent connecté peut prononcer le rejet motivé
   * @param peutAbroger l'agent connecté peut enregistrer le décret d'abrogation
   * @param aRegulariser titre décidé avant V55, sans décret : le décret s'enregistre avant la
   *     notice (V56)
   */
  record EtatTitrePresidentielDto(
      boolean decretRequis,
      String signataire,
      boolean pretPourConseil,
      boolean avisConformeDefavorable,
      @Schema(nullable = true) Boolean conseilAdopte,
      @Schema(nullable = true) LocalDate conseilDate,
      @Schema(nullable = true) String conseilMotif,
      @Schema(nullable = true) String conseilCopieNom,
      @Schema(nullable = true) String conseilEnregistrePar,
      @Schema(nullable = true) Instant conseilEnregistreLe,
      @Schema(nullable = true) String decretNumero,
      @Schema(nullable = true) LocalDate decretDate,
      @Schema(nullable = true) String decretCopieNom,
      @Schema(nullable = true) String decretEnregistrePar,
      @Schema(nullable = true) Instant decretEnregistreLe,
      @Schema(nullable = true) String abrogationNumero,
      @Schema(nullable = true) LocalDate abrogationDate,
      @Schema(nullable = true) String abrogationMotif,
      @Schema(nullable = true) String abrogationCopieNom,
      @Schema(nullable = true) String abrogationEnregistrePar,
      @Schema(nullable = true) Instant abrogationEnregistreLe,
      boolean peutConseil,
      boolean peutDecret,
      boolean peutRejeter,
      boolean peutAbroger,
      boolean aRegulariser) {

    static EtatTitrePresidentielDto depuis(EtatTitre e) {
      ActePresidentiel c = e.conseil().orElse(null);
      ActePresidentiel d = e.decret().orElse(null);
      ActePresidentiel a = e.abrogation().orElse(null);
      return new EtatTitrePresidentielDto(
          e.decretRequis(),
          e.signataire(),
          e.pretPourConseil(),
          e.avisConformeDefavorable(),
          c == null ? null : c.adopte(),
          champ(e.conseil(), ActePresidentiel::dateActe),
          champ(e.conseil(), ActePresidentiel::motif),
          champ(e.conseil(), ActePresidentiel::copieNom),
          champ(e.conseil(), ActePresidentiel::enregistrePar),
          champ(e.conseil(), ActePresidentiel::enregistreLe),
          d == null ? null : d.numero(),
          champ(e.decret(), ActePresidentiel::dateActe),
          champ(e.decret(), ActePresidentiel::copieNom),
          champ(e.decret(), ActePresidentiel::enregistrePar),
          champ(e.decret(), ActePresidentiel::enregistreLe),
          a == null ? null : a.numero(),
          champ(e.abrogation(), ActePresidentiel::dateActe),
          champ(e.abrogation(), ActePresidentiel::motif),
          champ(e.abrogation(), ActePresidentiel::copieNom),
          champ(e.abrogation(), ActePresidentiel::enregistrePar),
          champ(e.abrogation(), ActePresidentiel::enregistreLe),
          e.actions().conseil(),
          e.actions().decret(),
          e.actions().rejet(),
          e.actions().abrogation(),
          e.aRegulariser());
    }

    private static <T> T champ(
        Optional<ActePresidentiel> acte, java.util.function.Function<ActePresidentiel, T> f) {
      return acte.map(f).orElse(null);
    }
  }
}
