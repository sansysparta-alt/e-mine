"use client";

import { Alerte, Bouton } from "@emine/ui";
import { FileDown } from "@emine/ui/icones";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import type { DonneesRapport } from "@/serveur/exports";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";
import { nomFichier, telecharger } from "./boutons-export";

export type BoutonExportRapportProps = {
  /** Base du nom de fichier (« tableau-de-bord-2026-11-29.pdf »). */
  nom: string;
  /** Charge les tableaux de l'écran, mis en forme comme à l'écran (action serveur). */
  charger: () => Promise<ResultatAction<DonneesRapport>>;
};

/**
 * Export PDF d'un écran en plusieurs tableaux (socle, lot 6 bis) : l'API met en page le titre, la
 * période, la date et l'auteur, puis chaque tableau titré.
 */
export function BoutonExportRapport({ nom, charger }: BoutonExportRapportProps) {
  const t = useTranslations("exports");
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function exporter() {
    setErreur(null);
    demarrer(async () => {
      const r = await charger();
      if (!r.ok) {
        setErreur(t("echec"));
        return;
      }
      // Le nom du fichier (« rapport-pilotage-2026-11 ») reste ici : seul le rapport part à l'API.
      const { fichier, ...rapport } = r.valeur;
      const reponse = await fetch("/api/exports/rapport.pdf", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(rapport),
      });
      if (!reponse.ok) {
        setErreur(t("echec"));
        return;
      }
      telecharger(await reponse.blob(), `${fichier ?? nomFichier(nom)}.pdf`);
    });
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <Bouton
        variante="secondaire"
        taille="ligne"
        onClick={exporter}
        disabled={enCours}
        aria-busy={enCours}
      >
        <FileDown aria-hidden="true" className="size-4" />
        {enCours ? t("enCours") : t("pdf")}
      </Bouton>
      {erreur ? <Alerte nature="erreur" titre={erreur} /> : null}
    </div>
  );
}
