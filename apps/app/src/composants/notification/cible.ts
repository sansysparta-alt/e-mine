import type { NotificationDto } from "@emine/api-client";

/**
 * Écran qu'ouvre une notification (lot 6-bis, P1.2), selon l'événement : chaque destinataire
 * arrive là où il a quelque chose à voir ou à faire. Le Responsable fiscal ouvre les remboursements
 * du statut annoncé (ordre du Trésor à enregistrer, ou refus) et « À vérifier » pour un paiement,
 * un relevé ou un complément échu qui attend sa décision (lot N1, V66, V67) ; l'import du relevé pour des
 * virements déclarés à rapprocher (US-07.9, V71) ; un événement de
 * l'organisation ouvre « Mon organisation » (investisseur) ou la fiche à vérifier (CPDM, US-01.10) ; un événement
 * d'un dossier ouvre la demande ; sinon, le centre de notifications. L'accès à l'écran reste contrôlé à l'ouverture.
 */
export function cibleNotification(
  n: Pick<NotificationDto, "modele" | "demandeId"> &
    Partial<Pick<NotificationDto, "organisationId">>,
): string {
  switch (n.modele) {
    case "ORGANISATION_VERIFIEE":
    case "ORGANISATION_REFUSEE":
      return "/organisation";
    case "ORGANISATION_A_VERIFIER":
      return n.organisationId == null ? "/notifications" : `/organisations/${n.organisationId}`;
    case "REMBOURSEMENT_VALIDE":
      return "/remboursements?statut=valide";
    case "REMBOURSEMENT_REFUSE":
      return "/remboursements?statut=refuse";
    case "VIREMENTS_A_RAPPROCHER":
      return "/releves";
    case "PAIEMENT_A_CONTROLER":
    case "RELEVE_A_DECIDER":
    case "COMPLEMENT_ECHU":
      return "/a-verifier";
    default:
      return n.demandeId == null ? "/notifications" : `/demandes/${n.demandeId}`;
  }
}

/**
 * Adresse interne sûre pour une redirection : un chemin de l'application (« /… »), jamais une
 * autre origine (« //hote », « /\hote », schéma). `null` sinon.
 */
export function cheminInterne(vers: string | null | undefined): string | null {
  if (!vers || !vers.startsWith("/") || vers.startsWith("//") || vers.includes("\\")) return null;
  // Caractères de contrôle (retours à la ligne…) refusés.
  if ([...vers].some((c) => c.charCodeAt(0) < 32)) return null;
  return vers.slice(0, 300);
}
