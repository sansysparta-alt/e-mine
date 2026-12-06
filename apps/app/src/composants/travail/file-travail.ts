import { tailleAutorisee } from "@emine/ui";
/**
 * File de travail de l'agent (correctifs J5, parcours fluides) : une seule page « À traiter », des
 * groupes définis selon le profil (règle du socle : filtres métier par profil), l'action attendue
 * pour chaque dossier, et le traitement en série (dossier suivant ouvert après chaque action).
 */
export const CLES_GROUPE = [
  "tout",
  "a-examiner",
  "avis-a-rendre",
  "avis-instances",
  "au-parapheur",
  "sans-reponse",
  "frais-attendus",
  "a-decider",
  "a-signer",
  // US-02.12 : titre attribué par décret présidentiel (guichet unique, CPDM).
  "conseil-ministres",
  "decret",
  "notice",
  // US-02.16 : droits non payés dans le délai (guichet unique, CPDM), rejet motivé.
  "paiement-depasse",
] as const;
export type CleGroupe = (typeof CLES_GROUPE)[number];

/** Action attendue de l'agent sur un dossier ; null = rien à faire (information). */
export type ActionAttendue = "examiner" | "aviser" | "decider" | "signer";

/** Paramètres de la liste des demandes (API) qui définissent un groupe. */
export type ParametresGroupe = {
  aTraiter?: boolean;
  groupe?: string;
  statut?: string[];
  fraisPayes?: boolean;
};

export type Groupe = {
  cle: CleGroupe;
  /** Filtre de l'API : la règle « À traiter » est calculée par l'API (une seule définition). */
  params: ParametresGroupe;
  /** Le groupe se traite en série (bouton « Commencer le traitement »). */
  actionnable: boolean;
  /** Nombre de dossiers, donné par l'API (compteur « à traiter »), s'il est connu. */
  nombre?: number;
};

export type ProfilTravail = {
  interne: boolean;
  permissions: string[];
  profil: { code: string };
};

/** Réponse de l'API « à traiter » (même règle que la liste filtrée). */
export type CompteurATraiter = { total: number; groupes: { cle: string; nombre: number }[] };

const CLES_AGENT: readonly string[] = [
  "a-examiner",
  "avis-a-rendre",
  // US-02.13 : avis des instances consultées (service instructeur), parapheur du SG.
  "avis-instances",
  "au-parapheur",
  "sans-reponse",
  "a-decider",
  "a-signer",
  // US-02.12 : actes présidentiels enregistrés par la CPDM, puis notice d'enregistrement.
  "conseil-ministres",
  "decret",
  "notice",
  // US-02.16 : délai de paiement des droits dépassé (guichet unique).
  "paiement-depasse",
];

/**
 * Groupes de la file de travail de l'agent, construits à partir du compteur « à traiter » de l'API
 * (la règle n'existe qu'une fois, côté API) : « Tout » s'il a plusieurs groupes, ses groupes, et
 * pour le guichet le suivi des frais attendus (information, pas une action).
 */
export function groupesDepuis(aTraiter: CompteurATraiter, p: ProfilTravail): Groupe[] {
  if (!p.interne) return [];
  const api = aTraiter.groupes.filter((g) => CLES_AGENT.includes(g.cle));
  const groupes: Groupe[] = [];
  if (api.length > 1) {
    groupes.push({
      cle: "tout",
      params: { aTraiter: true },
      actionnable: true,
      nombre: aTraiter.total,
    });
  }
  for (const g of api) {
    groupes.push({
      cle: g.cle as CleGroupe,
      params: { groupe: g.cle },
      actionnable: true,
      nombre: g.nombre,
    });
  }
  if (p.permissions.includes("INSTRUIRE")) {
    groupes.push({
      cle: "frais-attendus",
      params: { statut: ["deposee"], fraisPayes: false },
      actionnable: false,
    });
  }
  return groupes;
}

/** Nombre de filtres de la rangée principale (skill ecran : 4 ou 5 filtres métier). */
export const FILTRES_VISIBLES_MAX = 5;

/**
 * Répartition des files entre la rangée principale et « Plus de filtres » (skill ecran : 4 ou 5
 * filtres) : au-delà de cinq, la rangée garde « Tout », la file affichée et les files qui ont des
 * dossiers, dans l'ordre ; les autres (vides d'abord) et les files d'information passent dans « Plus
 * de filtres ». En deçà, rien ne change (files d'information à part, « Pour information »).
 */
