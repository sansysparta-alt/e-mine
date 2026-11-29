"use client";

/**
 * Réglages communs des graphiques (socle, lot 6 bis) : couleurs des séries dans un ordre fixe,
 * vérifiées pour le daltonisme et le contraste sur fond blanc (Azure, puis or foncé), axes et
 * grille discrets, info-bulle aux couleurs du texte.
 */
export const COULEURS_SERIES = ["#1e6fd9", "#a8841a"] as const;
export const COULEUR_AXE = "#3b4a66";
export const COULEUR_GRILLE = "#e3e8f0";

/** Libellé de légende à la couleur du texte (la pastille porte la couleur de la série). */
export function texteLegende(valeur: string) {
  return <span className="text-texte">{valeur}</span>;
}

type ElementInfoBulle = {
  name?: string | number;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
};

export type InfoBulleProps = {
  active?: boolean;
  payload?: ElementInfoBulle[];
  /** Titre de l'info-bulle, tiré de la ligne survolée (le mois en toutes lettres). */
  titre: (ligne: Record<string, unknown>) => string;
  /** Valeur mise en forme (nombre, montant, jours). */
  valeur: (v: number) => string;
};

/** Info-bulle d'un graphique : le titre, puis chaque série avec sa pastille et sa valeur. */
export function InfoBulle({ active, payload, titre, valeur }: InfoBulleProps) {
  if (!active || !payload?.length) return null;
  const ligne = payload[0]?.payload ?? {};
  return (
    <div className="rounded-lg border border-bordure bg-white px-3 py-2 text-sm text-texte shadow-sm">
      <p className="mb-1 font-semibold">{titre(ligne)}</p>
      <ul className="flex flex-col gap-0.5">
        {payload.map((e) => (
          <li key={String(e.name)} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm"
              style={{ backgroundColor: e.color }}
            />
            <span>{e.name}</span>
            <span className="ml-auto pl-3 font-semibold">{valeur(Number(e.value ?? 0))}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
