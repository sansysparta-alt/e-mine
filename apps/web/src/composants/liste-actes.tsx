import type { ActePublicDto } from "@emine/api-client";
import { classesReference, formaterDate, TableauDonnees, type ComposantLien } from "@emine/ui";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

/**
 * Notices des actes publiés (L7-Q9) : la ligne entière ouvre la vérification publique de l'acte
 * (vrai lien, colonne Actions « Vérifier »). Seuls les champs de la notice sont affichés : type,
 * numéro, société titulaire, substance, préfecture, date.
 */
export function TableauActes({ actes }: { actes: ActePublicDto[] }) {
  const langue = useLocale();
  const anglais = langue === "en";
  const t = useTranslations("actesPublies");
  const vide = t("nonPrecise");
  return (
    <TableauDonnees
      legende={t("legende")}
      lignes={actes}
      cleLigne={(a) => a.codeQr}
      Lien={LienNext}
      lienLigne={(a) => `/verifier/${a.codeQr}`}
      voirDetail={{ entete: t("actions"), libelle: t("verifier") }}
      colonnes={[
        {
          cle: "acte",
          entete: t("colonnes.acte"),
          rendu: (a) => (
            <span className="flex flex-col">
              <span className="font-semibold text-navy">
                {anglais ? (a.libelleEn ?? a.libelleFr) : a.libelleFr}
              </span>
              <span className={`text-sm text-texte-doux ${classesReference}`}>{a.numero}</span>
            </span>
          ),
        },
        { cle: "societe", entete: t("colonnes.societe"), rendu: (a) => a.societeTitulaire },
        {
          cle: "substance",
          entete: t("colonnes.substance"),
          rendu: (a) => (anglais ? (a.substanceEn ?? a.substanceFr) : a.substanceFr) ?? vide,
        },
        {
          cle: "prefecture",
          entete: t("colonnes.prefecture"),
          rendu: (a) => a.prefecture ?? vide,
        },
        {
          cle: "date",
          entete: t("colonnes.date"),
          rendu: (a) => (
            <span className="whitespace-nowrap">{formaterDate(a.dateActe, langue)}</span>
          ),
        },
      ]}
    />
  );
}
