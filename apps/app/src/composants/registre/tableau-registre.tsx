"use client";

import type { LigneRegistreDto } from "@emine/api-client";
import {
  BadgeStatut,
  classesReference,
  type ComposantLien,
  formaterDateHeure,
  TableauDonnees,
  type TonBadge,
} from "@emine/ui";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

/** Nature de la ligne : rien n'est attendu de l'agent (gris), un document délivré est abouti. */
const TON_NATURE: Record<string, TonBadge> = { depot: "neutre", acte: "succes", copie: "neutre" };

/**
 * Registre de la CPDM ou de la DNM (US-02.16) : une ligne par dépôt et par document délivré,
 * numéro d'ordre attribué par la base. La ligne ouvre la demande concernée.
 */
export function TableauRegistre({ lignes }: { lignes: LigneRegistreDto[] }) {
  const langue = useLocale();
  const t = useTranslations("registres");
  const tCommun = useTranslations("commun");
  const anglais = useLocale() === "en";
  return (
    <TableauDonnees
      voirDetail={{ entete: tCommun("actions"), libelle: tCommun("voirDetail") }}
      legende={t("titre")}
      lignes={lignes}
      cleLigne={(l) => l.reference}
      Lien={LienNext}
      lienLigne={(l) => `/demandes/${l.demandeId}`}
      colonnes={[
        {
          cle: "reference",
          entete: t("colonnes.reference"),
          rendu: (l) => (
            <span className="flex flex-col">
              <span className={`${classesReference} font-semibold text-navy`}>{l.reference}</span>
              {/* Seul nom porté par la base (V58, L7-SC) : le dépôt reçu pour la CPDM. */}
              {l.auNomDe ? (
                <span className="text-sm text-texte-doux">{t("auNomDuSecretariat")}</span>
              ) : null}
            </span>
          ),
        },
        {
          cle: "date",
          entete: t("colonnes.date"),
          rendu: (l) => formaterDateHeure(l.enregistreLe, langue),
        },
        {
          cle: "nature",
          entete: t("colonnes.nature"),
          rendu: (l) => (
            <BadgeStatut ton={TON_NATURE[l.nature] ?? "neutre"}>
              {t.has(`natures.${l.nature}`) ? t(`natures.${l.nature}`) : l.nature}
            </BadgeStatut>
          ),
        },
        {
          cle: "demande",
          entete: t("colonnes.demande"),
          rendu: (l) => (
            <span className="flex flex-col">
              <span className={`${classesReference} font-semibold text-navy`}>
                {l.demandeNumero}
              </span>
              {l.documentNumero ? (
                <span className="text-sm text-texte-doux">
                  {t("documentDelivre", { numero: l.documentNumero })}
                </span>
              ) : null}
            </span>
          ),
        },
        {
          cle: "document",
          entete: t("colonnes.document"),
          rendu: (l) => `${(anglais ? l.libelleEn : null) ?? l.libelleFr} (${l.sigle})`,
        },
        {
          cle: "demandeur",
          entete: t("colonnes.demandeur"),
          rendu: (l) => l.demandeur,
        },
      ]}
    />
  );
}
