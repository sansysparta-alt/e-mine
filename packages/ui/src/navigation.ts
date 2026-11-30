import { cn } from "./cn";

/**
 * Lien d'un menu sur fond bleu nuit (menu de l'application, menu du site public) : un seul style
 * de page active partout (charte N1, lot 6-ter). Page active : fond légèrement plus clair aux coins
 * arrondis sur toute la ligne, texte en gras, icône dans la couleur d'accent (or) ; jamais de barre
 * latérale. Le lien porte lui-même `aria-current="page"`.
 */
export function classesLienNavigation(actif: boolean, compact = false): string {
  return cn(
    "flex min-h-11 items-center gap-3 rounded-lg px-3 text-base text-ice hover:bg-white/10 hover:text-white",
    actif && "bg-white/15 font-semibold text-white [&_svg]:text-or",
    compact && "justify-center px-0",
  );
}

/**
 * Lien d'un menu activé à la souris ou au doigt (`detail > 0`) : le focus quitte le lien, pour que
 * le contour de focus n'y reste pas quand on fait ensuite défiler la page au clavier (recette du
 * lot 6-ter, charte N3 : focus visible au clavier seulement). Activé au clavier (Entrée,
 * `detail === 0`), le lien garde le focus.
 */
export function relacherFocusApresClic(e: { detail: number; currentTarget: HTMLElement }): void {
  if (e.detail > 0) e.currentTarget.blur();
}
