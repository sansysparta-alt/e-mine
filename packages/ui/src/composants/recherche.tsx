"use client";

import { Loader2, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { classesChamp } from "../champ";
import { cn } from "../cn";

/** Délai entre la dernière frappe et la recherche (ms). */
export const DELAI_RECHERCHE_MS = 300;

export type ChampRechercheProps = {
  libelle: string;
  nom?: string;
  valeur?: string;
  placeholder?: string;
  boutonLibelle: string;
  /** Paramètres à conserver lors de la recherche (filtres, tri). */
  conserver?: Record<string, string | undefined>;
  /**
   * Recherche pendant la saisie : appelé après un court délai sans frappe, avec le texte nettoyé.
   * Sans ce rappel, la recherche part à la validation du formulaire (fonctionne sans JavaScript).
   */
  surRecherche?: (texte: string) => void;
  /** Recherche en cours (indicateur discret dans le champ). */
  enCours?: boolean;
  delaiMs?: number;
  /**
   * Suggestions proposées pendant la saisie (recherches récentes, noms de documents…), filtrées
   * par le navigateur (`datalist`, accessible au clavier et aux lecteurs d'écran).
   */
  suggestions?: string[];
  /** Libellé de la croix qui vide le champ (affichée dès qu'un texte est saisi). */
  libelleVider?: string;
  /** Page de destination de la recherche (par défaut la page courante), ex. `/catalogue`. */
  action?: string;
  /**
   * Grande recherche d'une page d'accueil : libellé visible au-dessus, champ et bouton plus hauts,
   * bouton principal toujours affiché, toute la largeur disponible.
   */
  grand?: boolean;
  /** Garde le bouton de recherche visible même quand la recherche part pendant la saisie. */
  boutonVisible?: boolean;
  /** Classes de largeur du formulaire (par défaut `max-w-md`). */
  className?: string;
};

/** Nombre maximal de suggestions proposées. */
const MAX_SUGGESTIONS = 12;

/**
 * Champ de recherche du socle : formulaire GET (Entrée, sans JavaScript) et, avec `surRecherche`,
 * résultats mis à jour pendant la saisie après un court délai. Le bouton de validation reste
 * présent pour les lecteurs d'écran et la touche Entrée, mais n'est plus affiché.
 */
export function ChampRecherche({
  libelle,
  nom = "q",
  valeur,
  placeholder,
  boutonLibelle,
  conserver = {},
  surRecherche,
  enCours = false,
  delaiMs = DELAI_RECHERCHE_MS,
  suggestions = [],
  libelleVider = "Effacer la recherche",
  action,
  grand = false,
  boutonVisible = false,
  className,
}: ChampRechercheProps) {
  const idChamp = useId();
  const minuterie = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const champ = useRef<HTMLInputElement>(null);
  const [texte, setTexte] = useState(valeur ?? "");
  const idSuggestions = useId();
  // Recherche changée hors du champ (lien « Effacer la recherche », retour arrière) : le champ suit,
  // sans toucher à ce que l'utilisateur est en train de taper.
  const [valeurConnue, setValeurConnue] = useState(valeur);
  if (valeur !== valeurConnue) {
    setValeurConnue(valeur);
    if ((valeur ?? "") !== texte.trim()) setTexte(valeur ?? "");
  }
  useEffect(() => () => clearTimeout(minuterie.current), []);
  const proposees = [...new Set(suggestions.map((x) => x.trim()).filter(Boolean))].slice(
    0,
    MAX_SUGGESTIONS,
  );

  const vider = () => {
    setTexte("");
    clearTimeout(minuterie.current);
    surRecherche?.("");
    champ.current?.focus();
  };

  const saisie = (
    <>
      <Search
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-texte-doux",
          grand ? "size-6" : "size-4",
        )}
      />
      <input
        id={idChamp}
        type="search"
        name={nom}
        ref={champ}
        value={texte}
        placeholder={placeholder}
        autoComplete="off"
        list={proposees.length > 0 ? idSuggestions : undefined}
        onChange={(e) => {
          setTexte(e.target.value);
          if (!surRecherche) return;
          const saisi = e.target.value.trim();
          clearTimeout(minuterie.current);
          minuterie.current = setTimeout(() => surRecherche(saisi), delaiMs);
        }}
        className={cn(
          classesChamp,
          // Pas de flèche ▼ de la liste de suggestions (Chrome) : le champ ne doit pas passer pour une
          // liste déroulante (recette du lot 6-ter) ; les suggestions s'ouvrent à la saisie.
          "pl-9 [&::-webkit-calendar-picker-indicator]:hidden! [&::-webkit-search-cancel-button]:appearance-none",
          (surRecherche || texte) && "pr-20",
          grand && "min-h-14 pr-14 pl-11 text-lg",
        )}
      />
      {proposees.length > 0 ? (
        <datalist id={idSuggestions}>
          {proposees.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      ) : null}
      {enCours ? (
        <Loader2
          aria-hidden="true"
          className="absolute top-1/2 right-12 size-4 -translate-y-1/2 text-texte-doux motion-safe:animate-spin"
        />
      ) : null}
    </>
  );

  const champsCaches = Object.entries(conserver).map(([cle, v]) =>
    v ? <input key={cle} type="hidden" name={cle} value={v} /> : null,
  );

  if (grand) {
    // Grande recherche d'accueil : libellé visible au-dessus (charte F1), champ et bouton principal
    // côte à côte à l'ordinateur, l'un sous l'autre à 375 px ; la croix reste dans le champ.
    return (
      <form
        method="get"
        action={action}
        role="search"
        className="flex w-full max-w-2xl flex-col gap-2"
      >
        {champsCaches}
        <label htmlFor={idChamp} className="text-lg font-semibold text-navy">
          {libelle}
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            {saisie}
            {texte ? (
              <button
                type="button"
                aria-label={libelleVider}
                onClick={vider}
                className="absolute top-1/2 right-1.5 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-texte-doux hover:bg-ice"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            ) : null}
          </div>
          <button
            type="submit"
            className="min-h-14 shrink-0 rounded-lg bg-royal px-6 text-lg font-semibold text-white hover:bg-navy"
          >
            {boutonLibelle}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      method="get"
      action={action}
      role="search"
      className={cn("flex w-full max-w-md gap-2", className)}
      onSubmit={(e) => {
        if (!surRecherche) return;
        e.preventDefault();
        clearTimeout(minuterie.current);
        const champ = e.currentTarget.elements.namedItem(nom) as HTMLInputElement | null;
        surRecherche((champ?.value ?? "").trim());
      }}
    >
      {champsCaches}
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">{libelle}</span>
        {saisie}
      </label>
      {texte ? (
        <button
          type="button"
          aria-label={libelleVider}
          onClick={vider}
          className="-ml-13 flex size-11 shrink-0 items-center justify-center self-center rounded-lg text-texte-doux hover:bg-ice"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      ) : null}
      <button
        type="submit"
        className={cn(
          "min-h-11 rounded-lg border-2 border-royal bg-white px-4 font-semibold text-royal hover:bg-ice",
          surRecherche && !boutonVisible && "sr-only",
        )}
      >
        {boutonLibelle}
      </button>
    </form>
  );
}
