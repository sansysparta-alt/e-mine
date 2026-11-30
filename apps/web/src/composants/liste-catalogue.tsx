import type { TypeDocumentDto } from "@emine/api-client";
import { Carte, correspond, formaterGnf } from "@emine/ui";
import { useLocale, useTranslations } from "next-intl";
import { libelleSignataire } from "./signataires";

export type ListeCatalogueProps = {
  documents: TypeDocumentDto[];
};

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

/**
 * Catalogue public des documents (US-02.1) : par catégorie, chaque document avec son délai, ses
 * pièces requises, son signataire et ses tarifs.
 */
export function ListeCatalogue({ documents }: ListeCatalogueProps) {
  // Pièces en anglais quand la fiche en a une traduction complète (US-02.9).
  const anglais = useLocale() === "en";
  const t = useTranslations("catalogue");
  const tr = useTranslations("referentiels");
  const tCategories = useTranslations("catalogue.categories");
  return (
    <div className="flex flex-col gap-10">
      {parCategorie(documents).map((famille) => (
        <section key={famille.code} aria-labelledby={`famille-${famille.code}`}>
          <h2 id={`famille-${famille.code}`} className="mb-4 text-2xl">
            {tCategories.has(famille.code) ? tCategories(famille.code) : famille.code}
          </h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {famille.documents.map((d) => (
              <li key={d.code}>
                <Carte className="h-full">
                  <h3 className="text-lg">
                    {d.libelleFr} <span className="text-texte-doux">({d.sigle})</span>
                  </h3>
                  <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
                    <dt className="font-semibold">{t("delai")}</dt>
                    <dd>{t("jours", { nombre: d.delaiJours })}</dd>
                    <dt className="font-semibold">{t("signataire")}</dt>
                    <dd>{libelleSignataire(d.signataire, tr)}</dd>
                    {d.tarifs.fraisDossierGnf != null ? (
                      <>
                        <dt className="font-semibold">{t("fraisDossier")}</dt>
                        <dd>{formaterGnf(d.tarifs.fraisDossierGnf)}</dd>
                      </>
                    ) : null}
                    {d.tarifs.droitsGnf != null ? (
                      <>
                        <dt className="font-semibold">{t("droits")}</dt>
                        <dd>{formaterGnf(d.tarifs.droitsGnf)}</dd>
                      </>
                    ) : null}
                    {d.tarifs.attestationGnf != null ? (
                      <>
                        <dt className="font-semibold">{t("paiementUnique")}</dt>
                        <dd>{formaterGnf(d.tarifs.attestationGnf)}</dd>
                      </>
                    ) : null}
                  </dl>
                  <p className="mt-3 font-semibold">{t("pieces")}</p>
                  <ul className="mt-1 list-disc pl-6">
                    {d.piecesRequises.map((p, i) => (
                      <li key={p}>
                        {anglais && d.piecesRequisesEn.length === d.piecesRequises.length
                          ? d.piecesRequisesEn[i]
                          : p}
                      </li>
                    ))}
                  </ul>
                  {d.valeursProvisoires ? (
                    <p className="mt-3 text-sm text-texte-doux">{t("provisoire")}</p>
                  ) : null}
                </Carte>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
