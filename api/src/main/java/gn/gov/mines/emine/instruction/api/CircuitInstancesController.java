package gn.gov.mines.emine.instruction.api;

import gn.gov.mines.emine.catalogue.TypeDocument.InstanceAvis;
import gn.gov.mines.emine.demande.Demandes.FichierJoint;
import gn.gov.mines.emine.instruction.application.ServiceCircuitInstances;
import gn.gov.mines.emine.instruction.application.ServiceCircuitInstances.EtatCircuit;
import gn.gov.mines.emine.instruction.domaine.AvisInstance;
import gn.gov.mines.emine.instruction.domaine.VisaParapheur;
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
 * Avis des instances consultées (Comité technique des titres, Commission nationale des Mines,
 * Service juridique) enregistrés par le service instructeur, et parapheur du Secrétaire général
 * (US-02.13). Profils internes seulement.
 */
@RestController
@RequestMapping("/api/v1/demandes/{id}")
@Tag(name = "Instruction")
@Validated
class CircuitInstancesController {

  private final ServiceCircuitInstances service;

  CircuitInstancesController(ServiceCircuitInstances service) {
    this.service = service;
  }

  @GetMapping("/circuit")
  @Operation(
      operationId = "lireCircuitInstances",
      summary =
          "Avis des instances consultées (requis, enregistrés) et parapheur du Secrétaire général")
  EtatCircuitDto lire(@PathVariable long id) {
    return EtatCircuitDto.depuis(service.etat(id));
  }

