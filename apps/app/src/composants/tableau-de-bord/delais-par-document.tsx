"use client";

import type { ParDocumentDto } from "@emine/api-client";
import { formaterNombre } from "@emine/ui";
import { useLocale, useTranslations } from "next-intl";
import { COULEURS_SERIES } from "./graphique";

export type DelaisParDocumentProps = {
  lignes: ParDocumentDto[];
  /** Libellé de chaque document du catalogue, par code. */
  libelles: Record<string, string>;
  /** Libellé de la période choisie (« Ce mois-ci »…). */
  periode: string;
};

/** Documents délivrés sur la période (délai moyen connu), le plus long d'abord. */
export function documentsAvecDelai(lignes: ParDocumentDto[]): ParDocumentDto[] {
  return lignes
    .filter((d) => d.delaiMoyenJours != null)
    .sort((a, b) => (b.delaiMoyenJours ?? 0) - (a.delaiMoyenJours ?? 0));
}

/**
 * Délai moyen de délivrance par document, à côté du délai fixé au catalogue (tableau de bord du
 * Ministre, lot 6 bis) : les documents délivrés sur la période, en jours de traitement (règle
 * unique des délais, calculée par l'API). Barres HTML lisibles à 375 px (lot 6-ter) ; les valeurs
 * exactes sont aussi dans « Répartition par document », juste en dessous.
 */
export function DelaisParDocument({ lignes, libelles, periode }: DelaisParDocumentProps) {
  const t = useTranslations("tableauDeBord.delais");
  const langue = useLocale();
  const donnees = documentsAvecDelai(lignes).map((d) => ({
    libelle: libelles[d.code] ?? d.code,
    moyen: d.delaiMoyenJours ?? 0,
    catalogue: d.delaiJours,
  }));
  // Échelle commune aux deux barres de chaque document ; la plus longue laisse la place du libellé.
  const maximum = Math.max(1, ...donnees.flatMap((d) => [d.moyen, d.catalogue])) * 1.15;
  return (
    <section aria-labelledby="delais-titre" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="delais-titre" className="text-xl">
          {t("titre")}
        </h2>
        <p className="text-sm text-texte-doux">{t("aide", { periode })}</p>
      </div>
      {donnees.length === 0 ? (
        <p className="rounded-carte border border-bordure bg-white p-5 text-texte-doux">
          {t("vide")}
        </p>
      ) : (
        <figure className="flex flex-col gap-4 rounded-carte border border-bordure bg-white p-4 sm:p-5">
          <figcaption className="sr-only">{t("titre")}</figcaption>
          {/* Barres HTML (lot 6-ter) : nom du document au-dessus, valeur en bout de barre, jamais de
              chevauchement à 375 px ; même rendu que le rapport PDF. */}
          <ul className="flex flex-col gap-4">
            {donnees.map((d) => (
              <li key={d.libelle} className="flex flex-col gap-1.5">
                <p className="font-semibold text-navy">{d.libelle}</p>
                <p className="sr-only">
                  {t("lecture", {
                    document: d.libelle,
                    moyen: formaterNombre(d.moyen, langue, 1),
                    catalogue: d.catalogue,
                  })}
                </p>
                {(
                  [
                    // Délai moyen au dixième de jour ; délai du catalogue en jours entiers.
                    ["moyen", d.moyen, COULEURS_SERIES[0], 1],
                    ["catalogue", d.catalogue, COULEURS_SERIES[1], 0],
                  ] as const
                ).map(([cle, valeur, couleur, decimales]) => (
                  <div key={cle} aria-hidden="true" className="flex items-center gap-2">
                    <span className="w-24 shrink-0 text-xs text-texte-doux sm:w-40 sm:text-sm">
                      {t(cle)}
                    </span>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className="h-3.5 min-w-1 rounded-r"
                        style={{ width: `${(valeur / maximum) * 100}%`, backgroundColor: couleur }}
                      />
                      <span className="shrink-0 text-sm font-semibold text-texte tabular-nums">
                        {t("jours", { jours: formaterNombre(valeur, langue, decimales) })}
                      </span>
                    </span>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </figure>
      )}
    </section>
  );
}
