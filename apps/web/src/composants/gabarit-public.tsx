import { BandeNationale, Bouton } from "@emine/ui";
import { LogIn, Mail } from "@emine/ui/icones";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ChoixLangue } from "./choix-langue";
import { EnTeteOfficiel } from "./en-tete-officiel";
import { LienPied, NavigationPublique } from "./navigation-publique";

/** Adresse de l'application de gestion (espace connecté), lue côté serveur. */
export function adresseEspace(): string {
  return (process.env.APP_URL ?? "http://localhost:3001").replace(/\/$/, "");
}

/**
 * Entrée de l'espace connecté : la connexion directement (une redirection de moins que la racine de
 * l'application) ; une session Keycloak déjà ouverte ramène aussitôt au tableau de bord.
 */
export function adresseConnexion(): string {
  return `${adresseEspace()}/api/auth/login`;
}

/** Création d'un compte investisseur : la page d'inscription Keycloak, ouverte directement. */
export function adresseInscription(): string {
  return `${adresseEspace()}/api/auth/login?action=inscription`;
}

/** Adresse de l'assistance : la même que sur la page de connexion (thème Keycloak). */
export const ADRESSE_ASSISTANCE = "assistance@e-mine.test";

/**
 * Gabarit commun du site public (charte I1 à I3, lot 6-ter) : en-tête officiel sur une ligne et
 * bande aux couleurs nationales ; barre e-mine (menu, choix de langue à côté de « Accéder à mon
 * espace ») ; contenu ; pied de page commun (liens utiles, assistance, mentions, langue, bande).
 */
export async function GabaritPublic({ children }: { children: ReactNode }) {
  const t = await getTranslations("gabarit");
  return (
    <div className="flex min-h-dvh flex-col">
      <EnTeteOfficiel />
      {/* Barre e-mine fixe en haut au défilement ; l'en-tête officiel et la bande défilent (recette
          du lot 6-ter). Mobile : marque, langue, espace, puis le bouton du menu. */}
      <div className="sticky top-0 z-40 bg-navy shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-x-2 px-4 py-1 sm:gap-x-3 sm:px-6">
          <Link
            href="/"
            className="flex min-h-11 shrink-0 items-center gap-3 rounded-lg text-white"
          >
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-or font-titre text-lg font-bold text-navy"
            >
              e
            </span>
            {/* Sous 400 px, le mot est retiré (charte N4) : la barre garde sa marge quel que soit
                le rendu des polices (Linux en CI) ; il reste lu par les lecteurs d'écran. */}
            <span className="font-titre text-lg font-bold max-[399px]:sr-only">e-mine</span>
            <span className="sr-only">{t("accueilMarqueSuite")}</span>
          </Link>
          <div className="order-3 sm:order-2 sm:flex-1">
            <NavigationPublique
              libelle={t("navigation")}
              ouvrir={t("menuOuvrir")}
              fermer={t("menuFermer")}
              liens={[
                { href: "/", libelle: t("menu.accueil") },
                { href: "/catalogue", libelle: t("menu.catalogue") },
                { href: "/actes-publies", libelle: t("menu.actes") },
                { href: "/verifier", libelle: t("menu.verifier") },
              ]}
            />
          </div>
          <div className="order-2 ml-auto flex items-center gap-1 sm:order-3 sm:ml-0">
            <ChoixLangue libelle={t("langue")} sombre autreSeule />
            {/* 375 px : marque, langue, espace et menu sur une ligne (icône et marges réduites). */}
            <Bouton asChild variante="secondaire" className="px-3 whitespace-nowrap sm:px-6">
              <a href={adresseConnexion()}>
                <LogIn aria-hidden="true" className="hidden size-5 sm:block" />
                <span className="sm:hidden">{t("espaceCourt")}</span>
                <span className="hidden sm:inline">{t("espace")}</span>
              </a>
            </Bouton>
          </div>
        </div>
      </div>
      <div className="flex-1">{children}</div>
      <footer className="mt-10 border-t border-bordure bg-white">
        <BandeNationale className="h-px" />
        {/* Pied en colonnes (lot 7) : Services, Le portail, Professionnels, Contact ; une colonne
            par ligne à 375 px, deux à la tablette, quatre à l'ordinateur. */}
        <div className="mx-auto grid max-w-5xl grid-cols-2 gap-x-4 gap-y-6 px-4 py-8 sm:gap-8 sm:px-6 lg:grid-cols-4">
          <ColonnePied id="pied-services" titre={t("pied.services")}>
            <li>
              <LienPied href="/catalogue">{t("pied.catalogue")}</LienPied>
            </li>
            <li>
              <LienPied href="/actes-publies">{t("menu.actes")}</LienPied>
            </li>
            <li>
              <LienPied href="/verifier">{t("menu.verifier")}</LienPied>
            </li>
            <li>
              <LienPied href="/aide">{t("pied.aide")}</LienPied>
            </li>
          </ColonnePied>
          <ColonnePied id="pied-portail" titre={t("pied.portail")}>
            <li>
              <LienPied href="/accessibilite">{t("pied.accessibilite")}</LienPied>
            </li>
            <li>
              <LienPied href="/mentions-legales">{t("pied.mentions")}</LienPied>
            </li>
            <li>
              <LienPied href="/conditions-utilisation">{t("pied.conditions")}</LienPied>
            </li>
            <li>
              <LienPied href="/confidentialite">{t("pied.confidentialite")}</LienPied>
            </li>
          </ColonnePied>
          <ColonnePied id="pied-professionnels" titre={t("pied.professionnels")}>
            <li>
              <LienExterne href={adresseInscription()}>{t("pied.creerCompte")}</LienExterne>
            </li>
            <li>
              <LienExterne href={adresseConnexion()}>{t("espace")}</LienExterne>
            </li>
          </ColonnePied>
          <section aria-labelledby="pied-contact" className="flex min-w-0 flex-col gap-1">
            <h2 id="pied-contact" className="font-texte text-base font-semibold text-navy">
              {t("pied.contact")}
            </h2>
            <p className="text-sm text-texte-doux">{t("pied.assistance.texte")}</p>
            <a
              href={`mailto:${ADRESSE_ASSISTANCE}`}
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold break-all text-royal underline"
            >
              <Mail aria-hidden="true" className="size-4 shrink-0" />
              {ADRESSE_ASSISTANCE}
            </a>
          </section>
        </div>
        <div className="border-t border-bordure">
          <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-4 text-sm text-texte-doux sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p>{t("pied.demonstration")}</p>
            <ChoixLangue libelle={t("langue")} />
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Colonne du pied de page : titre et liste de liens, nommée par son titre. */
function ColonnePied({ id, titre, children }: { id: string; titre: string; children: ReactNode }) {
  return (
    <nav aria-labelledby={id} className="flex flex-col gap-1">
      <h2 id={id} className="font-texte text-base font-semibold text-navy">
        {titre}
      </h2>
      <ul className="flex flex-col text-sm">{children}</ul>
    </nav>
  );
}

/** Lien du pied vers l'espace connecté (autre application) : même forme que les liens du site. */
function LienExterne({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="inline-flex min-h-11 items-center underline sm:min-h-8">
      {children}
    </a>
  );
}
