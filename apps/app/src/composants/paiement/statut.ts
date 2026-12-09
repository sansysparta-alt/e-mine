import type { TonBadge } from "@emine/ui";

/**
 * Objet d'un paiement, dans la langue de l'écran : un complément le dit (« Complément des frais de
 * dossier », lot 6-bis).
 */
export function libelleObjetPaiement(
  p: { objet: string; complementDe?: string | null },
  tObjet: { (cle: string): string; has: (cle: string) => boolean },
): string {
  if (p.complementDe && tObjet.has(`complement.${p.objet}`)) return tObjet(`complement.${p.objet}`);
  return tObjet.has(p.objet) ? tObjet(p.objet) : p.objet;
}

/**
 * Ton du badge de chaque statut **technique** de paiement (journal d'audit, où le statut de la base
 * est affiché tel quel, libellé `statutsPaiement.*`).
 */
export const TON_PAR_STATUT_PAIEMENT: Record<string, TonBadge> = {
  initie: "info",
  en_attente: "info",
  paye: "succes",
  a_verifier: "avertissement",
  complement_attendu: "avertissement",
  echoue: "danger",
  rejete: "danger",
  expire: "neutre",
  annule: "neutre",
  remboursement_demande: "avertissement",
  rembourse: "neutre",
};

export function tonStatutPaiement(statut: string): TonBadge {
  return TON_PAR_STATUT_PAIEMENT[statut] ?? "neutre";
}

/**
 * Profil qui consulte un paiement : l'usager qui paie, le Responsable fiscal (droit
 * « encaisser ») qui vérifie et rapproche, ou un autre agent (guichet, signataire) qui suit.
 */
export type ProfilPaiement = "usager" | "fiscal" | "agent";

export type PaiementAffiche = {
  statut: string;
  moyen: string;
  /** Remboursements du paiement (US-07.5) : un paiement rejeté dit si la somme a été rendue. */
  remboursements?: { statut: string }[] | null;
};

/** Ce qu'il est advenu de la somme reçue d'un paiement rejeté (US-07.5). */
export function etatRemboursementDuRejet(
  p: Pick<PaiementAffiche, "remboursements">,
): "effectue" | "enCours" | null {
  const r = p.remboursements ?? [];
  if (r.some((x) => x.statut === "execute")) return "effectue";
  if (r.some((x) => x.statut === "demande" || x.statut === "valide")) return "enCours";
  return null;
}

/**
 * Libellé et ton du statut d'un paiement **selon le profil qui consulte** (lot 5, même règle que
 * `presentationStatut` des demandes) : le statut technique ne change pas, le libellé dit à chacun
 * ce qui le concerne ; orange = action attendue **de vous**, gris = en attente de l'autre partie.
 * Libellés dans `statutsPaiementAffiches.*`.
 *
 * - Virement choisi, pas encore déclaré : l'usager doit l'effectuer (orange) ; les agents
 *   l'attendent (gris).
 * - Virement déclaré : l'usager attend (gris « En cours de vérification ») ; le fiscal l'attend
 *   sur son prochain relevé (bleu).
 * - Montant à vérifier : action du fiscal (orange) ; l'usager et les autres agents attendent.
 * - Complément attendu (US-04.12) : l'usager doit payer le reste (orange) ; les agents l'attendent.
 */
export function presentationStatutPaiement(
  p: PaiementAffiche,
  profil: ProfilPaiement,
): { cle: string; ton: TonBadge } {
  const virement = p.moyen === "VIREMENT";
  const usager = profil === "usager";
  switch (p.statut) {
    case "initie":
      if (virement)
        return usager
          ? { cle: "virementAEffectuer", ton: "avertissement" }
          : { cle: "virementAttendu", ton: "neutre" };
      return { cle: "enCours", ton: "info" };
    case "en_attente":
      if (virement)
        return profil === "fiscal"
          ? { cle: "attenduSurReleve", ton: "info" }
          : { cle: "enVerification", ton: "neutre" };
      return { cle: "attenteConfirmation", ton: "info" };
    case "a_verifier":
      return profil === "fiscal"
        ? { cle: "aVerifier", ton: "avertissement" }
        : { cle: "enVerification", ton: "neutre" };
    case "complement_attendu":
      return usager
        ? { cle: "complementAPayer", ton: "avertissement" }
        : { cle: "complementAttendu", ton: "neutre" };
    case "paye":
      return { cle: "paye", ton: "succes" };
    case "echoue":
      return { cle: "refuse", ton: "danger" };
    case "rejete": {
      // Un seul badge : « Rejeté · remboursé », « Rejeté · remboursement en cours » ou « Rejeté ».
      const remb = etatRemboursementDuRejet(p);
      return {
        cle:
          remb === "effectue"
            ? "rejeteRembourse"
            : remb === "enCours"
              ? "rejeteRemboursementEnCours"
              : "rejete",
        ton: "danger",
      };
    }
    case "expire":
      return { cle: "expire", ton: "neutre" };
    case "annule":
      return { cle: "annule", ton: "neutre" };
    case "remboursement_demande":
      return profil === "fiscal"
        ? { cle: "remboursementAValider", ton: "avertissement" }
        : { cle: "remboursementEnCours", ton: "neutre" };
    case "rembourse":
      return { cle: "rembourse", ton: "neutre" };
    default:
      return { cle: "enCours", ton: "neutre" };
  }
}

