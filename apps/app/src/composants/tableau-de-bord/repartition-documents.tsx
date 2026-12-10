"use client";

import type { ParDocumentDto } from "@emine/api-client";
import {
  Bouton,
  type ColonneTableau,
  type ComposantLien,
  EtatVide,
  formaterGnf,
  formaterNombre,
  TableauDonnees,
} from "@emine/ui";
import Link from "next/link";
import { useTranslations, useLocale } from "next-intl";
import { useState, useSyncExternalStore } from "react";

/** Nombre de documents montrés d'abord sur un petit écran (Q2) ; les autres se déplient. */
export const LIGNES_MOBILE = 5;
const REQUETE_MOBILE = "(max-width: 639px)";

function abonnerMobile(rappel: () => void) {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const m = window.matchMedia(REQUETE_MOBILE);
  m.addEventListener("change", rappel);
  return () => m.removeEventListener("change", rappel);
}

function estMobile() {
  return typeof window.matchMedia === "function" && window.matchMedia(REQUETE_MOBILE).matches;
}

const LienNext: ComposantLien = ({ href, children, ...props }) => (
  <Link href={href} {...props}>
    {children}
  </Link>
);

export type RepartitionDocumentsProps = {
  lignes: ParDocumentDto[];
  /** Libellé de chaque document du catalogue, par code. */
  libelles: Record<string, string>;
  /** Libellé de la période choisie (« Ce mois-ci »…). */
  periode: string;
};

/**
 * Répartition par document du tableau de bord des décideurs (correctifs ergonomie, US-05.6) : délai
 * du catalogue ; en cours et en retard à ce jour ; délivrés, part délivrée dans le délai, rejetées,
 * délai moyen et encaissements sur la période. La ligne ouvre la liste des demandes de ce document.
 */
export function RepartitionDocuments({ lignes, libelles, periode }: RepartitionDocumentsProps) {
  const langue = useLocale();
  const t = useTranslations("tableauDeBord.repartition");
  const tCommun = useTranslations("commun");
  const nombre = (n: number) => formaterNombre(n, langue);
  const mobile = useSyncExternalStore(abonnerMobile, estMobile, () => false);
  const [toutes, setToutes] = useState(false);
  const replie = mobile && !toutes && lignes.length > LIGNES_MOBILE;
  const colonnes: ColonneTableau<ParDocumentDto>[] = [
    {
      cle: "document",
      entete: t("colonnes.document"),
      rendu: (d) => (
        <span className="flex flex-col">
          <span className="font-semibold">{libelles[d.code] ?? d.code}</span>
          <span className="text-sm text-texte-doux">
            {t("delaiCatalogue", { jours: d.delaiJours })}
          </span>
        </span>
      ),
    },
    {
      cle: "enCours",
      alignement: "droite",
      entete: t("colonnes.enCours"),
      rendu: (d) => nombre(d.enCours),
    },
    {
      cle: "enRetard",
      alignement: "droite",
      entete: t("colonnes.enRetard"),
      rendu: (d) =>
        d.enRetard > 0 ? (
          <span className="font-semibold text-danger">{nombre(d.enRetard)}</span>
        ) : (
          nombre(0)
        ),
    },
    {
      cle: "delivrees",
      alignement: "droite",
      entete: t("colonnes.delivrees"),
      rendu: (d) => nombre(d.delivrees),
    },
    {
      cle: "dansLeDelai",
      alignement: "droite",
      entete: t("colonnes.dansLeDelai"),
      // Part calculée par l'API, avec le nombre qui la justifie (« 75 % (3 sur 4) »).
      rendu: (d) =>
        d.tauxDansLeDelai == null ? (
          t("sansDelai")
        ) : (
          <span className="whitespace-nowrap">
            {t("tauxDetail", {
              taux: d.tauxDansLeDelai,
              dans: d.delivreesDansLeDelai,
              total: d.delivrees,
            })}
          </span>
        ),
    },
    {
      cle: "rejetees",
      alignement: "droite",
      entete: t("colonnes.rejetees"),
      rendu: (d) => nombre(d.rejetees),
    },
    {
      cle: "encaissements",
      alignement: "droite",
      entete: t("colonnes.encaissements"),
      rendu: (d) => formaterGnf(d.encaissementsGnf, langue),
    },
  ];
  return (
    <section id="repartition" aria-labelledby="repartition-titre" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="repartition-titre" className="text-xl">
          {t("titre")}
        </h2>
        <p className="text-sm text-texte-doux">{t("aide", { periode })}</p>
      </div>
      {lignes.length > 0 ? (
        <>
          <div id="repartition-tableau">
            <TableauDonnees
              voirDetail={{ entete: tCommun("actions"), libelle: tCommun("voirDetail") }}
              legende={t("titre")}
              lignes={replie ? lignes.slice(0, LIGNES_MOBILE) : lignes}
              cleLigne={(d) => d.code}
              Lien={LienNext}
              lienLigne={(d) => `/demandes?document=${d.code}`}
              colonnes={colonnes}
            />
          </div>
          {lignes.length > LIGNES_MOBILE && mobile ? (
            <Bouton
              type="button"
              variante="secondaire"
              className="self-start"
              aria-expanded={toutes}
              aria-controls="repartition-tableau"
              onClick={() => setToutes(!toutes)}
            >
              {toutes ? t("replier") : t("afficherTout", { nombre: lignes.length })}
            </Bouton>
          ) : null}
        </>
      ) : (
        <EtatVide titre={t("vide")} description={t("videAide")} />
      )}
    </section>
  );
}