export function repartirFiltres(
  groupes: readonly Groupe[],
  actif: CleGroupe,
  totaux: Record<string, number>,
): { visibles: Groupe[]; information: Groupe[]; plus: Groupe[] } {
  const actions = groupes.filter((g) => g.actionnable);
  const information = groupes.filter((g) => !g.actionnable);
  if (actions.length + information.length <= FILTRES_VISIBLES_MAX) {
    return { visibles: actions, information, plus: [] };
  }
  const prioritaire = (g: Groupe) =>
    g.cle === "tout" || g.cle === actif ? 0 : (totaux[g.cle] ?? 0) > 0 ? 1 : 2;
  const gardes = new Set(
    [...actions]
      .map((g, i) => ({ g, i }))
      .sort((x, y) => prioritaire(x.g) - prioritaire(y.g) || x.i - y.i)
      .slice(0, FILTRES_VISIBLES_MAX)
      .map(({ g }) => g.cle),
  );
  return {
    visibles: actions.filter((g) => gardes.has(g.cle)),
    information: [],
    plus: [...actions.filter((g) => !gardes.has(g.cle)), ...information],
  };
}

/** Clé du libellé d'une file : « signataire » quand « Tout » ne réunit que des décisions et signatures. */
export type CleLibelleFile = CleGroupe | "signataire";

/**
 * Libellé d'une file selon ce qu'elle contient (recette du lot 6-ter) : pour le Ministre ou le
 * Directeur, « Tout » ne réunit que ses décisions et signatures, d'où « Documents à signer ».
 */
export function cleLibelleFile(cle: CleGroupe, groupes: readonly Groupe[]): CleLibelleFile {
  if (cle !== "tout") return cle;
  const actions = groupes.filter((g) => g.cle !== "tout" && g.actionnable);
  return actions.length > 0 && actions.every((g) => g.cle === "a-decider" || g.cle === "a-signer")
    ? "signataire"
    : "tout";
}

/**
 * Paramètres de la liste des demandes (API) pour un groupe, par échéance du délai (US-05.6) : les
 * dossiers en retard d'abord, puis les plus proches du dépassement ; à égalité, le plus ancien.
 */
export function parametresListe(groupe: Groupe) {
  return { ...groupe.params, tri: "echeance" as const, sens: "asc" as const };
}

/** Action attendue de l'agent selon le statut (et les frais pour une demande déposée). */
export function actionPour(statut: string, fraisPayes: boolean): ActionAttendue | null {
  if (statut === "deposee") return fraisPayes ? "examiner" : null;
  if (statut === "en_instruction") return "aviser";
  if (statut === "recevable" || statut === "avis_rendu") return "decider";
  if (statut === "droits_payes") return "signer";
  return null;
}

/** Groupe où revenir après chaque type d'action, hors traitement en série. */
export const GROUPE_PAR_ACTION: Record<ActionAttendue, CleGroupe> = {
  examiner: "a-examiner",
  aviser: "avis-a-rendre",
  decider: "a-decider",
  signer: "a-signer",
};

const RESULTATS = [
  "recevable",
  "rejetee",
  "decision",
  "droits_payes",
  "delivree",
  "complement_requis",
  "relance",
  "en_instruction",
  "avis",
  "avis_rendu",
  "transmise",
  "renvoyee",
  "presentee",
  "conseil",
  "decret",
] as const;
export type ResultatAction = (typeof RESULTATS)[number];
const NUMERO = /^DEM-\d{4}-\d{6}$/;
// Code à 3 lettres (documents d'avant V49) ou sigle officiel (PESI-2026-0001, AEXP-A-2026-0001).
const NUMERO_DOCUMENT = /^[A-Z]{2,5}(-[A-Z]{1,4})?-\d{4}-\d{4,}$/;

/** Action qui vient d'être menée (message de confirmation), lue dans l'adresse et validée. */
export type ActionFaite = { numero: string; resultat: ResultatAction; document?: string };

