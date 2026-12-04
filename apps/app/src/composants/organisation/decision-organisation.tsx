"use client";

import { Bouton, Dialogue } from "@emine/ui";
import { Ban, CircleCheck } from "@emine/ui/icones";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { actualiser } from "@/composants/actualisation";
import { ChampMotif, erreurMotif } from "@/composants/instruction/champ-motif";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";

type Choix = "verifier" | "refuser";

/**
 * Décision de la CPDM sur l'organisation (US-01.9) : la vérifier (aucune vérification
 * automatique), ou la refuser avec un motif que l'investisseur lira. Confirmée dans une boîte de
 * dialogue, avec l'aperçu du motif.
 */
export function DecisionOrganisation({
  id,
  raisonSociale,
  decider,
}: {
  id: number;
  raisonSociale: string;
  decider: (id: number, verifiee: boolean, motif: string) => Promise<ResultatAction<null>>;
}) {
  const t = useTranslations("organisation.decision");
  const tMotif = useTranslations("instruction.motif");
  const champ = useId();
  const router = useRouter();
  const [choix, setChoix] = useState<Choix | null>(null);
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<{ champ?: string; api?: string }>({});
  const [enCours, demarrer] = useTransition();

  function envoyer() {
    if (!choix) return;
    if (choix === "refuser") {
      const probleme = erreurMotif(motif);
      if (probleme) {
        setErreur({ champ: tMotif(`erreurs.${probleme}`) });
        return;
      }
    }
    demarrer(async () => {
      const r = await decider(id, choix === "verifier", motif);
      if (!r.ok) {
        const c = r.erreur.champs[0]?.message;
        setErreur(c ? { champ: c } : { api: r.erreur.message || t("erreur") });
        return;
      }
      setChoix(null);
      actualiser(router);
    });
  }

  const ouvrir = (c: Choix) => {
    setChoix(c);
    setMotif("");
    setErreur({});
  };

  return (
    <div className="flex flex-wrap gap-2">
      <Bouton type="button" onClick={() => ouvrir("verifier")}>
        <CircleCheck aria-hidden="true" className="size-4" />
        {t("verifier.bouton")}
      </Bouton>
      <Bouton type="button" variante="secondaire" onClick={() => ouvrir("refuser")}>
        <Ban aria-hidden="true" className="size-4" />
        {t("refuser.bouton")}
      </Bouton>
      <Dialogue
        ouvert={choix !== null}
        titre={choix ? t(`${choix}.titre`, { nom: raisonSociale }) : ""}
        surFermeture={enCours ? undefined : () => setChoix(null)}
        actions={
          <>
            <Bouton
              type="button"
              variante="secondaire"
              disabled={enCours}
              onClick={() => setChoix(null)}
            >
              {t("annuler")}
            </Bouton>
            <Bouton type="button" disabled={enCours} onClick={envoyer}>
              {enCours ? t("enCours") : choix ? t(`${choix}.confirmer`) : ""}
            </Bouton>
          </>
        }
      >
        {choix ? (
          <div className="flex flex-col gap-4">
            <p>{t(`${choix}.effet`)}</p>
            {choix === "refuser" ? (
              <ChampMotif
                id={`${champ}-motif`}
                libelle={t("motif")}
                aide={t("motifAide")}
                valeur={motif}
                surChangement={setMotif}
                erreur={erreur.champ}
                apercu={t("apercu")}
              />
            ) : null}
            {erreur.api ? <p className="font-semibold text-danger">{erreur.api}</p> : null}
          </div>
        ) : null}
      </Dialogue>
    </div>
  );
}
