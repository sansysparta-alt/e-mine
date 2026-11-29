"use client";

import { Alerte, Bouton } from "@emine/ui";
import { FileDown, FileSpreadsheet } from "@emine/ui/icones";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import type { DonneesExport } from "@/serveur/exports";
import type { ResultatAction } from "@/serveur/erreurs-formulaire";

/**
 * CSV lisible par un tableur français : séparateur « ; », guillemets doublés, BOM UTF-8 (accents
 * corrects à l'ouverture), fins de ligne CRLF.
 */
/** Marque dâordre des octets UTF-8 : un tableur reconnaÃ®t les accents. */
const BOM = String.fromCharCode(0xfeff);

export function versCsv({ colonnes, lignes }: DonneesExport): string {
  const cellule = (v: string) => (/[";\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  return `${BOM}${[colonnes, ...lignes].map((l) => l.map(cellule).join(";")).join("\r\n")}\r\n`;
}

/** Nom de fichier sûr : « demandes-2026-11-28 ». */
export function nomFichier(base: string, maintenant = new Date()): string {
  const jour = maintenant.toISOString().slice(0, 10);
  const propre = base
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${propre || "export"}-${jour}`;
}

export function telecharger(contenu: Blob, nom: string) {
  const url = URL.createObjectURL(contenu);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nom;
  document.body.append(lien);
  lien.click();
  lien.remove();
  URL.revokeObjectURL(url);
}

export type BoutonsExportProps = {
  /** Titre de la liste (en tête du PDF, base du nom de fichier). */
  titre: string;
  /** Filtres appliqués, en clair (« Vue : À examiner · Recherche : Horizon »). */
  filtres?: string;
  /** Charge toute la liste filtrée (action serveur liée aux filtres de l'écran). */
  charger: () => Promise<ResultatAction<DonneesExport>>;
};

/**
 * Export d'une liste d'agent (socle, lot 6-bis R8) : CSV pour un tableur, PDF mis en page par
 * l'API (titre, filtres, date et auteur). Toute la liste filtrée est exportée, pas la seule page.
 */
export function BoutonsExport({ titre, filtres, charger }: BoutonsExportProps) {
  const t = useTranslations("exports");
  const [enCours, demarrer] = useTransition();
  const [format, setFormat] = useState<"csv" | "pdf" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  function exporter(choix: "csv" | "pdf") {
    setErreur(null);
    setFormat(choix);
    demarrer(async () => {
      const r = await charger();
      if (!r.ok) {
        setErreur(t("echec"));
        return;
      }
      const nom = nomFichier(titre);
      if (choix === "csv") {
        telecharger(
          new Blob([versCsv(r.valeur)], { type: "text/csv;charset=utf-8" }),
          `${nom}.csv`,
        );
        return;
      }
      const reponse = await fetch("/api/exports/tableau.pdf", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ titre, filtres: filtres || null, ...r.valeur }),
      });
      if (!reponse.ok) {
        setErreur(t("echec"));
        return;
      }
      telecharger(await reponse.blob(), `${nom}.pdf`);
    });
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("libelle")}>
        <Bouton
          variante="secondaire"
          taille="ligne"
          onClick={() => exporter("csv")}
          disabled={enCours}
          aria-busy={enCours && format === "csv"}
        >
          <FileSpreadsheet aria-hidden="true" className="size-4" />
          {enCours && format === "csv" ? t("enCours") : t("csv")}
        </Bouton>
        <Bouton
          variante="secondaire"
          taille="ligne"
          onClick={() => exporter("pdf")}
          disabled={enCours}
          aria-busy={enCours && format === "pdf"}
        >
          <FileDown aria-hidden="true" className="size-4" />
          {enCours && format === "pdf" ? t("enCours") : t("pdf")}
        </Bouton>
      </div>
      {erreur ? <Alerte nature="erreur" titre={erreur} /> : null}
    </div>
  );
}