export function lireActionFaite(p: {
  numero?: string;
  resultat?: string;
  document?: string;
}): ActionFaite | undefined {
  const resultat = RESULTATS.find((r) => r === p.resultat);
  if (!p.numero || !NUMERO.test(p.numero) || !resultat) return undefined;
  return {
    numero: p.numero,
    resultat,
    ...(p.document && NUMERO_DOCUMENT.test(p.document) ? { document: p.document } : {}),
  };
}

export type ParametresTravail = {
  groupe?: string;
  q?: string;
  page?: string;
  taille?: string;
  traitee?: string;
  resultat?: string;
  document?: string;
};

/** Paramètres de la page « À traiter », validés contre les groupes du profil. */
export function lireParametresTravail(p: ParametresTravail, groupes: Groupe[]) {
  const groupe = groupes.find((g) => g.cle === p.groupe) ?? groupes[0];
  if (!groupe) throw new Error("Aucune file de travail pour ce profil");
  const page = Math.max(1, Number.parseInt(p.page ?? "1", 10) || 1);
  const tailleDemandee = Number.parseInt(p.taille ?? "", 10);
  const taille = tailleAutorisee(tailleDemandee);
  const q = p.q?.trim().slice(0, 100) || undefined;
  const faite = lireActionFaite({ numero: p.traitee, resultat: p.resultat, document: p.document });
  return { groupe, page, taille, q, faite };
}

/** Adresse d'un dossier ouvert depuis la file (traitement en série). */
export function adresseFiche(id: number, groupe: CleGroupe): string {
  return `/demandes/${id}?file=${groupe}`;
}

/**
 * Lit la file de traitement en série page par page, **sans limite fixe**, mais seulement jusqu'à
 * ce que le dossier courant et son voisin suivant soient connus : un guichet dont la file compte
 * des milliers de dossiers ne lit pas tout à chaque ouverture (aucune lecture inutile). `total`
 * est celui de l'API (première page).
 */
export async function lireFileJusquAuCourant(
  lirePage: (page: number) => Promise<{ ids: number[]; total: number }>,
  courant: number,
): Promise<{ ids: number[]; total: number; appels: number }> {
  const ids: number[] = [];
  let total = 0;
  let appels = 0;
  for (let page = 1; ; page += 1) {
    const lot = await lirePage(page);
    appels += 1;
    if (page === 1) total = lot.total;
    ids.push(...lot.ids);
    const index = ids.indexOf(courant);
    const fini = lot.ids.length === 0 || ids.length >= lot.total;
    if (fini || (index >= 0 && index + 1 < ids.length)) break;
  }
  return { ids, total: Math.max(total, ids.length), appels };
}

/** Position du dossier dans la file et dossiers voisins (identifiants dans l'ordre de la file). */
export function positionDansFile(ids: number[], courant: number) {
  const index = ids.indexOf(courant);
  if (index < 0) return { dansLaFile: false as const, total: ids.length, premier: ids[0] ?? null };
  return {
    dansLaFile: true as const,
    total: ids.length,
    position: index + 1,
    precedent: index > 0 ? (ids[index - 1] ?? null) : null,
    suivant: index + 1 < ids.length ? (ids[index + 1] ?? null) : null,
  };
}

/**
 * Contexte du traitement en série transmis aux actions (recevabilité, décision, signature) :
 * groupe de la file et dossier à ouvrir ensuite (null = c'était le dernier).
 */
export type ContexteSerie = { groupe: CleGroupe; suivant: number | null };

/**
 * Adresse où aller après une action réussie : le dossier suivant de la file (avec la confirmation
 * de ce qui vient d'être fait), sinon la page « À traiter » avec cette confirmation.
 */
export function adresseApresAction(
  serie: ContexteSerie | null,
  groupeParDefaut: CleGroupe,
  faite: ActionFaite,
): string {
  const q = new URLSearchParams();
  if (serie?.suivant != null) {
    q.set("file", serie.groupe);
    q.set("fait", faite.numero);
    q.set("resultat", faite.resultat);
    if (faite.document) q.set("document", faite.document);
    return `/demandes/${serie.suivant}?${q.toString()}`;
  }
  q.set("groupe", serie?.groupe ?? groupeParDefaut);
  q.set("traitee", faite.numero);
  q.set("resultat", faite.resultat);
  if (faite.document) q.set("document", faite.document);
  return `/a-traiter?${q.toString()}`;
}
