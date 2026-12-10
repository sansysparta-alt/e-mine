import { cn } from "@emine/ui";
import { COULEUR_AXE, COULEUR_GRILLE } from "./couleurs";

export type SerieBarres = { nom: string; couleur: string };

export type ColonneBarres = {
  cle: string;
  /** Étiquette courte sous l'axe (« nov. 26 »). */
  etiquette: string;
  /** Titre de l'info-bulle (« novembre 2026 »). */
  etiquetteLongue: string;
  /** Une valeur par série, positive ou nulle. */
  valeurs: number[];
  /** Valeurs mises en forme, une par série (« 12 », « 25 000 000 GNF »). */
  libelles: string[];
};

export type BarresVerticalesProps = {
  series: SerieBarres[];
  colonnes: ColonneBarres[];
  /** Graduations de l'axe des valeurs, mises en forme (« 25 M GNF »). */
  formaterAxe: (valeur: number) => string;
  /** Effectifs (demandes, documents) : graduations entières, jamais « 12,5 ». */
  entiers?: boolean;
  /** Étiquettes affichées sous l'axe (les autres colonnes restent sans étiquette). */
  etiquettesVisibles?: (index: number, total: number) => boolean;
};

/** Plus petit maximum « rond » (1, 2, 2,5, 5 × 10ⁿ) qui contient la plus grande valeur. */
export function maximumRond(valeur: number, entiers = false): number {
  if (valeur <= 0) return entiers ? 2 : 1;
  const puissance = 10 ** Math.floor(Math.log10(valeur));
  // Des effectifs : maximum pair (2, 4, 10 × 10ⁿ), pour que la graduation du milieu soit entière.
  const pas =
    (entiers ? [2, 4, 10] : [1, 2, 2.5, 5, 10]).find((p) => p * puissance >= valeur) ?? 10;
  return pas * puissance;
}

/** Hauteur d'une barre en pour cent de la zone : une valeur non nulle reste visible. */
export function hauteurBarre(valeur: number, maximum: number): number {
  if (valeur <= 0) return 0;
  return Math.max(1.5, (valeur / maximum) * 100);
}

/**
 * Barres verticales dessinées sur le serveur (lot 7, Lighthouse mobile) : aucun JavaScript de
 * graphique dans le navigateur. Une seule échelle (jamais deux sur un même graphique), barres fines
 * aux angles hauts arrondis posées sur la ligne de base, 2 px entre les séries, grille discrète,
 * légende à la couleur du texte. Survol d'une colonne : info-bulle avec le mois et chaque valeur.
 * Le graphique est décoratif pour les lecteurs d'écran : le tableau des chiffres l'accompagne
 * toujours (même composant que le PDF du rapport de pilotage, barres verticales).
 */
export function BarresVerticales({
  series,
  colonnes,
  formaterAxe,
  entiers = false,
  etiquettesVisibles = () => true,
}: BarresVerticalesProps) {
  const maximum = maximumRond(Math.max(0, ...colonnes.flatMap((c) => c.valeurs)), entiers);
  const graduations = [maximum, maximum / 2, 0];
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      {series.length > 1 ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-texte">
          {series.map((s) => (
            <li key={s.nom} className="flex items-center gap-2">
              <span className="size-3 rounded-sm" style={{ backgroundColor: s.couleur }} />
              {s.nom}
            </li>
          ))}
        </ul>
      ) : (
        // Une seule série : pas de légende (le titre la nomme), mais la même place réservée pour
        // que deux graphiques côte à côte aient leur zone de tracé à la même hauteur.
        <div className="h-5" />
      )}
      <div className="flex gap-2">
        <div
          className="flex h-56 shrink-0 flex-col justify-between text-right text-[13px] leading-none tabular-nums"
          style={{ color: COULEUR_AXE }}
        >
          {graduations.map((g) => (
            <span key={g} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
              {/* Ligne de base : « 0 », sans unité (l'unité est portée par les autres graduations). */}
              {g === 0 ? "0" : formaterAxe(g)}
            </span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative h-56 border-b" style={{ borderColor: COULEUR_GRILLE }}>
            {[0, 50].map((p) => (
              <div
                key={p}
                className="absolute inset-x-0 border-t"
                style={{ top: `${p}%`, borderColor: COULEUR_GRILLE }}
              />
            ))}
            <div className="relative flex h-full items-end gap-1 sm:gap-2">
              {colonnes.map((c, i) => (
                <div
                  key={c.cle}
                  className="group relative flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] hover:bg-ice/60"
                >
                  {c.valeurs.map((v, j) => (
                    <div
                      key={series[j]?.nom ?? j}
                      className="w-full max-w-4 rounded-t-[4px]"
                      style={{
                        height: `${hauteurBarre(v, maximum)}%`,
                        backgroundColor: series[j]?.couleur,
                      }}
                    />
                  ))}
                  <div
                    className={cn(
                      // Dans la zone de tracé, en haut : ne recouvre ni le titre ni la légende.
                      "pointer-events-none absolute top-0 z-10 hidden w-max max-w-56 rounded-lg border border-bordure bg-white px-3 py-2 text-sm text-texte shadow-sm group-hover:block",
                      i < 2
                        ? "left-0"
                        : i > colonnes.length - 3
                          ? "right-0"
                          : "left-1/2 -translate-x-1/2",
                    )}
                  >
                    <p className="mb-1 font-semibold">{c.etiquetteLongue}</p>
                    <ul className="flex flex-col gap-0.5">
                      {series.map((s, j) => (
                        <li key={s.nom} className="flex items-center gap-2">
                          <span
                            className="size-2.5 rounded-sm"
                            style={{ backgroundColor: s.couleur }}
                          />
                          {series.length > 1 ? <span>{s.nom}</span> : null}
                          <span className="ml-auto pl-3 font-semibold tabular-nums">
                            {c.libelles[j]}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </div>
          {/* Étiquettes centrées sous leur colonne ; la dernière s'aligne sur le bord droit pour ne
              jamais être coupée à 375 px (leçon L-13). */}
          <div
            className="relative h-5 pt-1 text-[13px] whitespace-nowrap"
            style={{ color: COULEUR_AXE }}
          >
            {colonnes.map((c, i) =>
              etiquettesVisibles(i, colonnes.length) ? (
                <span
                  key={c.cle}
                  className={cn(
                    "absolute top-1",
                    i === colonnes.length - 1 ? "right-0" : "-translate-x-1/2",
                  )}
                  style={
                    i === colonnes.length - 1
                      ? undefined
                      : { left: `${((i + 0.5) / colonnes.length) * 100}%` }
                  }
                >
                  {c.etiquette}
                </span>
              ) : null,
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
