"use client";

import { cn } from "@emine/ui";
import { LANGUES } from "@emine/ui/langues";
import { Globe } from "@emine/ui/icones";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { useTransition } from "react";
import { changerLangue } from "@/serveur/actions-langue";

/** Nom de chaque langue dans sa propre langue (charte I3). */
const NOMS: Record<(typeof LANGUES)[number], string> = { fr: "Français", en: "English" };

/**
 * Choix de la langue du site (charte I3), chaque langue écrite dans sa langue. Pied de page : les
 * deux langues, la courante signalée (aria-current) ; en-tête (`autreSeule`) : la seule autre
 * langue, à côté de « Accéder à mon espace », pour tenir sur une ligne à 375 px.
 */
export function ChoixLangue({
  libelle,
  sombre = false,
  autreSeule = false,
}: {
  libelle: string;
  sombre?: boolean;
  autreSeule?: boolean;
}) {
  const courante = useLocale();
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  return (
    <div role="group" aria-label={libelle} className="flex items-center gap-1">
      <Globe
        aria-hidden="true"
        className={cn(
          "size-5 shrink-0",
          autreSeule && "hidden sm:block",
          sombre ? "text-ice" : "text-texte-doux",
        )}
      />
      {LANGUES.filter((l) => !autreSeule || l !== courante).map((langue) => {
        const active = langue === courante;
        return (
          <button
            key={langue}
            type="button"
            lang={langue}
            aria-current={active ? "true" : undefined}
            disabled={enCours}
            onClick={() => {
              if (active) return;
              demarrer(async () => {
                await changerLangue(langue);
                router.refresh();
              });
            }}
            className={cn(
              "flex min-h-11 items-center rounded-lg px-2 text-base",
              sombre
                ? active
                  ? "font-semibold text-white underline underline-offset-4"
                  : "text-ice hover:bg-white/10 hover:text-white"
                : active
                  ? "font-semibold text-navy underline underline-offset-4"
                  : "text-texte-doux hover:bg-ice hover:text-navy",
            )}
          >
            {NOMS[langue]}
          </button>
        );
      })}
    </div>
  );
}
