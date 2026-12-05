import type { ParametresDelaiDto } from "@emine/api-client";
import { formaterDate } from "@emine/ui";
import { useTranslations, useLocale } from "next-intl";
import { ChangementsProposes, type LigneChangement } from "../gouvernance/gouvernance";

type Traduire = ReturnType<typeof useTranslations<"parametres.delais">>;

function pausesEnClair(regle: ParametresDelaiDto, t: Traduire): string[] {
  return [
    regle.pauseComplement ? t("pauses.complement") : null,
    regle.pauseDroits ? t("pauses.droits") : null,
  ].filter((p): p is string => p !== null);
}

/** Délai de paiement des droits en clair (US-02.16). */
function droitsEnClair(regle: ParametresDelaiDto, t: Traduire): string {
  return regle.delaiDroitsJours == null
    ? t("resume.aucunDelai")
    : t("resume.droitsValeur", {
        delai: regle.delaiDroitsJours,
        rappel: regle.rappelDroitsJours ?? 0,
      });
}

/** Calendrier des jours fériés en clair : « 25/12/2026 Noël (à confirmer) ; … ». */
function feriesEnClair(regle: ParametresDelaiDto, t: Traduire, langue: string): string {
  if (regle.joursFeries.length === 0) return t("resume.aucunFerie");
  return regle.joursFeries
    .map(
      (j) =>
        `${formaterDate(j.date, langue)} ${j.libelleFr}${j.aConfirmer ? ` (${t("resume.aConfirmer")})` : ""}`,
    )
    .join(" ; ");
}

/** Les critères de la règle des délais, en clair (résumé et comparaison). */
function criteres(regle: ParametresDelaiDto, t: Traduire, langue: string): LigneChangement[] {
  const pauses = pausesEnClair(regle, t);
  const valeurs = [
    [t("resume.depart"), t(`depart.${regle.depart}`)],
    [t("resume.pauses"), pauses.length === 0 ? t("resume.aucunePause") : pauses.join(" ; ")],
    [
      t("resume.seuil"),
      t("resume.seuilValeur", { pct: regle.seuilProchePourcent, min: regle.seuilProcheMinJours }),
    ],
    [t("resume.droits"), droitsEnClair(regle, t)],
    [t("resume.feries"), feriesEnClair(regle, t, langue)],
  ];
  return valeurs.map(([libelle, valeur]) => ({
    libelle: libelle as string,
    avant: valeur as string,
    apres: valeur as string,
  }));
}

/** Règle des délais en clair (consultation, proposition à valider, historique). */
export function ResumeRegleDelais({ regle }: { regle: ParametresDelaiDto }) {
  const langue = useLocale();
  const t = useTranslations("parametres.delais");
  const pauses = pausesEnClair(regle, t);
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
      <dt className="font-semibold text-navy">{t("resume.depart")}</dt>
      <dd>{t(`depart.${regle.depart}`)}</dd>
      <dt className="font-semibold text-navy">{t("resume.pauses")}</dt>
      <dd>
        {pauses.length === 0 ? (
          t("resume.aucunePause")
        ) : (
          <ul className="flex flex-col">
            {pauses.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
      </dd>
      <dt className="font-semibold text-navy">{t("resume.seuil")}</dt>
      <dd>
        {t("resume.seuilValeur", {
          pct: regle.seuilProchePourcent,
          min: regle.seuilProcheMinJours,
        })}
      </dd>
      <dt className="font-semibold text-navy">{t("resume.droits")}</dt>
      <dd>{droitsEnClair(regle, t)}</dd>
      <dt className="font-semibold text-navy">{t("resume.feries")}</dt>
      <dd>
        {regle.joursFeries.length === 0 ? (
          t("resume.aucunFerie")
        ) : (
          <ul className="flex flex-col">
            {regle.joursFeries.map((j) => (
              <li key={j.date}>
                <span className="whitespace-nowrap tabular-nums">
                  {formaterDate(j.date, langue)}
                </span>{" "}
                {j.libelleFr}
                {j.aConfirmer ? (
                  <span className="text-texte-doux"> ({t("resume.aConfirmer")})</span>
                ) : j.source ? (
                  <span className="text-texte-doux"> · {j.source}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </dd>
    </dl>
  );
}

/**
 * Changements « de … à … » entre deux règles des délais (US-02.10) : formulaire de proposition
 * (comparaison à la dernière règle validée) et proposition lue par le Ministre (comparaison à la
 * règle en vigueur).
 */
export function ChangementsRegleDelais({
  avant,
  apres,
  formulaire = false,
}: {
  avant: ParametresDelaiDto;
  apres: ParametresDelaiDto;
  formulaire?: boolean;
}) {
  const langue = useLocale();
  const t = useTranslations("parametres.delais");
  const a = criteres(avant, t, langue);
  const b = criteres(apres, t, langue);
  return (
    <ChangementsProposes
      formulaire={formulaire}
      lignes={a.map((l, i) => ({ libelle: l.libelle, avant: l.avant, apres: b[i]!.apres }))}
    />
  );
}
