"use client";

import { classesChamp } from "@emine/ui";
import { useTranslations } from "next-intl";
import { useState } from "react";

/** « 2026-11-23 » → « 23/11/2026 » (autre valeur : inchangée). */
export function isoVersAffichage(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** « 23/11/2026 » → « 2026-11-23 » (saisie incomplète ou invalide : renvoyée telle quelle). */
export function affichageVersIso(saisie: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(saisie.trim());
  if (!m) return saisie;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : saisie;
}

/** Champ « Date d'effet » d'une proposition, avec son aide et son erreur. */
export function ChampDateEffet({
  id,
  valeur,
  surChangement,
  erreur,
}: {
  id: string;
  valeur: string;
  surChangement: (v: string) => void;
  erreur?: string;
}) {
  const t = useTranslations("gouvernance.champDate");
  // Saisie JJ/MM/AAAA (règle D3) : le champ natif suit la langue du navigateur, pas celle du projet.
  const [saisie, setSaisie] = useState(() => isoVersAffichage(valeur));
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold text-navy">
        {t("libelle")}{" "}
        <span aria-hidden="true" className="text-danger">
          *
        </span>
        <span className="sr-only">({t("obligatoire")})</span>
      </label>
      <p id={`${id}-aide`} className="text-sm text-texte-doux">
        {t("aide")}
      </p>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={t("format")}
        maxLength={10}
        value={saisie}
        onChange={(e) => {
          setSaisie(e.target.value);
          surChangement(affichageVersIso(e.target.value));
        }}
        aria-describedby={`${id}-aide${erreur ? ` ${id}-erreur` : ""}`}
        aria-invalid={erreur ? true : undefined}
        className={`${classesChamp} max-w-60`}
      />
      {erreur ? (
        <p id={`${id}-erreur`} className="text-sm font-semibold text-danger">
          {saisie.trim() === "" ? t("erreurVide") : erreur}
        </p>
      ) : null}
    </div>
  );
}
