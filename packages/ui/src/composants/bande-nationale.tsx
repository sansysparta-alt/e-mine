import { cn } from "../cn";

/**
 * Bande aux couleurs nationales (rouge, jaune, vert), sous l'en-tête officiel et au pied de page
 * (charte I1, I2) ; la même que sur la page de connexion (`.emine-tricolore`). Décorative.
 */
export function BandeNationale({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex h-1.5 w-full", className)}>
      <span className="flex-1 bg-guinee-rouge" />
      <span className="flex-1 bg-guinee-jaune" />
      <span className="flex-1 bg-guinee-vert" />
    </div>
  );
}
