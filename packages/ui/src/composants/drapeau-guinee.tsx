import { cn } from "../cn";

/**
 * Petit drapeau de la Guinée (rouge, jaune, vert en bandes verticales), purement décoratif : le nom
 * de l'État ou du Ministère se lit à côté. Réservé à l'application (barre latérale) ; le site et la
 * connexion gardent la bande tricolore (charte I1).
 */
export function DrapeauGuinee({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex h-3 w-[18px] shrink-0 overflow-hidden rounded-xs ring-1 ring-white/25",
        className,
      )}
    >
      <span className="flex-1 bg-guinee-rouge" />
      <span className="flex-1 bg-guinee-jaune" />
      <span className="flex-1 bg-guinee-vert" />
    </span>
  );
}
