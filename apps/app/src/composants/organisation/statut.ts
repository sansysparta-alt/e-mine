import type { TonBadge } from "@emine/ui";

/** États de vérification d'une organisation (API : `statutVerification`). */
export type StatutOrganisation = "a_verifier" | "verifiee" | "refusee";

/**
 * Libellé et ton du badge selon le profil (charte : orange = action attendue de vous) : pour la
 * CPDM, une organisation à vérifier est à traiter ; pour l'investisseur, elle est en cours de
 * vérification, et c'est un refus qui attend sa correction.
 */
export function presentationStatutOrganisation(
  statut: string,
  interne: boolean,
): { cle: string; ton: TonBadge } {
  switch (statut) {
    case "verifiee":
      return { cle: "verifiee", ton: "succes" };
    case "refusee":
      return { cle: "refusee", ton: interne ? "danger" : "avertissement" };
    default:
      return { cle: "aVerifier", ton: interne ? "avertissement" : "info" };
  }
}

/** Types de pièces de l'organisation, dans l'ordre d'affichage (API : `typePiece`). */
export const TYPES_PIECES = ["statuts", "extrait_rccm", "repartition_capital"] as const;
export type TypePiece = (typeof TYPES_PIECES)[number];

/** Pays proposés pour la nationalité d'un actionnaire (code ISO) ; GN : guinéenne. */
export const PAYS = [
  "GN",
  "SN",
  "ML",
  "CI",
  "LR",
  "SL",
  "FR",
  "CN",
  "AE",
  "GB",
  "US",
  "ZA",
] as const;
