import { cn } from "../cn";

/** Rouge, jaune, vert : les trois aplats communs à la bande et à la marque. */
function Couleurs() {
  return (
    <>
      <span className="flex-1 bg-guinee-rouge" />
      <span className="flex-1 bg-guinee-jaune" />
      <span className="flex-1 bg-guinee-vert" />
    </>
  );
}

/**
 * Bande aux couleurs nationales (rouge, jaune, vert), sous l'en-tête officiel et au pied de page du
 * site (charte I1, I2) ; la même que sur la page de connexion (`.emine-tricolore`). Décorative.
 * Jamais dans l'application de gestion, qui porte la `MarqueNationale`.
 */
export function BandeNationale({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-couleurs-nationales="bande"
      className={cn("flex h-1.5 w-full", className)}
    >
      <Couleurs />
    </div>
  );
}

/**
 * Petite marque aux couleurs nationales (40 × 3 px), sous le libellé « Mines et géologie » du menu
 * de l'application de gestion (charte I1, décision du porteur du 02/12/2026). Décorative.
 */
export function MarqueNationale({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-couleurs-nationales="marque"
      className={cn("flex h-[3px] w-10 shrink-0 overflow-hidden rounded-full", className)}
    >
      <Couleurs />
    </span>
  );
}
