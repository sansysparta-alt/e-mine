"use client";

import { type ChangeEvent, forwardRef, type InputHTMLAttributes } from "react";
import { classesChamp } from "../champ";
import { cn } from "../cn";
import { formaterSaisieMontant } from "../format";

export type ChampMontantProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  /** Unité affichée après le champ (« GNF » par défaut). */
  unite?: string;
  /** Langue d'affichage : séparateur de milliers de la langue (espace en français, virgule en anglais). */
  langue?: string;
};

/**
 * Champ de saisie d'un montant (socle, lot 6-bis R4) : les chiffres sont groupés par trois pendant
 * la frappe (« 4 500 000 »), comme partout ailleurs ; l'unité suit le champ. Compatible avec
 * React Hook Form (`register`) et avec un état contrôlé : `onChange` reçoit la valeur déjà mise en
 * forme ; `lireSaisieMontant` en tire le nombre.
 */
export const ChampMontant = forwardRef<HTMLInputElement, ChampMontantProps>(function ChampMontant(
  { unite = "GNF", langue = "fr", className, onChange, ...props },
  ref,
) {
  function surSaisie(e: ChangeEvent<HTMLInputElement>) {
    const champ = e.target;
    const avant = champ.value;
    const curseur = champ.selectionStart ?? avant.length;
    // Position du curseur exprimée en chiffres, pour la retrouver après la mise en forme.
    const chiffresAvantCurseur = avant.slice(0, curseur).replace(/\D/g, "").length;
    const apres = formaterSaisieMontant(avant, langue);
    champ.value = apres;
    let position = 0;
    for (let vus = 0; position < apres.length && vus < chiffresAvantCurseur; position++) {
      if (/\d/.test(apres[position] ?? "")) vus++;
    }
    if (document.activeElement === champ) champ.setSelectionRange(position, position);
    onChange?.(e);
  }
  return (
    <span className="flex items-center gap-2">
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        {...props}
        onChange={surSaisie}
        className={cn(classesChamp, "tabular-nums", className)}
      />
      {unite ? (
        <span aria-hidden="true" className="text-texte-doux">
          {unite}
        </span>
      ) : null}
    </span>
  );
});
