import { Bouton } from "@emine/ui";
import { LogIn } from "@emine/ui/icones";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { EnTeteOfficiel } from "./en-tete-officiel";
import { LienPied, NavigationPublique } from "./navigation-publique";

/** Adresse de l'application de gestion (espace connecté), lue côté serveur. */
export function adresseEspace(): string {
  return (process.env.APP_URL ?? "http://localhost:3001").replace(/\/$/, "");
}

/**
 * Gabarit commun du site public (lot 6 bis) : en-tête officiel texte seul, barre de navigation
 * (Accueil · Catalogue · Vérifier) avec l'accès à l'espace connecté, contenu, pied de page avec
 * les mentions légales. Toutes les pages du site l'utilisent, par le gabarit racine.
 */
export async function GabaritPublic({ children }: { children: ReactNode }) {
  const t = await getTranslations("gabarit");
  return (
    <div className="flex min-h-dvh flex-col">
      <EnTeteOfficiel />
      <div className="bg-navy">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
          <Link
            href="/"
            className="order-1 flex min-h-11 items-center gap-3 rounded-lg text-white"
            aria-label={t("accueilMarque")}
          >
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-or font-titre text-lg font-bold text-navy"
            >
              e
            </span>
            <span className="font-titre text-lg font-bold">e-mine</span>
          </Link>
          <Bouton asChild variante="secondaire" className="order-2 sm:order-3">
            <a href={adresseEspace()}>
              <LogIn aria-hidden="true" className="size-5" />
              {t("espace")}
            </a>
          </Bouton>
          <div className="order-3 w-full sm:order-2 sm:w-auto sm:flex-1">
            <NavigationPublique
              libelle={t("navigation")}
              liens={[
                { href: "/", libelle: t("menu.accueil") },
                { href: "/catalogue", libelle: t("menu.catalogue") },
                { href: "/verifier", libelle: t("menu.verifier") },
              ]}
            />
          </div>
        </div>
      </div>
      <div className="flex-1">{children}</div>
      <footer className="border-t border-bordure bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-6 text-sm text-texte-doux sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>{t("pied.ministere")}</p>
          <nav aria-label={t("pied.libelle")}>
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              <li>
                <LienPied href="/mentions-legales">{t("pied.mentions")}</LienPied>
              </li>
            </ul>
          </nav>
        </div>
        <p className="mx-auto max-w-5xl px-4 pb-6 text-sm text-texte-doux sm:px-6">
          {t("pied.demonstration")}
        </p>
      </footer>
    </div>
  );
}
