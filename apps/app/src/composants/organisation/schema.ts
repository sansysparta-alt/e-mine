import type { DeclarationOrganisationDto } from "@emine/api-client";
import { lireSaisieMontant } from "@emine/ui";

export type LigneDirigeant = { nom: string; fonction: string };
export type LigneActionnaire = { nom: string; nationalite: string; part: string };

export type SaisieOrganisation = {
  raisonSociale: string;
  nif: string;
  rccm: string;
  adresse: string;
  telephone: string;
  email: string;
  capital: string;
  dirigeants: LigneDirigeant[];
  actionnaires: LigneActionnaire[];
};

/** Clé d'erreur (`organisation.erreurs.<cle>`) par champ ; `ligne` désigne la ligne d'une liste. */
export type ErreursOrganisation = Record<string, string>;

/** Part saisie à la française (« 12,5 ») → nombre, ou null si ce n'est pas un nombre. */
export function lirePart(texte: string): number | null {
  const v = texte.trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(v)) return null;
  return Number(v);
}

/** Somme des parts saisies (lignes valides), arrondie au centième. */
export function totalParts(lignes: LigneActionnaire[]): number {
  return Math.round(lignes.reduce((s, l) => s + (lirePart(l.part) ?? 0), 0) * 100) / 100;
}

/** Part des actionnaires de nationalité guinéenne (indicatif : la CPDM confirme). */
export function partGuineenne(lignes: LigneActionnaire[]): number {
  return totalParts(lignes.filter((l) => l.nationalite === "GN"));
}

/** Mêmes bornes que l'API (`DeclarationOrganisationDto`) : l'API refait le contrôle. */
export function controlerOrganisation(s: SaisieOrganisation): ErreursOrganisation {
  const e: ErreursOrganisation = {};
  if (s.raisonSociale.trim().length < 2) e["raisonSociale"] = "raisonSociale";
  if (!/^[A-Za-z0-9-]{8,20}$/.test(s.nif.trim())) e["nif"] = "nif";
  if (s.rccm.trim().length < 8 || s.rccm.trim().length > 20) e["rccm"] = "rccm";
  if (s.adresse.trim().length < 3) e["adresse"] = "adresse";
  const tel = s.telephone.replace(/\s/g, "");
  if (tel !== "" && !/^\+224[0-9]{9}$/.test(tel)) e["telephone"] = "telephone";
  if (s.email.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email.trim())) {
    e["email"] = "email";
  }
  if (lireSaisieMontant(s.capital) === null) e["capital"] = "capital";
  s.dirigeants.forEach((d, i) => {
    if (d.nom.trim().length < 2) e[`dirigeant${i}nom`] = "dirigeantNom";
    if (d.fonction.trim().length < 2) e[`dirigeant${i}fonction`] = "dirigeantFonction";
  });
  if (s.dirigeants.length === 0) e["dirigeants"] = "dirigeants";
  s.actionnaires.forEach((a, i) => {
    if (a.nom.trim().length < 2) e[`actionnaire${i}nom`] = "actionnaireNom";
    const p = lirePart(a.part);
    if (p === null || p < 0.01 || p > 100) e[`actionnaire${i}part`] = "part";
  });
  if (s.actionnaires.length > 0 && totalParts(s.actionnaires) > 100) e["actionnaires"] = "total";
  return e;
}

/** Saisie → corps de la requête (montant en GNF entiers, téléphone sans espaces). */
export function versDeclaration(s: SaisieOrganisation): DeclarationOrganisationDto {
  const tel = s.telephone.replace(/\s/g, "");
  return {
    raisonSociale: s.raisonSociale.trim(),
    nif: s.nif.trim(),
    rccm: s.rccm.trim(),
    adresse: s.adresse.trim(),
    telephone: tel === "" ? null : tel,
    email: s.email.trim() === "" ? null : s.email.trim(),
    capitalSocial: lireSaisieMontant(s.capital) ?? 0,
    dirigeants: s.dirigeants.map((d) => ({ nom: d.nom.trim(), fonction: d.fonction.trim() })),
    actionnaires: s.actionnaires.map((a) => ({
      nom: a.nom.trim(),
      nationalite: a.nationalite,
      partPourcent: lirePart(a.part) ?? 0,
    })),
  };
}
