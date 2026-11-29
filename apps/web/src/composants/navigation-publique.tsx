"use client";

import { cn } from "@emine/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export type LienPublic = { href: string; libelle: string };

/** Vrai si l'adresse courante relève de la rubrique (la vérification d'un code reste « Vérifier »). */
export function estActif(chemin: string, href: string): boolean {
  return href === "/" ? chemin === "/" : chemin === href || chemin.startsWith(`${href}/`);
}

/** Menu du site public : la rubrique courante est signalée (aria-current) et soulignée d'or. */
export function NavigationPublique({ liens, libelle }: { liens: LienPublic[]; libelle: string }) {
  const chemin = usePathname() ?? "/";
  return (
    <nav aria-label={libelle}>
      <ul className="flex flex-wrap gap-x-1 gap-y-1">
        {liens.map((l) => {
          const actif = estActif(chemin, l.href);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={actif ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center rounded-lg px-3 text-base text-ice hover:bg-white/10 hover:text-white",
                  actif &&
                    "bg-white/15 font-semibold text-white shadow-[inset_0_-3px_0_var(--color-or)]",
                )}
              >
                {l.libelle}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Lien du pied de page, signalé quand on est déjà sur sa page (aria-current). */
export function LienPied({ href, children }: { href: string; children: ReactNode }) {
  const actif = estActif(usePathname() ?? "/", href);
  return (
    <Link
      href={href}
      aria-current={actif ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center underline sm:min-h-8",
        actif && "font-semibold text-navy",
      )}
    >
      {children}
    </Link>
  );
}
