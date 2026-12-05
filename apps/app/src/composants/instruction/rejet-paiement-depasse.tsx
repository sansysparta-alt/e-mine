"use client";

import { Alerte, Bouton, Dialogue } from "@emine/ui";
import { Ban } from "@emine/ui/icones";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";
import { ChampMotif, erreurMotif } from "./champ-motif";
import { actualiser } from "@/composants/actualisation";

export type RejetPaiementDepasseProps = {
  demandeId: number;
  numero: string;
  /** Dernier jour du délai de paiement des droits, déjà formaté (JJ/MM/AAAA). */
  echeance: string;
  rejeter: (id: number, motif: string) => Promise<ResultatAction<unknown>>;
};

/**
 * Droits non payés dans le délai (US-02.16, décision L7-Q10) : le guichet unique (CPDM) prononce
 * le rejet motivé, jamais la plateforme d'elle-même. Motif obligatoire, avec aperçu de ce que lira
 * le demandeur ; l'API et la base vérifient le profil et l'échéance.
 */
export function RejetPaiementDepasse({
  demandeId,
  numero,
  echeance,
  rejeter,
}: RejetPaiementDepasseProps) {
  const t = useTranslations("instruction.rejetPaiement");
  const tMotif = useTranslations("instruction.motif");
  const id = useId();
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState("");
  const [erreurChamp, setErreurChamp] = useState<string | undefined>();
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [enCours, demarrer] = useTransition();

  function confirmer() {
    const probleme = erreurMotif(motif);
    if (probleme) {
      setErreurChamp(tMotif(`erreurs.${probleme}`));
      return;
    }
    setErreur(null);
    demarrer(async () => {
      const resultat = await rejeter(demandeId, motif);
      if (resultat.ok) {
        setOuvert(false);
        setMessage(t("succes", { numero }));
        actualiser(router);
        return;
      }
      const champ = resultat.erreur.champs.find((c) => c.champ === "motif");
      if (champ) {
        setErreurChamp(champ.message);
        return;
      }
      setOuvert(false);
      setErreur(
        resultat.erreur.code === "INDISPONIBLE" ? t("indisponible") : resultat.erreur.message,
      );
    });
  }

  return (
    <>
      <Bouton
        type="button"
        variante="secondaire"
        className="border-danger text-danger hover:bg-danger-fond"
        onClick={() => {
          setErreurChamp(undefined);
          setOuvert(true);
        }}
      >
        <Ban aria-hidden="true" className="size-4" />
        {t("action")}
      </Bouton>
      {erreur ? (
        <div className="w-full">
          <Alerte nature="erreur" titre={t("echec")}>
            {erreur}
          </Alerte>
        </div>
      ) : null}
      <p role="status" className={message ? "w-full font-semibold text-succes" : "sr-only"}>
        {message}
      </p>
      <Dialogue
        ouvert={ouvert}
        titre={t("titre", { numero })}
        surFermeture={enCours ? undefined : () => setOuvert(false)}
        actions={
          <>
            <Bouton
              type="button"
              variante="secondaire"
              onClick={() => setOuvert(false)}
              disabled={enCours}
            >
              {t("annuler")}
            </Bouton>
            <Bouton type="button" onClick={confirmer} disabled={enCours}>
              {enCours ? t("enCours") : t("confirmer")}
            </Bouton>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p>{t("explication", { date: echeance })}</p>
          <ChampMotif
            id={`${id}-motif`}
            libelle={t("motif")}
            aide={t("aide")}
            valeur={motif}
            surChangement={(v) => {
              setMotif(v);
              if (erreurChamp && !erreurMotif(v)) setErreurChamp(undefined);
            }}
            erreur={erreurChamp}
            apercu={t("apercu")}
          />
        </div>
      </Dialogue>
    </>
  );
}
