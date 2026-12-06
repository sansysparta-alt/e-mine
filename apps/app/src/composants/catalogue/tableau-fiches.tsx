import type { LigneFicheDto } from "@emine/api-client";
import { BadgeStatut, type ComposantLien, TableauDonnees, TexteSurligne } from "@emine/ui";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { libelleSignataire } from "../referentiels";
import { presentationLigne } from "./presentation";

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

/**
 * Liste des fiches du catalogue (US-02.2) : sigle, document et catégorie, délai, signataire, version
 * en vigueur et un seul badge (proposition en attente, retrait du catalogue ou « En vigueur ») ; la
 * ligne entière ouvre la fiche.
 */
export function TableauFiches({
  lignes,
  legende,
  recherche = "",
  libelles = {},
}: {
  lignes: LigneFicheDto[];
  legende: string;
  /** Texte recherché : parties trouvées surlignées. */
  recherche?: string;
  /** Nom du document dans la langue de l'écran, par code ; repli : le français de la liste. */
  libelles?: Record<string, string>;
}) {
  const t = useTranslations("catalogue");
  const tReferentiels = useTranslations("referentiels");
  const tCategories = useTranslations("catalogue.categories");
  const tCommun = useTranslations("commun");
  return (
    <TableauDonnees
      voirDetail={{ entete: tCommun("actions"), libelle: tCommun("voirDetail") }}
      legende={legende}
      lignes={lignes}
      cleLigne={(l) => l.code}
      Lien={LienNext}
      lienLigne={(l) => `/catalogue/${l.code}`}
      colonnes={[
        {
          cle: "document",
          entete: t("colonnes.document"),
          rendu: (l) => (
            <span className="flex flex-col">
              <span className="font-semibold text-navy">
                <span className="font-mono">
                  <TexteSurligne texte={l.sigle} recherche={recherche} />
                </span>{" "}
                · <TexteSurligne texte={libelles[l.code] ?? l.libelleFr} recherche={recherche} />
              </span>
              <span className="text-sm text-texte-doux">
                {tCategories.has(l.categorie) ? tCategories(l.categorie) : l.categorie}
              </span>
            </span>
          ),
        },
        {
          cle: "delai",
          entete: t("colonnes.delai"),
          enteteSurUneLigne: true,
          rendu: (l) => (
            <span className="whitespace-nowrap">{t("jours", { n: l.delaiJours })}</span>
          ),
        },
        {
          cle: "signataire",
          entete: t("colonnes.signataire"),
          rendu: (l) => libelleSignataire(l.signataire, tReferentiels),
        },
        {
          cle: "version",
          entete: t("colonnes.version"),
          enteteSurUneLigne: true,
          rendu: (l) => <span className="whitespace-nowrap tabular-nums">{l.numeroEnVigueur}</span>,
        },
        {
          cle: "statut",
          entete: t("colonnes.statut"),
          rendu: (l) => {
            const p = presentationLigne(l);
            return <BadgeStatut ton={p.ton}>{t(`statuts.${p.cle}`)}</BadgeStatut>;
          },
        },
      ]}
    />
  );
}
