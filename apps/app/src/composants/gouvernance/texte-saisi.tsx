import { useLocale } from "next-intl";

/** « (FR) » précédé d'une espace insécable : ne se retrouve jamais seul en début de ligne. */
const MARQUE_FR = `${String.fromCharCode(0xa0)}(FR)`;

/**
 * Texte saisi par un agent, sans champ anglais (motif, service instructeur…) : balisé en français
 * et suivi de « (FR) » dans l'interface anglaise. Seul chemin d'affichage de ces textes (L-38).
 */
export function TexteSaisi({ texte }: { texte: string }) {
  const langue = useLocale();
  return (
    <>
      <span lang="fr">{texte}</span>
      {langue === "en" ? <span className="text-texte-doux">{MARQUE_FR}</span> : null}
    </>
  );
}

/** Même marquage pour un texte déjà inséré dans une phrase composée (« …Reason: <texte> »). */
export function texteSaisiEnLigne(texte: string, langue: string): string {
  return langue === "en" ? `${texte}${MARQUE_FR}` : texte;
}
