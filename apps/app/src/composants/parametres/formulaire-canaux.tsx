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
              {/* Largeurs communes : les colonnes des canaux s'alignent d'un groupe à l'autre. Sur un
                  téléphone, elles gardent juste la case (44 px) et le libellé passe en petit corps :
                  aucun mot n'est coupé, même « Remboursement » à 320 px (L-26). */}
              <table className="w-full table-fixed border-collapse text-left">
                <caption className="sr-only">{t(`groupes.${groupe}.legende`)}</caption>
                <colgroup>
                  <col />
                  {CANAUX.map((c) => (
                    <col key={c} className="w-11 sm:w-32" />
                  ))}
                </colgroup>
                <thead>
                  <tr className="border-b border-bordure text-xs text-texte-doux sm:text-sm">
                    <th scope="col" className="py-2 pr-2 font-semibold sm:pr-4">
                      {t("evenement")}
                    </th>
                    {CANAUX.map((c) => (
                      <th
                        key={c}
                        scope="col"
                        className="px-0 py-2 text-center font-semibold sm:px-2"
                      >
                        {t(`canal.${c}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {evenements.map((l) => (
                    <tr key={l.modele} className="border-b border-bordure last:border-0">
                      <th scope="row" className="py-2 pr-2 font-normal break-words sm:pr-4">
                        <span className="text-sm font-semibold text-navy sm:text-base">
                          {libelle(l)}
                        </span>
                      </th>
                      {CANAUX.map((c) => (
                        <td key={c} className="px-0 py-1 text-center sm:px-2">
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
