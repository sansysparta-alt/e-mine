"use client";

import type { ActiviteMensuelleDto } from "@emine/api-client";
import { formaterGnf, formaterGnfAbrege, formaterMois, formaterNombre } from "@emine/ui";
import { ChevronRight } from "@emine/ui/icones";
import { useLocale, useTranslations } from "next-intl";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { COULEURS_SERIES, COULEUR_AXE, COULEUR_GRILLE, InfoBulle, texteLegende } from "./graphique";

export type EvolutionMensuelleProps = {
  /** Douze mois, du plus ancien au plus récent (API). */
  mois: ActiviteMensuelleDto[];
};

/**
 * Évolution des 12 derniers mois (tableau de bord du Ministre, lot 6 bis) : demandes déposées et
 * documents délivrés dans un graphique, encaissements dans un second (jamais deux échelles sur un
 * même graphique). Les chiffres viennent de l'API, mêmes règles que les cartes ; le tableau des
 * valeurs reste lisible sous les graphiques (lecteur d'écran, impression).
 */
export function EvolutionMensuelle({ mois }: EvolutionMensuelleProps) {
  const t = useTranslations("tableauDeBord.evolution");
  const langue = useLocale();
  const donnees = mois.map((m) => ({
    ...m,
    libelle: formaterMois(m.mois, langue, true),
    libelleLong: formaterMois(m.mois, langue),
  }));
  // Un mois sur trois, en finissant par le mois en cours : même pas sur les deux graphiques.
  const graduations = donnees
    .filter((_, i) => (donnees.length - 1 - i) % 3 === 0)
    .map((m) => m.libelle);
  const vide = mois.every((m) => m.deposees + m.delivrees + m.encaissementsGnf === 0);

  return (
    <section aria-labelledby="evolution-titre" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="evolution-titre" className="text-xl">
          {t("titre")}
        </h2>
        <p className="text-sm text-texte-doux">{t("aide")}</p>
      </div>
      {vide ? (
        <p className="rounded-carte border border-bordure bg-white p-5 text-texte-doux">
          {t("vide")}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <figure className="rounded-carte border border-bordure bg-white p-4 sm:p-5">
            <figcaption className="mb-3 font-semibold">{t("activite")}</figcaption>
            <div className="h-64" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  accessibilityLayer={false}
                  data={donnees}
                  margin={{ top: 4, right: 20, bottom: 0, left: 0 }}
                  barGap={2}
                  barCategoryGap="20%"
                >
                  <CartesianGrid vertical={false} stroke={COULEUR_GRILLE} />
                  <XAxis
                    dataKey="libelle"
                    tickLine={false}
                    axisLine={{ stroke: COULEUR_GRILLE }}
                    tick={{ fill: COULEUR_AXE, fontSize: 13 }}
                    ticks={graduations}
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    width={32}
                    tick={{ fill: COULEUR_AXE, fontSize: 13 }}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--color-ice)" }}
                    content={
                      <InfoBulle
                        titre={(p) => p.libelleLong as string}
                        valeur={(v) => formaterNombre(v, langue)}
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
                    dataKey="deposees"
                    name={t("deposees")}
                    fill={COULEURS_SERIES[0]}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    isAnimationActive={false}
                    dataKey="delivrees"
                    name={t("delivrees")}
                    fill={COULEURS_SERIES[1]}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </figure>
          <figure className="rounded-carte border border-bordure bg-white p-4 sm:p-5">
            <figcaption className="mb-3 font-semibold">{t("encaissements")}</figcaption>
            <div className="h-64" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  accessibilityLayer={false}
                  data={donnees}
                  margin={{ top: 4, right: 20, bottom: 0, left: 0 }}
                  barCategoryGap="20%"
                >
                  <CartesianGrid vertical={false} stroke={COULEUR_GRILLE} />
                  <XAxis
                    dataKey="libelle"
                    tickLine={false}
                    axisLine={{ stroke: COULEUR_GRILLE }}
                    tick={{ fill: COULEUR_AXE, fontSize: 13 }}
                    ticks={graduations}
                    interval={0}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={72}
                    tickFormatter={(v: number) => formaterGnfAbrege(v, langue)}
                    tick={{ fill: COULEUR_AXE, fontSize: 13 }}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--color-ice)" }}
                    content={
                      <InfoBulle
                        titre={(p) => p.libelleLong as string}
                        valeur={(v) => formaterGnf(v, langue)}
                      />
                    }
                  />
                  <Bar
                    isAnimationActive={false}
                    dataKey="encaissementsGnf"
                    name={t("encaissements")}
                    fill={COULEURS_SERIES[0]}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </figure>
        </div>
      )}
      <details className="rounded-carte border border-bordure bg-white">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 font-semibold text-royal [&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden="true"
            className="size-4 transition-transform [details[open]_&]:rotate-90"
          />
          {t("voirChiffres")}
        </summary>
        <div className="overflow-x-auto px-4 pb-4">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{t("titre")}</caption>
            <thead>
              <tr className="border-b border-bordure">
                <th scope="col" className="py-2 pr-4">
                  {t("mois")}
                </th>
                <th scope="col" className="py-2 pr-4 text-right">
                  {t("deposees")}
                </th>
                <th scope="col" className="py-2 pr-4 text-right">
                  {t("delivrees")}
                </th>
                <th scope="col" className="py-2 text-right">
                  {t("encaissements")}
                </th>
              </tr>
            </thead>
            <tbody>
              {donnees.map((m) => (
                <tr key={m.mois} className="border-b border-bordure/60 last:border-0">
                  <th scope="row" className="py-2 pr-4 font-normal whitespace-nowrap">
                    {m.libelleLong}
                  </th>
                  <td className="py-2 pr-4 text-right">{formaterNombre(m.deposees, langue)}</td>
                  <td className="py-2 pr-4 text-right">{formaterNombre(m.delivrees, langue)}</td>
                  <td className="py-2 text-right whitespace-nowrap">
                    {formaterGnf(m.encaissementsGnf, langue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
