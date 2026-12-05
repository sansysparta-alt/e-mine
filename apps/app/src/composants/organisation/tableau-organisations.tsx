"use client";

import type { LigneOrganisationDto } from "@emine/api-client";
import {
  BadgeStatut,
  type ComposantLien,
  classesReference,
  formaterDate,
  joursCalendairesDepuis,
  TableauDonnees,
} from "@emine/ui";
import Link from "next/link";
import { useTranslations, useLocale } from "next-intl";
import { ATTENTE_LONGUE_JOURS } from "@/composants/demande/date-attente";

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

/**
 * Organisations à vérifier par la CPDM (US-01.9), les plus anciennes d'abord : la ligne entière
 * ouvre le dossier. Un seul badge par ligne (orange : action attendue de la CPDM).
 */
export function TableauOrganisations({ lignes }: { lignes: LigneOrganisationDto[] }) {
  const langue = useLocale();
  const t = useTranslations("organisation.liste");
  return (
    <TableauDonnees
      legende={t("titre")}
      lignes={lignes}
      cleLigne={(l) => l.id}
      Lien={LienNext}
      lienLigne={(l) => `/organisations/${l.id}`}
      colonnes={[
        {
          cle: "raisonSociale",
          entete: t("colonnes.raisonSociale"),
          rendu: (l) => <span className="font-semibold text-navy">{l.raisonSociale}</span>,
        },
        {
          cle: "nif",
          entete: t("colonnes.nif"),
          rendu: (l) => <span className={classesReference}>{l.nif}</span>,
        },
        {
          cle: "declaree",
          entete: t("colonnes.declaree"),
          rendu: (l) => {
            const jours = joursCalendairesDepuis(l.declareeLe);
            return (
              <span className="flex flex-col">
                <span>{t("declareeLe", { date: formaterDate(l.declareeLe, langue) })}</span>
                <span
                  className={
                    jours >= ATTENTE_LONGUE_JOURS
                      ? "text-sm font-semibold text-danger"
                      : "text-sm text-texte-doux"
                  }
                >
                  {t("attente", { jours })}
                </span>
              </span>
            );
          },
        },
        {
          cle: "statut",
          entete: t("colonnes.statut"),
          rendu: () => <BadgeStatut ton="avertissement">{t("aVerifier")}</BadgeStatut>,
        },
        {
          cle: "actions",
          entete: t("colonnes.actions"),
          interactive: true,
          voirSiVide: t("verifierLe"),
          rendu: () => null,
        },
      ]}
    />
  );
}
