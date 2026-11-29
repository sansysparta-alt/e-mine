import { listerTypesDocuments } from "@emine/api-client";
import { Bouton, Carte } from "@emine/ui";
import { CreditCard, FileSearch, FileSignature, Send, ShieldCheck } from "@emine/ui/icones";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { adresseEspace } from "@/composants/gabarit-public";

// Le nombre de documents vient du catalogue de l'API, à chaque requête (jamais écrit en dur).
export const dynamic = "force-dynamic";

/** Nombre de documents du catalogue en vigueur, ou null si l'API ne répond pas. */
async function nombreDocuments(): Promise<number | null> {
  try {
    return (await listerTypesDocuments()).data.length;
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

export default async function Accueil() {
  const t = await getTranslations("accueil");
  const nombre = await nombreDocuments();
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
        <div className="flex flex-col gap-3 sm:flex-row">
          <Bouton asChild taille="grande">
            <Link href="/catalogue">{t("lienCatalogue")}</Link>
          </Bouton>
          <Bouton asChild taille="grande" variante="secondaire">
            <Link href="/verifier">
              <ShieldCheck aria-hidden="true" className="size-5" />
              {t("lienVerifier")}
            </Link>
          </Bouton>
        </div>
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
                    href={adresseEspace()}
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