  @PostMapping(value = "/avis-instances", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  @PreAuthorize("hasAuthority('PERM_INSTRUIRE')")
  @Operation(
      operationId = "enregistrerAvisInstance",
      summary =
          "Enregistrer l'avis d'une instance consultée : sens, date, motif (10 à 2000 caractères)"
              + " et copie (PDF, JPG ou PNG, 10 Mo au plus), par le service instructeur")
  void enregistrer(
      @PathVariable long id,
      @RequestParam("instance") @Pattern(regexp = "^[A-Z_]{2,30}$") String instance,
      @RequestParam("favorable") boolean favorable,
      @RequestParam("dateAvis") String dateAvis,
      @RequestParam("motif") String motif,
      @RequestPart("fichier") MultipartFile fichier)
      throws IOException {
    service.enregistrer(
        id,
        instance,
        favorable,
        date(dateAvis),
        motif,
        fichier.getOriginalFilename(),
        fichier.getBytes());
  }

  @GetMapping(value = "/avis-instances/{instance}/copie", produces = MediaType.ALL_VALUE)
  @Operation(
      operationId = "telechargerCopieAvisInstance",
      summary = "Copie de l'avis d'une instance (ou affichage dans le visualiseur : inline=true)")
  ResponseEntity<InputStreamResource> copie(
      @PathVariable long id,
      @PathVariable @Pattern(regexp = "^[A-Z_]{2,30}$") String instance,
      @RequestParam(defaultValue = "false") boolean inline) {
    FichierJoint f = service.copie(id, instance);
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

  @PostMapping("/parapheur/transmission")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasAuthority('PERM_VISER')")
  @Operation(
      operationId = "transmettreAuSignataire",
      summary = "Le Secrétaire général transmet le dossier au signataire (avis tous enregistrés)")
  void transmettre(@PathVariable long id) {
    service.transmettre(id);
  }

  @PostMapping("/parapheur/renvoi")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasAuthority('PERM_VISER')")
  @Operation(
      operationId = "renvoyerAuServiceInstructeur",
      summary = "Le Secrétaire général renvoie le dossier au service instructeur, avec un motif")
  void renvoyer(@PathVariable long id, @Valid @RequestBody MotifRenvoiDto corps) {
    service.renvoyer(id, corps.motif());
  }

  @PostMapping("/parapheur/presentation")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @PreAuthorize("hasAuthority('PERM_INSTRUIRE')")
  @Operation(
      operationId = "presenterAuSecretaireGeneral",
      summary =
          "Le service instructeur présente de nouveau au Secrétaire général un dossier renvoyé")
  void presenter(@PathVariable long id) {
    service.presenter(id);
  }

  private static LocalDate date(String texte) {
    try {
      return texte == null || texte.isBlank() ? null : LocalDate.parse(texte.strip());
    } catch (DateTimeParseException e) {
      throw new ErreurMetier(
          CodeErreur.VAL_001,
          Map.of(
              "champs",
              List.of(Map.of("champ", "dateAvis", "message", "Date au format AAAA-MM-JJ."))));
    }
  }

  /** Motif du renvoi (10 à 2000 caractères, contrôlé par le service). */
  record MotifRenvoiDto(@Schema(nullable = true) String motif) {}

  /**
   * Circuit d'une demande.
   *
   * @param serviceInstructeur {@code CPDM} ou {@code DNM} : service qui enregistre les avis
   * @param peutEnregistrer l'agent connecté peut enregistrer un avis maintenant
   * @param parapheur {@code sans-objet}, {@code en-attente-avis}, {@code au-parapheur}, {@code
   *     renvoye} ou {@code transmis}
   * @param peutViser le Secrétaire général peut transmettre ou renvoyer maintenant
   * @param peutPresenter l'agent connecté peut présenter de nouveau le dossier renvoyé
   * @param avisConformeDefavorable avis conforme défavorable : seul le rejet motivé
   */
  record EtatCircuitDto(
      List<LigneInstanceDto> instances,
      String serviceInstructeur,
      boolean peutEnregistrer,
      String parapheur,
      List<VisaParapheurDto> visas,
      boolean peutViser,
      boolean peutPresenter,
      boolean avisConformeDefavorable) {

    static EtatCircuitDto depuis(EtatCircuit e) {
      return new EtatCircuitDto(
          e.instances().stream()
              .map(
                  l -> {
                    InstanceAvis i = l.instance();
                    AvisInstance a = l.avis().orElse(null);
                    return new LigneInstanceDto(
                        i.code(),
                        i.libelleFr(),
                        i.libelleEn(),
                        i.conforme(),
                        a != null,
                        a == null ? null : a.favorable(),
                        a == null ? null : a.dateAvis(),
                        a == null ? null : a.motif(),
                        a == null ? null : a.copieNom(),
                        a == null ? null : a.enregistrePar(),
                        a == null ? null : a.enregistreLe());
                  })
              .toList(),
          e.serviceInstructeur(),
          e.peutEnregistrer(),
          e.parapheur().cle(),
          e.visas().stream().map(VisaParapheurDto::depuis).toList(),
          e.peutViser(),
          e.peutPresenter(),
          e.avisConformeDefavorable());
    }
  }

  /**
   * Une instance requise : à plat, champs {@code null} tant que son avis n'est pas enregistré
   * (journal {@code docs/02} §6, J2).
   *
   * @param conforme avis conforme : défavorable, il n'ouvre que le rejet motivé
   * @param dateAvis date de l'avis de l'instance
   * @param copieNom nom du fichier de la copie jointe
   * @param enregistrePar prénom et nom de l'agent qui l'a enregistré
   */
  record LigneInstanceDto(
      String code,
      String libelleFr,
      String libelleEn,
      boolean conforme,
      boolean enregistre,
      @Schema(nullable = true) Boolean favorable,
      @Schema(nullable = true) LocalDate dateAvis,
      @Schema(nullable = true) String motif,
      @Schema(nullable = true) String copieNom,
      @Schema(nullable = true) String enregistrePar,
      @Schema(nullable = true) Instant enregistreLe) {}

  /**
   * Une action du parapheur.
   *
   * @param action {@code transmise}, {@code renvoyee} ou {@code presentee}
   * @param motif motif du renvoi
   */
  record VisaParapheurDto(
      String action,
      @Schema(nullable = true) String motif,
      String auteur,
      String auteurProfil,
      Instant le) {

    static VisaParapheurDto depuis(VisaParapheur v) {
      return new VisaParapheurDto(v.action(), v.motif(), v.auteur(), v.auteurProfil(), v.le());
    }
  }
}
