"use client";

import type { JourFerieDto } from "@emine/api-client";
import { Bouton, classesChamp } from "@emine/ui";
import { Plus, Trash2 } from "@emine/ui/icones";
import { useTranslations } from "next-intl";

/** Jour férié en cours de saisie (« à confirmer » est déduit par l'API de l'absence de source). */
export type JourFerieSaisi = Pick<JourFerieDto, "date" | "libelleFr" | "libelleEn" | "source">;

export type ProblemeDroits = "delai" | "rappel" | null;
export type ProblemeFerie = "date" | "libelle" | "doublon" | null;

/** Délai des droits (1 à 90 jours ouvrables) et rappel (1 à 30, avant l'échéance). */
export function problemeDroits(delai: number | null, rappel: number | null): ProblemeDroits {
  if (delai === null || !Number.isInteger(delai) || delai < 1 || delai > 90) return "delai";
  if (rappel === null || !Number.isInteger(rappel) || rappel < 1 || rappel > 30 || rappel >= delai)
    return "rappel";
  return null;
}

/** Une ligne du calendrier : date valide, libellé français de 2 à 80 caractères, date unique. */
export function problemesFeries(jours: JourFerieSaisi[]): ProblemeFerie[] {
  return jours.map((j, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(j.date ?? "")) return "date";
    const libelle = (j.libelleFr ?? "").trim();
    if (libelle.length < 2 || libelle.length > 80) return "libelle";
    if (jours.findIndex((k) => k.date === j.date) !== i) return "doublon";
    return null;
  });
}

type Props = {
  delai: number | null;
  rappel: number | null;
  jours: JourFerieSaisi[];
  soumis: boolean;
  surDroits: (delai: number | null, rappel: number | null) => void;
  surJours: (jours: JourFerieSaisi[]) => void;
};

/**
 * Paramètres du décret D/2014/012 dans la règle des délais (US-02.16, L7-Q7, L7-Q10) : droits à
 * payer sous N jours ouvrables avec un rappel, et calendrier des jours fériés (jours ouvrables =
 * lundi à vendredi, hors fériés). Une date sans texte source est « à confirmer ».
 */
export function ChampsDroitsFeries({ delai, rappel, jours, soumis, surDroits, surJours }: Props) {
  const t = useTranslations("parametres.delais");
  const pDroits = problemeDroits(delai, rappel);
  const pJours = problemesFeries(jours);
  const nombre = (x: number) => (Number.isNaN(x) ? null : x);
  const changerJour = (i: number, p: Partial<JourFerieSaisi>) =>
    surJours(jours.map((j, k) => (k === i ? { ...j, ...p } : j)));

  return (
    <>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 font-semibold">{t("droits.titre")}</legend>
        <p id="droits-aide" className="text-sm text-texte-doux">
          {t("droits.aide")}
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="droits-delai" className="font-semibold">
              {t("droits.delai")}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="droits-delai"
                type="number"
                inputMode="numeric"
                min={1}
                max={90}
                value={delai ?? ""}
                onChange={(e) => surDroits(nombre(e.target.valueAsNumber), rappel)}
                aria-invalid={pDroits === "delai" ? true : undefined}
                aria-describedby={
                  pDroits === "delai" ? "droits-aide droits-delai-erreur" : "droits-aide"
                }
                className={`${classesChamp} w-28`}
              />
              <span className="text-texte-doux">{t("droits.unite")}</span>
            </div>
            {pDroits === "delai" ? (
              <p id="droits-delai-erreur" className="text-sm font-semibold text-danger">
                {t("droits.erreurDelai")}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="droits-rappel" className="font-semibold">
              {t("droits.rappel")}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="droits-rappel"
                type="number"
                inputMode="numeric"
                min={1}
                max={30}
                value={rappel ?? ""}
                onChange={(e) => surDroits(delai, nombre(e.target.valueAsNumber))}
                aria-invalid={pDroits === "rappel" ? true : undefined}
                aria-describedby={
                  pDroits === "rappel" ? "droits-aide droits-rappel-erreur" : "droits-aide"
                }
                className={`${classesChamp} w-28`}
              />
              <span className="text-texte-doux">{t("droits.unite")}</span>
            </div>
            {pDroits === "rappel" ? (
              <p id="droits-rappel-erreur" className="text-sm font-semibold text-danger">
                {t("droits.erreurRappel")}
              </p>
            ) : null}
          </div>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 font-semibold">{t("feries.titre")}</legend>
        <p className="text-sm text-texte-doux">{t("feries.aide")}</p>
        <ul className="flex flex-col gap-3">
          {jours.map((j, i) => {
            const p = soumis ? pJours[i] : null;
            const idErreur = `ferie-${i}-erreur`;
            return (
              <li
                key={i}
                className="grid grid-cols-1 gap-3 rounded-lg border border-bordure p-3 sm:grid-cols-[10rem_1fr_1fr]"
              >
                <div className="flex flex-col gap-1">
                  <label htmlFor={`ferie-${i}-date`} className="text-sm font-semibold">
                    {t("feries.date")}
                  </label>
                  <input
                    id={`ferie-${i}-date`}
                    type="date"
                    value={j.date ?? ""}
                    onChange={(e) => changerJour(i, { date: e.target.value })}
                    aria-invalid={p === "date" || p === "doublon" ? true : undefined}
                    aria-describedby={p === "date" || p === "doublon" ? idErreur : undefined}
                    className={classesChamp}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor={`ferie-${i}-fr`} className="text-sm font-semibold">
                    {t("feries.libelleFr")}
                  </label>
                  <input
                    id={`ferie-${i}-fr`}
                    value={j.libelleFr ?? ""}
                    maxLength={80}
                    onChange={(e) => changerJour(i, { libelleFr: e.target.value })}
                    aria-invalid={p === "libelle" ? true : undefined}
                    aria-describedby={p === "libelle" ? idErreur : undefined}
                    className={classesChamp}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor={`ferie-${i}-en`} className="text-sm font-semibold">
                    {t("feries.libelleEn")}
                  </label>
                  <input
                    id={`ferie-${i}-en`}
                    value={j.libelleEn ?? ""}
                    maxLength={80}
                    onChange={(e) => changerJour(i, { libelleEn: e.target.value || null })}
                    className={classesChamp}
                  />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <label htmlFor={`ferie-${i}-source`} className="text-sm font-semibold">
                    {t("feries.source")}
                  </label>
                  <input
                    id={`ferie-${i}-source`}
                    value={j.source ?? ""}
                    maxLength={200}
                    placeholder={t("feries.sourceExemple")}
                    onChange={(e) => changerJour(i, { source: e.target.value || null })}
                    className={classesChamp}
                  />
                </div>
                <div className="flex items-end">
                  <Bouton
                    type="button"
                    variante="secondaire"
                    onClick={() => surJours(jours.filter((_, k) => k !== i))}
                    aria-label={`${t("feries.retirer")} ${j.libelleFr ?? ""}`.trim()}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    {t("feries.retirer")}
                  </Bouton>
                </div>
                {p ? (
                  <p id={idErreur} className="text-sm font-semibold text-danger sm:col-span-3">
                    {t(`feries.erreurs.${p}`)}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div>
          <Bouton
            type="button"
            variante="secondaire"
            onClick={() =>
              surJours([...jours, { date: "", libelleFr: "", libelleEn: null, source: null }])
            }
          >
            <Plus aria-hidden="true" className="size-4" />
            {t("feries.ajouter")}
          </Bouton>
        </div>
      </fieldset>
    </>
  );
}
