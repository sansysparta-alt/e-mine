"use client";

import type { LigneJournalEncaissementsDto } from "@emine/api-client";
import {
  classesReference,
  classesAuDessusDuLien,
  cn,
  type ComposantLien,
  formaterDate,
  formaterGnf,
  formaterGnfSigne,
  TableauDonnees,
} from "@emine/ui";
import Link from "next/link";
import { useTranslations, useLocale } from "next-intl";

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

/**
 * Journal des encaissements (US-04.11) : une recette par paiement accepté (montant dû, reçu), un
 * remboursement de frais en négatif (ordre du Trésor). La ligne ouvre la demande concernée.
 */
export function TableauJournalEncaissements({
  lignes,
}: {
  lignes: LigneJournalEncaissementsDto[];
}) {
  const langue = useLocale();
  const t = useTranslations("journalEncaissements");
  const tObjet = useTranslations("paiement.objet");
  const tCommun = useTranslations("commun");
  return (
    <TableauDonnees
      voirDetail={{ entete: tCommun("actions"), libelle: tCommun("voirDetail") }}
      legende={t("titre")}
      lignes={lignes}
      cleLigne={(l) => `${l.type}-${l.reference}`}
      Lien={LienNext}
      lienLigne={(l) =>
        l.demandeId != null ? `/demandes/${l.demandeId}` : "/journal-encaissements"
      }
      colonnes={[
        { cle: "date", entete: t("colonnes.date"), rendu: (l) => formaterDate(l.date, langue) },
        {
          cle: "operation",
          entete: t("colonnes.operation"),
          rendu: (l) => (
            <span className="flex flex-col">
              <span className="font-semibold text-navy">{t(`types.${l.type}`)}</span>
              <span className="flex flex-wrap gap-x-1 text-sm text-texte-doux">
                <span className={classesReference}>{l.reference}</span>
                {l.piece ? <span>· {l.piece}</span> : null}
              </span>
            </span>
          ),
        },
        {
          cle: "demande",
          entete: t("colonnes.demande"),
          interactive: true,
          rendu: (l) => (
            <span className="flex flex-col">
              {l.demandeId != null && l.numeroDemande ? (
                <Link
                  href={`/demandes/${l.demandeId}`}
                  className={cn(
                    classesAuDessusDuLien,
                    "inline-flex min-h-11 items-center font-semibold whitespace-nowrap text-royal tabular-nums underline-offset-4 hover:underline",
                  )}
                >
                  {l.numeroDemande}
                </Link>
              ) : null}
              <span className="text-sm text-texte-doux">
                {tObjet.has(l.objet) ? tObjet(l.objet) : l.objet} · {l.sigleDocument}
              </span>
            </span>
          ),
        },
        {
          cle: "payeur",
          entete: t("colonnes.payeur"),
          rendu: (l) => (
            <span className="flex flex-col">
              <span>{l.payeur ?? "—"}</span>
              <span className="text-sm text-texte-doux">
                {l.complementMoyen && l.complementGnf != null
                  ? // Lot 6-bis : soldé par un complément, les deux moyens et leurs montants.
                    t("moyensComplement", {
                      moyen: t(`moyens.${l.moyen}`),
                      montant: formaterGnf(l.montantGnf - l.complementGnf, langue),
                      moyenComplement: t(`moyens.${l.complementMoyen}`),
                      montantComplement: formaterGnf(l.complementGnf, langue),
                    })
                  : t(`moyens.${l.moyen}`)}
              </span>
            </span>
          ),
        },
        {
          cle: "montant",
          entete: t("colonnes.montant"),
          alignement: "droite",
          rendu: (l) => (
            <span
              className={cn(
                "font-semibold whitespace-nowrap tabular-nums",
                l.montantGnf < 0 ? "text-danger" : "text-texte",
              )}
            >
              {formaterGnfSigne(l.montantGnf, l.montantGnf < 0, langue)}
            </span>
          ),
        },
      ]}
    />
  );
}
