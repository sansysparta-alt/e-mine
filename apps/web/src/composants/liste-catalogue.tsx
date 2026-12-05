import type { TypeDocumentDto } from "@emine/api-client";
import { classesReference, correspond, TableauDonnees, type ComposantLien } from "@emine/ui";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { libelleSignataire } from "./signataires";

export type CriteresCatalogue = { categorie?: string; signataire?: string };

/**
 * Documents qui correspondent à la recherche (lot 7, grande recherche de l'accueil) : chaque mot
 * dans le code, le sigle ou le nom français ou anglais du document, accents et majuscules
 * ignorés. Recherche vide : tout le catalogue.
 */
export function filtrerCatalogue(documents: TypeDocumentDto[], recherche: string | undefined) {
  const q = recherche?.trim() ?? "";
  if (!q) return documents;
  return documents.filter((d) =>
    correspond([d.code, d.sigle, d.libelleFr, d.libelleEn].join(" "), q),
  );
}

/** Documents d'une catégorie du décret et/ou d'un signataire (critère absent : tous). */
export function filtrerParCriteres(documents: TypeDocumentDto[], criteres: CriteresCatalogue) {
  return documents.filter(
    (d) =>
      (!criteres.categorie || d.categorie === criteres.categorie) &&
      (!criteres.signataire || d.signataire === criteres.signataire),
  );
}

/**
 * Regroupe les documents par catégorie du décret D/2014/012 (titres miniers de la CPDM,
 * autorisations de la DNM, explosifs civils, autres services), dans l'ordre reçu de l'API.
 */
export function parCategorie(documents: TypeDocumentDto[]) {
  const categories = new Map<string, TypeDocumentDto[]>();
  for (const d of documents) {
    categories.set(d.categorie, [...(categories.get(d.categorie) ?? []), d]);
  }
  return [...categories.entries()].map(([code, docs]) => ({ code, documents: docs }));
}

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

/**
 * Catalogue public (lot 7) : liste compacte, la ligne entière ouvre la fiche du document (vrai
 * lien, colonne Actions « Voir le détail »). Le détail (pièces, frais, avis) est sur la fiche.
 */
export function TableauCatalogue({ documents }: { documents: TypeDocumentDto[] }) {
  const anglais = useLocale() === "en";
  const t = useTranslations("catalogue.liste");
  const tr = useTranslations("referentiels");
  return (
    <TableauDonnees
      legende={t("legende")}
      lignes={documents}
      cleLigne={(d) => d.code}
      Lien={LienNext}
      lienLigne={(d) => `/catalogue/${d.code}`}
      voirDetail={{ entete: t("actions"), libelle: t("voirDetail") }}
      colonnes={[
        {
          cle: "document",
          entete: t("colonnes.document"),
          rendu: (d) => (
            <span className="flex flex-col">
              <span className="font-semibold text-navy">
                {anglais ? (d.libelleEn ?? d.libelleFr) : d.libelleFr}
              </span>
              <span className={`text-sm text-texte-doux ${classesReference}`}>{d.sigle}</span>
            </span>
          ),
        },
        {
          cle: "signataire",
          entete: t("colonnes.signataire"),
          rendu: (d) => libelleSignataire(d.signataire, tr),
        },
        {
          cle: "delai",
          entete: t("colonnes.delai"),
          rendu: (d) => (
            <span className="whitespace-nowrap">{t("jours", { nombre: d.delaiJours })}</span>
          ),
        },
      ]}
    />
  );
}
