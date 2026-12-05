import type { TypeDocumentDto } from "@emine/api-client";
import { Alerte, Bouton, Carte, formaterGnf } from "@emine/ui";
import { useLocale, useTranslations } from "next-intl";
import { libelleSignataire } from "./signataires";

/**
 * Fiche d'un document du catalogue (lot 7) : ce que l'usager doit savoir avant de demander (délai,
 * signataire, pièces, frais, avis consultés) puis le bouton « Demander ce document ». `adresseDemande`
 * mène à la connexion, qui ramène à la nouvelle demande de ce document.
 */
export function FicheDocument({
  document,
  adresseDemande,
}: {
  document: TypeDocumentDto;
  adresseDemande: string;
}) {
  const anglais = useLocale() === "en";
  const t = useTranslations("catalogue");
  const tFiche = useTranslations("catalogue.fiche");
  const tr = useTranslations("referentiels");
  const tCategories = useTranslations("catalogue.categories");
  const pieces =
    anglais && document.piecesRequisesEn.length === document.piecesRequises.length
      ? document.piecesRequisesEn
      : document.piecesRequises;
  const instruitPar = anglais
    ? (document.instruitParEn ?? document.instruitPar)
    : document.instruitPar;
  const tarifs = [
    ["fraisDossier", document.tarifs.fraisDossierGnf],
    ["droits", document.tarifs.droitsGnf],
    ["paiementUnique", document.tarifs.attestationGnf],
  ] as const;
  const avis = [
    ...document.avisRequis.map((a) => a.libelle),
    ...document.avisInstances.map((i) => (anglais ? i.libelleEn || i.libelleFr : i.libelleFr)),
  ];
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-lg text-texte-doux">{tFiche("introduction")}</p>
        <Bouton asChild>
          <a href={adresseDemande}>{tFiche("demander")}</a>
        </Bouton>
      </div>
      {document.valeursProvisoires ? <Alerte nature="info" titre={t("provisoire")} /> : null}
      <Carte>
        <h2 className="text-xl">{tFiche("traitement")}</h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
          <dt className="font-semibold">{tFiche("categorie")}</dt>
          <dd>
            {tCategories.has(document.categorie)
              ? tCategories(document.categorie)
              : document.categorie}
          </dd>
          <dt className="font-semibold">{t("delai")}</dt>
          <dd>{t("liste.jours", { nombre: document.delaiJours })}</dd>
          <dt className="font-semibold">{t("signataire")}</dt>
          <dd>{libelleSignataire(document.signataire, tr)}</dd>
          <dt className="font-semibold">{tFiche("instruitPar")}</dt>
          <dd>{instruitPar}</dd>
          <dt className="font-semibold">{tFiche("validite")}</dt>
          <dd>
            {document.dureeValiditeMois == null
              ? tFiche("validiteAConfirmer")
              : tFiche("mois", { nombre: document.dureeValiditeMois })}
          </dd>
        </dl>
      </Carte>
      <Carte>
        <h2 className="text-xl">{t("pieces")}</h2>
        <ul className="mt-3 list-disc pl-6">
          {pieces.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Carte>
      {tarifs.some(([, montant]) => montant != null) ? (
        <Carte>
          <h2 className="text-xl">{tFiche("frais")}</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
            {tarifs.map(([cle, montant]) =>
              montant == null ? null : (
                <div key={cle} className="contents">
                  <dt className="font-semibold">{t(cle)}</dt>
                  <dd>{formaterGnf(montant, anglais ? "en" : "fr")}</dd>
                </div>
              ),
            )}
          </dl>
        </Carte>
      ) : null}
      {avis.length > 0 ? (
        <Carte>
          <h2 className="text-xl">{tFiche("avis")}</h2>
          <p className="mt-1 text-texte-doux">{tFiche("avisExplication")}</p>
          <ul className="mt-3 list-disc pl-6">
            {avis.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Carte>
      ) : null}
    </div>
  );
}