/** Profil de consultation d'un paiement, d'après le profil connecté. */
export function profilPaiement(moi: { interne: boolean; permissions: string[] }): ProfilPaiement {
  if (!moi.interne) return "usager";
  return moi.permissions.includes("ENCAISSER") ? "fiscal" : "agent";
}

/** Paiement en ligne encore en attente de la notification de TrésorPay. */
export function enAttenteDeConfirmation(p: PaiementAffiche): boolean {
  return p.moyen !== "VIREMENT" && (p.statut === "initie" || p.statut === "en_attente");
}

/**
 * Virement pas encore déclaré dont la date limite est passée (US-04.7) : la référence n'est plus
 * valable, même avant que la tâche planifiée ne la passe à « expiré ».
 */
export function referenceVirementExpiree(
  p: PaiementAffiche & { dateExpiration?: string | null },
  maintenant: Date = new Date(),
): boolean {
  return (
    p.moyen === "VIREMENT" &&
    p.statut === "initie" &&
    p.dateExpiration != null &&
    new Date(p.dateExpiration).getTime() <= maintenant.getTime()
  );
}

/** Issue après laquelle l'usager peut relancer un paiement. */
export function peutReessayer(statut: string): boolean {
  return statut === "echoue" || statut === "annule" || statut === "expire";
}

/**
 * Somme d'un paiement payé qui peut encore être proposée au remboursement : le reçu, moins les
 * remboursements déjà proposés, validés ou effectués (un refus libère la somme). L'API refait le
 * contrôle.
 */
export function plafondRemboursement(p: {
  statut: string;
  montantGnf: number;
  montantRecuGnf?: number | null;
  remboursements?: { statut: string; montantGnf: number }[] | null;
  plafondRemboursement?: { restantGnf: number } | null;
}): number {
  if (p.statut !== "paye") return 0;
  // Lot 6-bis : plafond de la demande, tous paiements confondus, calculé par l'API.
  if (p.plafondRemboursement) return p.plafondRemboursement.restantGnf;
  const recu = p.montantRecuGnf ?? p.montantGnf;
  const deja = (p.remboursements ?? [])
    .filter((r) => r.statut !== "refuse")
    .reduce((somme, r) => somme + r.montantGnf, 0);
  return Math.max(0, recu - deja);
}

type PaiementLie = {
  reference: string;
  statut: string;
  complementDe?: string | null;
  solde?: unknown;
};

/**
 * Paiement du reste annulé parce que le reste, reçu avec la référence initiale, a été rattaché au
 * paiement initial (V68) : renvoie la référence de l'initial. Un paiement annulé par un changement
 * de moyen n'est pas concerné (l'initial n'est pas payé sans complément payé).
 */
export function rattacheAuPaiementInitial(
  p: PaiementLie,
  tous: readonly PaiementLie[],
): string | null {
  if (p.statut !== "annule" || !p.complementDe) return null;
  const initial = tous.find((x) => x.reference === p.complementDe);
  return initial?.statut === "paye" && initial.solde == null ? p.complementDe : null;
}

/** Le reste de ce paiement initial payé a été reçu avec sa référence et rattaché (V68). */
export function resteRattache(initial: PaiementLie, tous: readonly PaiementLie[]): boolean {
  return (
    initial.statut === "paye" &&
    initial.solde == null &&
    !initial.complementDe &&
    tous.some((x) => x.complementDe === initial.reference && x.statut === "annule")
  );
}
