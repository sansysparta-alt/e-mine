import { listerTypesDocuments, type TypeDocumentDto } from "@emine/api-client";
import {
  Alerte,
  Bouton,
  type ComposantLien,
  EtatVide,
  FiltresPastilles,
  type OptionFiltre,
} from "@emine/ui";
import { SearchX } from "@emine/ui/icones";
import Link from "next/link";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import {
  filtrerCatalogue,
  filtrerParCriteres,
  TableauCatalogue,
} from "@/composants/liste-catalogue";
import { RechercheCatalogue } from "@/composants/recherche-catalogue";
import { libelleSignataire } from "@/composants/signataires";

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

/** Catégories du décret, dans l'ordre de présentation. */
const CATEGORIES = ["TITRES_CPDM", "AUTORISATIONS_DNM", "EXPLOSIFS", "AUTRES"];

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

type Props = { searchParams: Promise<{ q?: string; categorie?: string; signataire?: string }> };

export default async function PageCatalogue({ searchParams }: Props) {
  const t = await getTranslations("catalogue");
  const tr = await getTranslations("referentiels");
  const documents = await charger();
  const parametres = await searchParams;
  const q = parametres.q?.trim() ?? "";
  const categorie = parametres.categorie ?? "";
  const signataire = parametres.signataire ?? "";
  const anglais = (await getLocale()) === "en";
  const parRecherche = documents ? filtrerCatalogue(documents, q) : [];
  const trouves = filtrerParCriteres(parRecherche, { categorie, signataire });
  /** Adresse de la liste avec ces critères ; la recherche est conservée. */
  const adresse = (c: string, s: string) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (c) p.set("categorie", c);
    if (s) p.set("signataire", s);
    const texte = p.toString();
    return texte ? `/catalogue?${texte}` : "/catalogue";
  };
  const nombre = (c: string, s: string) =>
    filtrerParCriteres(parRecherche, { categorie: c, signataire: s }).length;
  const optionsCategories: OptionFiltre[] = [
    {
      valeur: "",
      libelle: t("filtres.tous"),
      href: adresse("", signataire),
      actif: !categorie,
      nombre: nombre("", signataire),
    },
    ...CATEGORIES.filter((c) => documents?.some((d) => d.categorie === c)).map((c) => ({
      valeur: c,
      libelle: t(`categories.${c}`),
      href: adresse(c, signataire),
      actif: categorie === c,
      nombre: nombre(c, signataire),
    })),
  ];
  const signataires = [...new Set((documents ?? []).map((d) => d.signataire))]
    .map((s) => ({ titre: s, libelle: libelleSignataire(s, tr) }))
    .sort((a, b) => a.libelle.localeCompare(b.libelle, anglais ? "en" : "fr"));
  const optionsSignataires: OptionFiltre[] = [
    {
      valeur: "",
      libelle: t("filtres.tous"),
      href: adresse(categorie, ""),
      actif: !signataire,
      nombre: nombre(categorie, ""),
    },
    ...signataires.map((s) => ({
      valeur: s.titre,
      libelle: s.libelle,
      href: adresse(categorie, s.titre),
      actif: signataire === s.titre,
      nombre: nombre(categorie, s.titre),
    })),
  ];
  const filtre = Boolean(q || categorie || signataire);
  return (
    <main id="contenu" className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl">{t("titre")}</h1>
        <p className="max-w-3xl text-texte-doux">
          {documents
            ? t("presentation", { nombre: documents.length })
            : t("presentationSansNombre")}
        </p>
      </div>
      {documents ? (
        <>
          <RechercheCatalogue
            className="max-w-2xl"
            conserver={{ categorie, signataire }}
            valeur={q}
            libelle={t("recherche.libelle")}
            placeholder={t("recherche.exemple")}
            boutonLibelle={t("recherche.bouton")}
            libelleVider={t("recherche.vider")}
            suggestions={documents.map((d) =>
              anglais ? (d.libelleEn ?? d.libelleFr) : d.libelleFr,
            )}
          />
          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-1.5 md:flex-row md:items-start md:gap-3">
              <span
                aria-hidden="true"
                className="text-sm font-semibold text-navy md:w-24 md:shrink-0 md:pt-1.5"
              >
                {t("filtres.categorie")}
              </span>
              <FiltresPastilles
                libelle={t("filtres.categorie")}
                options={optionsCategories}
                griserSiVide
                compact
                Lien={LienNext}
              />
            </div>
            <div className="flex flex-col gap-1.5 md:flex-row md:items-start md:gap-3">
              <span
                aria-hidden="true"
                className="text-sm font-semibold text-navy md:w-24 md:shrink-0 md:pt-1.5"
              >
                {t("filtres.signataire")}
              </span>
              <FiltresPastilles
                libelle={t("filtres.signataire")}
                options={optionsSignataires}
                griserSiVide
                compact
                Lien={LienNext}
              />
            </div>
          </div>
          {filtre && trouves.length > 0 ? (
            <p role="status" className="flex flex-col gap-1 text-texte-doux sm:block">
              {q
                ? t("recherche.resultat", { nombre: trouves.length, recherche: q })
                : t("recherche.resultatFiltre", { nombre: trouves.length })}{" "}
              <Link
                href="/catalogue"
                className="inline-flex min-h-11 items-center font-semibold text-royal underline sm:min-h-0"
              >
                {t("recherche.toutAfficher")}
              </Link>
            </p>
          ) : null}
          {trouves.length > 0 ? (
            <TableauCatalogue documents={trouves} />
          ) : (
            <EtatVide
              icone={SearchX}
              titre={
                q ? t("recherche.aucun.titre", { recherche: q }) : t("recherche.aucun.titreFiltre")
              }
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
