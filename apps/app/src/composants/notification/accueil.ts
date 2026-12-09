import { cheminAutorise } from "@/navigation/acces";

type Profil = Parameters<typeof cheminAutorise>[1];

/**
 * Textes et action du centre de notifications selon le profil connecté (T1 : aucune phrase qui ne
 * le concerne pas ; S2 : l'état vide propose l'action suivante). Un agent qui a une file « À
 * traiter » y est conduit ; le profil qui encaisse (Responsable fiscal, lot N1) est prévenu des
 * paiements à vérifier et conduit à « À vérifier » ; le demandeur suit ses dossiers.
 */
export type AccueilNotifications = {
  /** Variante des textes : `demandeur`, `agent` (dossiers) ou `fiscal` (paiements). */
  textes: "demandeur" | "agent" | "fiscal";
  /** Bouton de l'état vide, ou `null`. */
  action: { href: "/a-traiter" | "/a-verifier"; cle: "actionAgent" | "actionFiscal" } | null;
};

export function accueilNotifications(moi: Profil & { interne: boolean }): AccueilNotifications {
  if (!moi.interne) return { textes: "demandeur", action: null };
  if (cheminAutorise("/a-traiter", moi)) {
    return { textes: "agent", action: { href: "/a-traiter", cle: "actionAgent" } };
  }
  if (cheminAutorise("/a-verifier", moi)) {
    return { textes: "fiscal", action: { href: "/a-verifier", cle: "actionFiscal" } };
  }
  return { textes: "agent", action: null };
}

/**
 * Contenu d'une vue de la liste. Le nombre du filtre « À faire » (celui de la cloche) compte aussi
 * des actions sans notification : sur cette vue sans ligne, l'encadré qui les montre prend la place
 * de l'état vide, sinon « Rien à faire » contredirait l'en-tête.
 */
export function affichageVue(v: {
  total: number;
  sansNotification: number;
  vue: "a-faire" | "information" | undefined;
}): "liste" | "vide" | "encadre-a-la-place-du-vide" {
  if (v.total > 0) return "liste";
  return v.vue === "a-faire" && v.sansNotification > 0 ? "encadre-a-la-place-du-vide" : "vide";
}
