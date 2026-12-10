import type { ActiviteMensuelleDto } from "@emine/api-client";
import { formaterGnf, formaterGnfAbrege, formaterMois, formaterNombre } from "@emine/ui";
import { ChevronRight } from "@emine/ui/icones";
import { useLocale, useTranslations } from "next-intl";
import { BarresVerticales } from "./barres-verticales";
import { COULEURS_SERIES } from "./couleurs";

export type EvolutionMensuelleProps = {
  /** Douze mois, du plus ancien au plus récent (API). */
  mois: ActiviteMensuelleDto[];
};

/** Un mois sur trois sous l'axe, en finissant par le mois en cours. */
const unMoisSurTrois = (i: number, total: number) => (total - 1 - i) % 3 === 0;

/**
 * Évolution des 12 derniers mois (tableau de bord du Ministre, lot 6 bis) : demandes déposées et
 * documents délivrés dans un graphique, encaissements dans un second (jamais deux échelles sur un
 * même graphique). Barres dessinées sur le serveur (lot 7 : plus de bibliothèque de graphiques
 * dans le navigateur, Lighthouse mobile). Les chiffres viennent de l'API, mêmes règles que les
 * cartes ; le tableau des valeurs reste lisible sous les graphiques (lecteur d'écran, impression).
 */
export function EvolutionMensuelle({ mois }: EvolutionMensuelleProps) {
  const t = useTranslations("tableauDeBord.evolution");
  const langue = useLocale();
  const vide = mois.every((m) => m.deposees + m.delivrees + m.encaissementsGnf === 0);
  const colonne = (m: ActiviteMensuelleDto, valeurs: number[], libelles: string[]) => ({
    cle: m.mois,
    etiquette: formaterMois(m.mois, langue, true),
    etiquetteLongue: formaterMois(m.mois, langue),
    valeurs,
    libelles,
  });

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
            <BarresVerticales
              series={[
                { nom: t("deposees"), couleur: COULEURS_SERIES[0] },
                { nom: t("delivrees"), couleur: COULEURS_SERIES[1] },
              ]}
              colonnes={mois.map((m) =>
                colonne(
                  m,
                  [m.deposees, m.delivrees],
                  [formaterNombre(m.deposees, langue), formaterNombre(m.delivrees, langue)],
                ),
              )}
              formaterAxe={(v) => formaterNombre(v, langue)}
              entiers
              etiquettesVisibles={unMoisSurTrois}
            />
          </figure>
          <figure className="rounded-carte border border-bordure bg-white p-4 sm:p-5">
            <figcaption className="mb-3 font-semibold">{t("encaissements")}</figcaption>
            <BarresVerticales
              series={[{ nom: t("encaissements"), couleur: COULEURS_SERIES[0] }]}
              colonnes={mois.map((m) =>
                colonne(m, [m.encaissementsGnf], [formaterGnf(m.encaissementsGnf, langue)]),
              )}
              formaterAxe={(v) => formaterGnfAbrege(v, langue)}
              etiquettesVisibles={unMoisSurTrois}
            />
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
              {mois.map((m) => (
                <tr key={m.mois} className="border-b border-bordure/60 last:border-0">
                  <th scope="row" className="py-2 pr-4 font-normal whitespace-nowrap">
                    {formaterMois(m.mois, langue)}
                  </th>
                  <td className="py-2 pr-4 text-right tabular-nums">
                    {formaterNombre(m.deposees, langue)}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">
                    {formaterNombre(m.delivrees, langue)}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap tabular-nums">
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
