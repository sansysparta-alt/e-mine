"use client";

import type { AgentDelaisInternesDto } from "@emine/api-client";
import { Alerte, BadgeStatut, Bouton, Carte, formaterDate } from "@emine/ui";
import { useTranslations, useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { actualiser } from "@/composants/actualisation";
import { ChampMotif, erreurMotif } from "@/composants/instruction/champ-motif";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";

export type DroitDelaisCpdmProps = {
  agents: AgentDelaisInternesDto[];
  changer: (
    utilisateurId: number,
    attribuer: boolean,
    motif: string,
  ) => Promise<ResultatAction<null>>;
};

/**
 * Droit de régler les délais internes de la CPDM (V60, décision L7-Q7) : réservé à l'administrateur,
 * qui le donne à un agent du guichet désigné et peut le retirer. Aucun nouveau profil ; chaque
 * attribution et chaque retrait sont motivés et tracés.
 */
export function DroitDelaisCpdm({ agents, changer }: DroitDelaisCpdmProps) {
  const langue = useLocale();
  const t = useTranslations("delaisInternes.droit");
  const [ouvert, setOuvert] = useState<number | null>(null);
  const [fait, setFait] = useState(false);
  return (
    <Carte titre={t("titre")}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-texte-doux">{t("description")}</p>
        {fait ? <Alerte nature="succes" titre={t("fait")} /> : null}
        {agents.length === 0 ? <p>{t("aucunAgent")}</p> : null}
        <ul className="flex flex-col divide-y divide-bordure">
          {agents.map((a) => (
            <li key={a.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <span className="font-semibold text-navy">
                    {a.prenom} {a.nom}
                  </span>
                  <span>
                    <BadgeStatut ton={a.peutRegler ? "succes" : "neutre"}>
                      {a.peutRegler && a.attribueLe
                        ? t("attribue", { date: formaterDate(a.attribueLe, langue) })
                        : t("aucun")}
                    </BadgeStatut>
                  </span>
                </div>
                {ouvert !== a.id ? (
                  <Bouton
                    variante="secondaire"
                    aria-label={t(a.peutRegler ? "retirerPour" : "attribuerPour", {
                      nom: `${a.prenom} ${a.nom}`,
                    })}
                    onClick={() => {
                      setFait(false);
                      setOuvert(a.id);
                    }}
                  >
                    {t(a.peutRegler ? "retirer" : "attribuer")}
                  </Bouton>
                ) : null}
              </div>
              {ouvert === a.id ? (
                <FormulaireDroit
                  agent={a}
                  changer={changer}
                  fermer={(ok) => {
                    setOuvert(null);
                    setFait(ok);
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </Carte>
  );
}

function FormulaireDroit({
  agent,
  changer,
  fermer,
}: {
  agent: AgentDelaisInternesDto;
  changer: DroitDelaisCpdmProps["changer"];
  fermer: (ok: boolean) => void;
}) {
  const t = useTranslations("delaisInternes.droit");
  const tMotif = useTranslations("instruction.motif");
  const router = useRouter();
  const id = useId();
  const [motif, setMotif] = useState("");
  const [soumis, setSoumis] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const probleme = erreurMotif(motif);

  function envoyer(e: React.FormEvent) {
    e.preventDefault();
    setSoumis(true);
    setErreur(null);
    if (probleme) return;
    demarrer(async () => {
      const r = await changer(agent.id, !agent.peutRegler, motif);
      if (r.ok) {
        actualiser(router);
        fermer(true);
      } else {
        setErreur(r.erreur.message);
      }
    });
  }

  return (
    <form onSubmit={envoyer} noValidate className="flex flex-col gap-4">
      <ChampMotif
        id={`${id}-motif`}
        libelle={t("motif")}
        aide={t("motifAide")}
        valeur={motif}
        surChangement={setMotif}
        erreur={soumis && probleme ? tMotif(`erreurs.${probleme}`) : undefined}
        mentionObligatoire={false}
      />
      {erreur ? (
        <Alerte nature="erreur" titre={t("erreur")}>
          {erreur}
        </Alerte>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Bouton type="submit" disabled={enCours}>
          {t(agent.peutRegler ? "confirmerRetirer" : "confirmerAttribuer")}
        </Bouton>
        <Bouton type="button" variante="secondaire" onClick={() => fermer(false)}>
          {t("annuler")}
        </Bouton>
      </div>
    </form>
  );
}
