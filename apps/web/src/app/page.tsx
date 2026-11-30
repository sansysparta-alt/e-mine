import { listerTypesDocuments, type TypeDocumentDto } from "@emine/api-client";
import { Carte, ChampRecherche } from "@emine/ui";
import {
  ArrowRight,
  CircleHelp,
  CreditCard,
  FileSearch,
  FileSignature,
  type LucideIcon,
  Send,
  ShieldCheck,
  UserRound,
} from "@emine/ui/icones";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { adresseConnexion, adresseInscription } from "@/composants/gabarit-public";

// Le nombre de documents vient du catalogue de l'API, à chaque requête (jamais écrit en dur).
export const dynamic = "force-dynamic";

/** Documents du catalogue en vigueur, ou null si l'API ne répond pas. */
async function documents(): Promise<TypeDocumentDto[] | null> {
  try {
    return (await listerTypesDocuments()).data;
  } catch (e) {
    console.error("Accueil : catalogue injoignable", e);
    return null;
  }
}

const ETAPES = [
  { cle: "choisir", icone: FileSearch },
  { cle: "deposer", icone: Send },
  { cle: "payer", icone: CreditCard },
  { cle: "recevoir", icone: FileSignature },
] as const;

type AccesRapide = { cle: string; href: string; icone: LucideIcon; externe?: boolean };

export default async function Accueil() {
  const t = await getTranslations("accueil");
  const anglais = (await getLocale()) === "en";
  const catalogue = await documents();
  const nombre = catalogue?.length ?? null;
  const acces: AccesRapide[] = [
    { cle: "demander", href: "/catalogue", icone: FileSearch },
    { cle: "verifier", href: "/verifier", icone: ShieldCheck },
    { cle: "suivre", href: adresseConnexion(), icone: UserRound, externe: true },
    { cle: "aide", href: "/aide", icone: CircleHelp },
  ];
  return (
    <main
      id="contenu"
      className="mx-auto flex max-w-5xl flex-col gap-10 px-4 py-10 sm:px-6 sm:py-14"
    >
      <section className="flex flex-col gap-6">
        <h1 className="text-3xl sm:text-5xl">{t("titre")}</h1>
        <p className="max-w-3xl text-lg text-texte-doux sm:text-xl">
          {nombre === null ? t("presentationSansNombre") : t("presentation", { nombre })}
        </p>
        {/* Grande recherche (lot 7) : elle ouvre le catalogue filtré ; les noms des documents
            sont proposés pendant la saisie. */}
        <ChampRecherche
          grand
          action="/catalogue"
          libelle={t("recherche.libelle")}
          placeholder={t("recherche.exemple")}
          boutonLibelle={t("recherche.bouton")}
          libelleVider={t("recherche.vider")}
          suggestions={(catalogue ?? []).map((d) =>
            anglais ? (d.libelleEn ?? d.libelleFr) : d.libelleFr,
          )}
        />
      </section>

      <section aria-labelledby="acces" className="flex flex-col gap-4">
        <h2 id="acces" className="text-2xl">
          {t("acces.titre")}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {acces.map(({ cle, href, icone: Icone, externe }) => {
            const contenu = (
              <>
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ice text-royal"
                >
                  <Icone className="size-5" />
                </span>
                {/* Marque de lien : ces cartes s'ouvrent, celles des étapes non. */}
                <ArrowRight
                  aria-hidden="true"
                  className="absolute top-5 right-5 size-5 text-royal"
                />
                <span className="flex flex-1 flex-col gap-1">
                  <span className="pr-7 font-titre text-lg text-navy underline-offset-4 group-hover:underline group-focus-visible:underline">
                    {t(`acces.${cle}.titre`)}
                  </span>
                  <span className="text-texte-doux">{t(`acces.${cle}.texte`)}</span>
                </span>
              </>
            );
            const classes =
              "group relative flex h-full min-h-11 items-start gap-3 rounded-xl sm:flex-col border-2 border-bordure bg-white p-5 hover:border-royal hover:bg-ice";
            return (
              <li key={cle}>
                {externe ? (
                  <a href={href} className={classes}>
                    {contenu}
                  </a>
                ) : (
                  <Link href={href} className={classes}>
                    {contenu}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="comment" className="flex flex-col gap-4">
        <h2 id="comment" className="text-2xl">
          {t("etapes.titre")}
        </h2>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ETAPES.map(({ cle, icone: Icone }, i) => (
            <li key={cle}>
              <Carte className="flex h-full flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ice text-royal"
                  >
                    <Icone className="size-5" />
                  </span>
                  <span className="text-sm font-semibold text-texte-doux">
                    {t("etapes.numero", { numero: i + 1 })}
                  </span>
                </div>
                <h3 className="text-lg">{t(`etapes.${cle}.titre`)}</h3>
                <p className="text-texte-doux">{t(`etapes.${cle}.texte`)}</p>
                {cle === "deposer" ? (
                  <a
                    href={adresseInscription()}
                    className="mt-auto inline-flex min-h-11 items-center font-semibold text-royal underline"
                  >
                    {t("etapes.deposer.lien")}
                  </a>
                ) : null}
              </Carte>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
