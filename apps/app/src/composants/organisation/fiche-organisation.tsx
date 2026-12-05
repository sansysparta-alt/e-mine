import type { OrganisationDto } from "@emine/api-client";
import { formaterGnf } from "@emine/ui";
import { getLocale, getTranslations } from "next-intl/server";

/**
 * Lecture de l'organisation déclarée (US-01.9) : identité, capital, dirigeants, actionnaires avec
 * leur nationalité. Même rendu pour la CPDM qui vérifie et pour l'investisseur qui consulte.
 */
export async function FicheOrganisation({ organisation: o }: { organisation: OrganisationDto }) {
  const t = await getTranslations("organisation");
  const langue = await getLocale();
  const ligne = (libelle: string, valeur: string | null) => (
    <div className="flex flex-col gap-1 border-b border-bordure py-3 last:border-0 sm:flex-row sm:gap-6">
      <dt className="font-semibold text-navy sm:w-48 sm:shrink-0">{libelle}</dt>
      <dd className="min-w-0 break-words">{valeur ?? "—"}</dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-6">
      <dl>
        {ligne(t("champs.raisonSociale"), o.raisonSociale)}
        {ligne(t("champs.nif"), o.nif)}
        {ligne(t("champs.rccm"), o.rccm)}
        {ligne(t("champs.adresse"), o.adresse)}
        {ligne(t("champs.telephone"), o.telephone)}
        {ligne(t("champs.email"), o.email)}
        {ligne(
          t("champs.capital"),
          o.capitalSocial != null ? formaterGnf(o.capitalSocial, langue) : null,
        )}
      </dl>
      <section>
        <h3 className="mb-2 text-lg font-semibold text-navy">{t("dirigeants.titre")}</h3>
        {o.dirigeants.length === 0 ? (
          <p className="text-texte-doux">{t("dirigeants.aucun")}</p>
        ) : null}
        <ul className="flex flex-col divide-y divide-bordure rounded-carte border border-bordure bg-white empty:hidden">
          {o.dirigeants.map((d, i) => (
            <li key={i} className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-6">
              <span className="font-semibold sm:w-64">{d.nom}</span>
              <span className="text-texte-doux">{d.fonction}</span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className="mb-2 text-lg font-semibold text-navy">{t("actionnaires.titre")}</h3>
        {o.actionnaires.length === 0 ? (
          <p className="text-texte-doux">{t("actionnaires.aucun")}</p>
        ) : (
          <>
            <ul className="flex flex-col divide-y divide-bordure rounded-carte border border-bordure bg-white">
              {o.actionnaires.map((a, i) => (
                <li key={i} className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-6">
                  <span className="min-w-0 font-semibold break-words sm:w-64">{a.nom}</span>
                  <span className="text-texte-doux sm:w-48">
                    {t.has(`pays.${a.nationalite}`) ? t(`pays.${a.nationalite}`) : a.nationalite}
                  </span>
                  <span className="tabular-nums">{a.partPourcent}&nbsp;%</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-texte-doux">
              {t("actionnaires.resume", {
                total: o.totalPartsPourcent,
                guineenne: o.partGuineennePourcent,
              })}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
