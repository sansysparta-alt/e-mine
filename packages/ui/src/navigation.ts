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
