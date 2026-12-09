package gn.gov.mines.emine.notification.api;

import gn.gov.mines.emine.notification.application.ServiceNotificationsInternes;
import gn.gov.mines.emine.notification.application.ServiceNotificationsInternes.NotificationRedigee;
import gn.gov.mines.emine.notification.domaine.CompteursNotifications;
import gn.gov.mines.emine.shared.erreur.FabriqueProblemes;
import gn.gov.mines.emine.shared.pagination.PageResultat;
import gn.gov.mines.emine.shared.pagination.Pagination;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Centre de notifications de l'application (US-07.2) : chaque utilisateur connecté ne voit que ses
 * propres notifications (RLS), rédigées dans la langue de l'interface ({@code Accept-Language}).
 */
@RestController
@RequestMapping("/api/v1/notifications")
@Tag(name = "Notifications")
class NotificationController {

  private final ServiceNotificationsInternes service;

  NotificationController(ServiceNotificationsInternes service) {
    this.service = service;
  }

  @GetMapping
  @Operation(
      operationId = "listerNotifications",
      summary =
          "Mes notifications, des plus récentes aux plus anciennes, paginées : toutes, « à faire »"
              + " ou « pour information »")
  PageNotificationsDto lister(
      @RequestParam(required = false) Integer page,
      @RequestParam(required = false) Integer taille,
      @Parameter(
              description = "Vue ; absente : toutes",
              schema = @Schema(allowableValues = {"a-faire", "information"}))
          @RequestParam(required = false)
          String vue,
      HttpServletRequest requete) {
    String langue = FabriqueProblemes.langue(requete) == Locale.ENGLISH ? "en" : "fr";
    var lecture = service.lister(Pagination.de(page, taille), vue, langue);
    PageResultat<NotificationDto> resultat = lecture.page().map(NotificationDto::depuis);
    CompteursNotifications c = lecture.compteurs();
    return new PageNotificationsDto(
        resultat.elements(),
        resultat.page(),
        resultat.taille(),
        resultat.total(),
        resultat.totalPages(),
        c.toutes(),
        c.aFaire(),
        c.informations(),
        Math.max(0, c.aFaire() - c.lignesAFaire()),
        c.nonLues(),
        c.informationsNonLues());
  }

  @GetMapping("/compteurs")
  @Operation(
      operationId = "compterNotifications",
      summary = "Compteurs : actions à faire (cloche), non lues et informations non lues")
  CompteursNotificationsDto compteurs() {
    CompteursNotifications c = service.compteurs();
    return new CompteursNotificationsDto(
        c.toutes(), c.aFaire(), c.nonLues(), c.informationsNonLues());
  }

  @PostMapping("/{id}/lue")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(operationId = "marquerNotificationLue", summary = "Marquer une notification comme lue")
  void marquerLue(@PathVariable long id) {
    service.marquerLue(id);
  }

  @PostMapping("/lues")
  @Operation(
      operationId = "marquerNotificationsLues",
      summary =
          "Marquer comme lues mes notifications qui n'attendent plus rien de moi (les actions à faire restent mises en avant)")
  NonLuesDto marquerToutesLues() {
    service.marquerToutesLues();
    return new NonLuesDto(service.nonLues());
  }

  /**
   * Une notification.
   *
   * @param modele code de l'événement ({@code DEMANDE_DEPOSEE}…)
   * @param titre objet du message, dans la langue de l'interface
   * @param texte texte du message (paragraphes séparés par une ligne vide)
   * @param demandeId demande concernée
   * @param numeroDemande numéro de la demande concernée
   * @param creeLe date de l'événement
   * @param lue la notification a été lue
   * @param montantGnf montant à payer annoncé par le message (droits…), en GNF entiers
   * @param action action encore attendue de l'usager ({@code payer-frais}, {@code payer-droits},
   *     {@code completer}, {@code corriger-organisation}), sur la notification la plus récente qui
   *     la demande ; absente une fois faite
   */
  record NotificationDto(
      long id,
      String modele,
      String titre,
      String texte,
      @Schema(nullable = true) Long demandeId,
      @Schema(nullable = true) String numeroDemande,
      Instant creeLe,
      boolean lue,
      @Schema(nullable = true) Long montantGnf,
      @Schema(
              nullable = true,
              allowableValues = {
                "payer-frais",
                "payer-droits",
                "completer",
                "corriger-organisation"
              })
          String action,
      @Schema(
              nullable = true,
              description = "Dossier d'une notification d'agent : sigle, document et demandeur")
          String dossier,
      @Schema(
              nullable = true,
              allowableValues = {"a-faire", "traite"},
              description =
                  "Notification d'agent : une action est encore attendue (a-faire) ou plus aucune"
                      + " (traite) ; null sinon")
          String etatAction,
      @Schema(
              nullable = true,
              description = "Organisation concernée (notifications de l'organisation, US-01.10)")
          Long organisationId) {

    static NotificationDto depuis(NotificationRedigee r) {
      var n = r.notification();
      return new NotificationDto(
          n.id(),
          n.modele(),
          r.titre(),
          r.texte(),
          n.demandeId(),
          n.numeroDemande(),
          n.creeLe(),
          n.lueLe() != null,
          n.contenu().get("montant_gnf") instanceof Number m ? m.longValue() : null,
          n.action(),
          r.dossier(),
          n.actionsRestantes() == null
              ? null
              : n.actionsRestantes().isEmpty() ? "traite" : "a-faire",
          n.contenu().get("organisation_id") instanceof Number o ? o.longValue() : null);
    }
  }

  /**
   * Page de notifications d'une vue, avec les compteurs : toutes, « à faire » (pastille de la
   * cloche), « pour information » (le reste), non lues et informations non lues.
   */
  record PageNotificationsDto(
      List<NotificationDto> elements,
      int page,
      int taille,
      long total,
      int totalPages,
      long toutes,
      long aFaire,
      long informations,
      @Schema(
              description =
                  "Actions à faire comptées par la cloche mais sans notification dans la liste")
          long sansNotification,
      long nonLues,
      long informationsNonLues) {}

  /** Compteurs du centre de notifications. */
  record CompteursNotificationsDto(
      long toutes, long aFaire, long nonLues, long informationsNonLues) {}

  /** Nombre de notifications non lues. */
  record NonLuesDto(long nombre) {}
}
