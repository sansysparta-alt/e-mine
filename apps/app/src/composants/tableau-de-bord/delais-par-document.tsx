"use client";

import type { ParDocumentDto } from "@emine/api-client";
import { formaterNombre } from "@emine/ui";
import { useLocale, useTranslations } from "next-intl";
import {
  Bar,
  BarChart,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { COULEURS_SERIES, COULEUR_AXE, COULEUR_GRILLE, InfoBulle, texteLegende } from "./graphique";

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
 * unique des délais, calculée par l'API). Les valeurs exactes sont dans « Répartition par
 * document », juste en dessous.
 */
export function DelaisParDocument({ lignes, libelles, periode }: DelaisParDocumentProps) {
  const t = useTranslations("tableauDeBord.delais");
  const langue = useLocale();
  const donnees = documentsAvecDelai(lignes).map((d) => ({
    libelle: libelles[d.code] ?? d.code,
    moyen: d.delaiMoyenJours ?? 0,
    catalogue: d.delaiJours,
  }));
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
        <figure className="rounded-carte border border-bordure bg-white p-4 sm:p-5">
          <figcaption className="sr-only">{t("titre")}</figcaption>
          <div style={{ height: 72 + donnees.length * 56 }} aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={donnees} layout="vertical" barGap={2} barCategoryGap="24%">
                {/* Valeurs écrites en bout de barre : pas d'axe des jours (illisible à 375 px). */}
                <XAxis type="number" hide padding={{ right: 56 }} />
                <YAxis
                  type="category"
                  dataKey="libelle"
                  width={150}
                  tickLine={false}
                  axisLine={{ stroke: COULEUR_GRILLE }}
                  tick={{ fill: COULEUR_AXE, fontSize: 13 }}
                />
                <Tooltip
                  cursor={{ fill: "var(--color-ice)" }}
                  content={
                    <InfoBulle
                      titre={(p) => p.libelle as string}
                      valeur={(v) => t("jours", { jours: formaterNombre(v, langue, 1) })}
                    />
                  }
                />
                <Legend
                  iconType="square"
                  wrapperStyle={{ fontSize: 14 }}
                  formatter={texteLegende}
                />
                <Bar
                  isAnimationActive={false}
                  dataKey="moyen"
                  name={t("moyen")}
                  fill={COULEURS_SERIES[0]}
                  radius={[0, 4, 4, 0]}
                >
                  <LabelList
                    dataKey="moyen"
                    position="right"
                    fill={COULEUR_AXE}
                    fontSize={13}
                    formatter={(v: unknown) =>
                      t("jours", { jours: formaterNombre(Number(v), langue) })
                    }
                  />
                </Bar>
                <Bar
                  isAnimationActive={false}
                  dataKey="catalogue"
                  name={t("catalogue")}
                  fill={COULEURS_SERIES[1]}
                  radius={[0, 4, 4, 0]}
                >
                  <LabelList
                    dataKey="catalogue"
                    position="right"
                    fill={COULEUR_AXE}
                    fontSize={13}
                    formatter={(v: unknown) =>
                      t("jours", { jours: formaterNombre(Number(v), langue) })
                    }
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="sr-only">
            {donnees.map((d) => (
              <li key={d.libelle}>
                {t("lecture", {
                  document: d.libelle,
                  moyen: formaterNombre(d.moyen, langue, 1),
                  catalogue: d.catalogue,
                })}
              </li>
            ))}
          </ul>
        </figure>
      )}
    </section>
  );
}
