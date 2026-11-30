import { listerTypesDocuments, type TypeDocumentDto } from "@emine/api-client";
import { Alerte, Bouton, ChampRecherche, EtatVide } from "@emine/ui";
import { SearchX } from "@emine/ui/icones";
import Link from "next/link";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { filtrerCatalogue, ListeCatalogue } from "@/composants/liste-catalogue";

// Rendu serveur à chaque requête : le catalogue vient de l'API (jamais d'appel au moment du build).
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("catalogue");
  return { title: t("titre") };
}

async function charger(): Promise<TypeDocumentDto[] | null> {
  try {
    return (await listerTypesDocuments()).data;
  } catch (e) {
    console.error("Catalogue : API injoignable", e);
    return null;
  }
}

type Props = { searchParams: Promise<{ q?: string }> };

export default async function PageCatalogue({ searchParams }: Props) {
  const t = await getTranslations("catalogue");
  const documents = await charger();
  const q = (await searchParams).q?.trim() ?? "";
  const anglais = (await getLocale()) === "en";
  const trouves = documents ? filtrerCatalogue(documents, q) : null;
  return (
    <main id="contenu" className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl sm:text-4xl">{t("titre")}</h1>
      <p className="max-w-3xl text-lg text-texte-doux">
        {documents ? t("presentation", { nombre: documents.length }) : t("presentationSansNombre")}
      </p>
      {documents && trouves ? (
        <>
          <div className="flex flex-col gap-2">
            <ChampRecherche
              grand
              valeur={q}
              libelle={t("recherche.libelle")}
              placeholder={t("recherche.exemple")}
              boutonLibelle={t("recherche.bouton")}
              libelleVider={t("recherche.vider")}
              suggestions={documents.map((d) =>
                anglais ? (d.libelleEn ?? d.libelleFr) : d.libelleFr,
              )}
            />
            {q && trouves.length > 0 ? (
              <p role="status" className="flex flex-col gap-1 text-texte-doux sm:block">
                {t("recherche.resultat", { nombre: trouves.length, recherche: q })}{" "}
                <Link
                  href="/catalogue"
                  className="inline-flex min-h-11 items-center font-semibold text-royal underline sm:min-h-0"
                >
                  {t("recherche.toutAfficher")}
                </Link>
              </p>
            ) : null}
          </div>
          {trouves.length > 0 ? (
            <ListeCatalogue documents={trouves} />
          ) : (
            <EtatVide
              icone={SearchX}
              titre={t("recherche.aucun.titre", { recherche: q })}
              description={t("recherche.aucun.conseil")}
              action={
                <Bouton asChild variante="secondaire">
                  <Link href="/catalogue">{t("recherche.toutAfficher")}</Link>
                </Bouton>
              }
            />
          )}
        </>
      ) : (
        <Alerte nature="erreur" titre={t("indisponible.titre")}>
          {t("indisponible.conseil")}
        </Alerte>
      )}
    </main>
  );
}
