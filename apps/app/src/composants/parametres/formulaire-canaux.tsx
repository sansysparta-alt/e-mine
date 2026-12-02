"use client";

import type { CanauxDto, ChoixDto } from "@emine/api-client";
import { Alerte, Bouton, CaseACocher } from "@emine/ui";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";
import { actualiser } from "@/composants/actualisation";

const CANAUX = ["sms", "email", "interne"] as const;
type Canal = (typeof CANAUX)[number];

/** Destinataires des événements, lus dans la base (V53) : un groupe titré chacun. */
const GROUPES = ["demandeur", "agent"] as const;

export type FormulaireCanauxProps = {
  initial: CanauxDto[];
  modifiable: boolean;
  enregistrer: (choix: ChoixDto[]) => Promise<ResultatAction<CanauxDto[]>>;
};

/**
 * Canaux des notifications (US-02.7) : pour chaque événement, SMS, e-mail et notification dans
 * l'application, en deux groupes selon le destinataire lu dans la base (demandeurs, agents du
 * Ministère). L'espace en ligne est toujours actif (coché, non modifiable) : l'usager y voit
 * toujours où en est son dossier. Chaque SMS a un coût : il est réservé par défaut aux événements
 * où l'usager doit agir.
 */
export function FormulaireCanaux({ initial, modifiable, enregistrer }: FormulaireCanauxProps) {
  const t = useTranslations("parametres.canaux");
  const langue = useLocale();
  const router = useRouter();
  const [lignes, setLignes] = useState(initial);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState(false);
  const [enCours, demarrer] = useTransition();
  const smsActifs = lignes.filter((l) => l.sms).length;

  function basculer(modele: string, canal: Canal) {
    setSucces(false);
    setLignes((ls) => ls.map((l) => (l.modele === modele ? { ...l, [canal]: !l[canal] } : l)));
  }

  function envoyer(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    setSucces(false);
    demarrer(async () => {
      const r = await enregistrer(
        lignes.map((l) => ({ modele: l.modele, sms: l.sms, email: l.email, interne: true })),
      );
      if (r.ok) {
        setLignes(r.valeur);
        setSucces(true);
        actualiser(router);
      } else {
        setErreur(r.erreur.code === "INDISPONIBLE" ? t("indisponible") : r.erreur.message);
      }
    });
  }

  const libelle = (l: CanauxDto) => (langue === "en" ? l.libelleEn : l.libelleFr);

  return (
    <form onSubmit={envoyer} noValidate className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        {/* Une seule légende des canaux, commune aux deux groupes. */}
        <ul className="flex flex-col gap-1 text-sm text-texte-doux sm:flex-row sm:flex-wrap sm:gap-x-6">
          {CANAUX.map((c) => (
            <li key={c}>
              <span className="font-semibold text-navy">{t(`canal.${c}`)}</span>
              {" : "}
              {t(`aide.${c}`)}
            </li>
          ))}
        </ul>
        <p className="text-sm text-texte-doux">
          {t("resume", { n: smsActifs, total: lignes.length })}
        </p>
      </div>
      {GROUPES.map((groupe) => {
        const evenements = lignes.filter((l) => l.destinataire === groupe);
        if (evenements.length === 0) return null;
        return (
          <section
            key={groupe}
            aria-labelledby={`canaux-${groupe}`}
            className="flex flex-col gap-2"
          >
            <h3 id={`canaux-${groupe}`} className="text-base font-semibold text-navy">
              {t(`groupes.${groupe}.titre`)}
            </h3>
            <p className="text-sm text-texte-doux">{t(`groupes.${groupe}.description`)}</p>
            <div className="overflow-x-auto">
              {/* Bureau : un vrai tableau, colonnes de même largeur d'un groupe à l'autre. Téléphone :
                  chaque ligne passe en grille, le libellé seul sur toute la largeur puis les trois
                  cases en trois colonnes égales. Rien ne dépend de la largeur des mots, donc de la
                  police : aucun mot coupé, aucun débordement, à 320 px comme à 375 (L-26). */}
              <table className="block w-full border-collapse text-left sm:table sm:table-fixed">
                <caption className="sr-only">{t(`groupes.${groupe}.legende`)}</caption>
                <colgroup className="hidden sm:table-column-group">
                  <col />
                  {CANAUX.map((c) => (
                    <col key={c} className="w-32" />
                  ))}
                </colgroup>
                <thead className="block sm:table-header-group">
                  <tr className="grid grid-cols-3 border-b border-bordure text-xs text-texte-doux sm:table-row sm:text-sm">
                    <th scope="col" className="hidden py-2 pr-4 font-semibold sm:table-cell">
                      {t("evenement")}
                    </th>
                    {CANAUX.map((c) => (
                      <th
                        key={c}
                        scope="col"
                        className="px-1 py-2 text-center font-semibold sm:px-2"
                      >
                        {t(`canal.${c}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="block sm:table-row-group">
                  {evenements.map((l) => (
                    <tr
                      key={l.modele}
                      className="grid grid-cols-3 border-b border-bordure last:border-0 sm:table-row"
                    >
                      <th
                        scope="row"
                        className="col-span-3 pt-2 font-normal break-words sm:py-2 sm:pr-4"
                      >
                        <span className="font-semibold text-navy">{libelle(l)}</span>
                      </th>
                      {CANAUX.map((c) => (
                        <td key={c} className="px-1 py-1 text-center sm:px-2">
                          <CaseACocher
                            checked={c === "interne" ? true : l[c]}
                            disabled={!modifiable || c === "interne"}
                            onChange={() => basculer(l.modele, c)}
                            variante="cellule"
                          >
                            {c === "interne"
                              ? `${t(`canal.${c}`)} — ${libelle(l)} (${t("toujoursActif")})`
                              : `${t(`canal.${c}`)} — ${libelle(l)}`}
                          </CaseACocher>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      {succes ? (
        <Alerte nature="succes" titre={t("enregistre.titre")}>
          {t("enregistre.texte")}
        </Alerte>
      ) : null}
      {erreur ? (
        <Alerte nature="erreur" titre={t("echec")}>
          {erreur}
        </Alerte>
      ) : null}
      {modifiable ? (
        <div>
          <Bouton type="submit" disabled={enCours}>
            {t("enregistrer")}
          </Bouton>
        </div>
      ) : null}
    </form>
  );
}
