"use client";

import { classesLienNavigation, cn, relacherFocusApresClic } from "@emine/ui";
import { Menu, X } from "@emine/ui/icones";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";

export type LienPublic = { href: string; libelle: string };

/** Vrai si l'adresse courante relève de la rubrique (la vérification d'un code reste « Vérifier »). */
export function estActif(chemin: string, href: string): boolean {
  return href === "/" ? chemin === "/" : chemin === href || chemin.startsWith(`${href}/`);
}

/**
 * Menu du site public : page active au style commun de l'application (charte N1), aria-current.
 * Ordinateur : liens sur la barre. Mobile (recette du lot 6-ter) : bouton à trois traits qui ouvre
 * le menu sous la barre ; Échap ou un lien le referme, le focus revient au bouton.
 */
export function NavigationPublique({
  liens,
  libelle,
  ouvrir,
  fermer,
}: {
  liens: LienPublic[];
  libelle: string;
  /** Nom du bouton mobile, menu fermé (« Ouvrir le menu »). */
  ouvrir: string;
  /** Nom du bouton mobile, menu ouvert (« Fermer le menu »). */
  fermer: string;
}) {
  const chemin = usePathname() ?? "/";
  const [ouvert, setOuvert] = useState(false);
  const [cheminConnu, setCheminConnu] = useState(chemin);
  const bouton = useRef<HTMLButtonElement>(null);
  // Une page ouverte depuis le menu le referme.
  if (chemin !== cheminConnu) {
    setCheminConnu(chemin);
    setOuvert(false);
  }
  useEffect(() => {
    if (!ouvert) return;
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOuvert(false);
      bouton.current?.focus();
    };
    document.addEventListener("keydown", surTouche);
    return () => document.removeEventListener("keydown", surTouche);
  }, [ouvert]);
  const lien = (l: LienPublic, mobile: boolean) => {
    const actif = estActif(chemin, l.href);
    return (
      <li key={l.href}>
        <Link
          href={l.href}
          aria-current={actif ? "page" : undefined}
          onClick={relacherFocusApresClic}
          className={cn(classesLienNavigation(actif), mobile && "w-full")}
        >
          {l.libelle}
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label={libelle}>
      <ul className="hidden flex-wrap gap-1 sm:flex">{liens.map((l) => lien(l, false))}</ul>
      <button
        ref={bouton}
        type="button"
        aria-expanded={ouvert}
        aria-controls="menu-site-mobile"
        onClick={() => setOuvert((o) => !o)}
        className="flex size-11 items-center justify-center rounded-lg text-white hover:bg-white/10 sm:hidden"
      >
        {ouvert ? (
          <X aria-hidden="true" className="size-6" />
        ) : (
          <Menu aria-hidden="true" className="size-6" />
        )}
        <span className="sr-only">{ouvert ? fermer : ouvrir}</span>
      </button>
      <ul
        id="menu-site-mobile"
        hidden={!ouvert}
        className="absolute inset-x-0 top-full flex flex-col gap-1 border-t border-white/10 bg-navy px-4 py-3 shadow-lg sm:hidden"
      >
        {liens.map((l) => lien(l, true))}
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
