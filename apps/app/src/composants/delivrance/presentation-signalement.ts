import type { SignalementDto } from "@emine/api-client";
import type { TonBadge } from "@emine/ui";

/** Statut d'un signalement présenté au profil connecté (un seul badge, code couleur commun). */
export function presentationSignalement(s: Pick<SignalementDto, "statut" | "aTraiterParMoi">): {
  cle: "aDecider" | "attenteSignataire" | "revoque" | "classe";
  ton: TonBadge;
} {
  if (s.statut === "annule") return { cle: "revoque", ton: "danger" };
  if (s.statut === "classe") return { cle: "classe", ton: "succes" };
  return s.aTraiterParMoi
    ? { cle: "aDecider", ton: "avertissement" }
    : { cle: "attenteSignataire", ton: "neutre" };
}
