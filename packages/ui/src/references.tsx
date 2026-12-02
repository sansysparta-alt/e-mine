import { Fragment, type ReactNode } from "react";

/**
 * Références métier (socle, lot 6-bis R3) : DEM-2026-000016, PAY-2026-000027, REC-…, RMB-…,
 * OR-…, numéros de documents (AUT-CARR-2026-000003, AEXP-A-2026-0001). Un navigateur coupe une ligne après un trait
 * d'union : une référence dans une phrase serait coupée en deux. On l'entoure d'un élément
 * insécable, sans changer son texte (copier-coller intact).
 */
export const MOTIF_REFERENCE = /\b[A-Z]{2,5}(?:-[A-Z0-9]{1,8})*-\d{4}-\d{3,}\b/g;

/** Texte dont chaque référence est insécable ; tout autre contenu est rendu tel quel. */
export function avecReferences(contenu: ReactNode): ReactNode {
  if (typeof contenu !== "string") return contenu;
  const morceaux: ReactNode[] = [];
  let depuis = 0;
  for (const m of contenu.matchAll(MOTIF_REFERENCE)) {
    const debut = m.index ?? 0;
    if (debut > depuis) morceaux.push(contenu.slice(depuis, debut));
    morceaux.push(
      <span key={debut} className="whitespace-nowrap">
        {m[0]}
      </span>,
    );
    depuis = debut + m[0].length;
  }
  if (morceaux.length === 0) return contenu;
  if (depuis < contenu.length) morceaux.push(contenu.slice(depuis));
  return morceaux.map((m, i) =>
    typeof m === "string" ? <Fragment key={`t${i}`}>{m}</Fragment> : m,
  );
}

/** Composant équivalent, pour un texte composé dans un écran (notification, ligne de journal). */
export function TexteReferences({ texte }: { texte: string }) {
  return <>{avecReferences(texte)}</>;
}
