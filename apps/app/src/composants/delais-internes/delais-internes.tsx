"use client";

import type { DelaiInterneFicheDto, ReglageDelaiInterneDto } from "@emine/api-client";
import { Alerte, Bouton, Carte, classesChamp } from "@emine/ui";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { actualiser } from "@/composants/actualisation";
import { ChampMotif, erreurMotif } from "@/composants/instruction/champ-motif";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";

type Service = "DNM" | "CPDM";
const SERVICES: readonly Service[] = ["DNM", "CPDM"];

export type DelaisInternesProps = {
  fiches: DelaiInterneFicheDto[];
  peutReglerDnm: boolean;
  peutReglerCpdm: boolean;
  regler: (r: ReglageDelaiInterneDto) => Promise<ResultatAction<null>>;
};

const valeur = (f: DelaiInterneFicheDto, s: Service) => (s === "DNM" ? f.dnmJours : f.cpdmJours);

/**
 * Délais internes (V60, décision L7-Q7) : pour chaque fiche, le délai légal et le délai interne de
 * chaque service. Le Directeur règle celui de la DNM, l'agent désigné par l'administrateur celui de
 * la CPDM ; la somme ne dépasse jamais le délai légal (la base le refuse aussi).
 */
export function DelaisInternes({
  fiches,
  peutReglerDnm,
  peutReglerCpdm,
  regler,
}: DelaisInternesProps) {
  const t = useTranslations("delaisInternes");
  const anglais = useLocale() === "en";
  const [edition, setEdition] = useState<{ code: string; service: Service } | null>(null);
  const [succes, setSucces] = useState(false);
  const peut = (s: Service) => (s === "DNM" ? peutReglerDnm : peutReglerCpdm);

  return (
    <div className="flex flex-col gap-4">
      {succes ? <Alerte nature="succes" titre={t("formulaire.enregistre")} /> : null}
      <ul className="flex flex-col gap-4">
        {fiches.map((f) => {
          const libelle = anglais && f.libelleEn ? f.libelleEn : f.libelleFr;
          const reste = f.delaiLegalJours - (f.dnmJours ?? 0) - (f.cpdmJours ?? 0);
          return (
            <li key={f.code}>
              <Carte titre={libelle}>
                <div className="flex flex-col gap-3">
                  <p className="text-sm text-texte-doux">
                    {t("fiche.legal", { n: f.delaiLegalJours })} · {t("fiche.reste", { n: reste })}
                  </p>
                  <ul className="flex flex-col divide-y divide-bordure">
                    {SERVICES.map((s) => {
                      const v = valeur(f, s);
                      const ouvert = edition?.code === f.code && edition.service === s;
                      return (
                        <li key={s} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-col">
                              <span className="font-semibold text-navy">{t(`services.${s}`)}</span>
                              <span className="text-texte-doux">
                                {v == null ? t("nonRegle") : t("valeur", { n: v })}
                              </span>
                            </div>
                            {peut(s) && !ouvert ? (
                              <Bouton
                                variante="secondaire"
                                aria-label={t(v == null ? "reglerPour" : "modifierPour", {
                                  service: t(`services.${s}`),
                                  fiche: libelle,
                                })}
                                onClick={() => {
                                  setSucces(false);
                                  setEdition({ code: f.code, service: s });
                                }}
                              >
                                {t(v == null ? "regler" : "modifier")}
                              </Bouton>
                            ) : null}
                          </div>
                          {ouvert ? (
                            <FormulaireDelai
                              fiche={f}
                              service={s}
                              regler={regler}
                              fermer={(ok) => {
                                setEdition(null);
                                setSucces(ok);
                              }}
                            />
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </Carte>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FormulaireDelai({
  fiche,
  service,
  regler,
  fermer,
}: {
  fiche: DelaiInterneFicheDto;
  service: Service;
  regler: DelaisInternesProps["regler"];
  fermer: (ok: boolean) => void;
}) {
  const t = useTranslations("delaisInternes.formulaire");
  const tMotif = useTranslations("instruction.motif");
  const router = useRouter();
  const id = useId();
  const autre = (service === "DNM" ? fiche.cpdmJours : fiche.dnmJours) ?? 0;
  const max = fiche.delaiLegalJours - autre;
  const [jours, setJours] = useState(String(valeur(fiche, service) ?? ""));
  const [motif, setMotif] = useState("");
  const [soumis, setSoumis] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const n = Number(jours);
  const joursValides = Number.isInteger(n) && n >= 1 && n <= max;
  const problemeMotif = erreurMotif(motif);

  function envoyer(e: React.FormEvent) {
    e.preventDefault();
    setSoumis(true);
    setErreur(null);
    if (!joursValides || problemeMotif) return;
    demarrer(async () => {
      const r = await regler({
        codeFiche: fiche.code,
        service,
        jours: n,
        motif: motif.trim(),
      });
      if (r.ok) {
        actualiser(router);
        fermer(true);
      } else {
        setErreur(r.erreur.code === "INDISPONIBLE" ? t("indisponible") : r.erreur.message);
      }
    });
  }

  return (
    <form onSubmit={envoyer} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-jours`} className="font-semibold">
          {t("jours")}
        </label>
        <p id={`${id}-jours-aide`} className="text-sm text-texte-doux">
          {t("joursAide", { max })}
        </p>
        <input
          id={`${id}-jours`}
          type="number"
          inputMode="numeric"
          min={1}
          max={max}
          value={jours}
          onChange={(e) => setJours(e.target.value)}
          aria-invalid={soumis && !joursValides ? true : undefined}
          aria-describedby={
            soumis && !joursValides ? `${id}-jours-aide ${id}-jours-erreur` : `${id}-jours-aide`
          }
          className={`${classesChamp} w-28`}
        />
        {soumis && !joursValides ? (
          <p id={`${id}-jours-erreur`} className="text-sm font-semibold text-danger">
            {t("erreurJours", { max })}
          </p>
        ) : null}
      </div>
      <ChampMotif
        id={`${id}-motif`}
        libelle={t("motif")}
        aide={t("motifAide")}
        valeur={motif}
        surChangement={setMotif}
        erreur={soumis && problemeMotif ? tMotif(`erreurs.${problemeMotif}`) : undefined}
        mentionObligatoire={false}
      />
      {erreur ? (
        <Alerte nature="erreur" titre={t("erreur")}>
          {erreur}
        </Alerte>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Bouton type="submit" disabled={enCours}>
          {t("enregistrer")}
        </Bouton>
        <Bouton type="button" variante="secondaire" onClick={() => fermer(false)}>
          {t("annuler")}
        </Bouton>
      </div>
    </form>
  );
}
