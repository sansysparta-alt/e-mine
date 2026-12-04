"use client";

import type { OrganisationDto } from "@emine/api-client";
import { Alerte, Bouton, formaterDate, formaterTaille } from "@emine/ui";
import { Download, FileUp, Loader2 } from "@emine/ui/icones";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { actualiser } from "@/composants/actualisation";
import { controlerFichier } from "@/composants/demande/controle-fichier";
import { TYPES_PIECES, type TypePiece } from "./statut";

/**
 * Pièces de l'organisation (US-01.9) : statuts, extrait RCCM, répartition du capital. Chaque pièce
 * s'ajoute en un geste ; la CPDM les consulte (téléchargement) avant de vérifier. `modifiable` :
 * l'investisseur peut en ajouter (la CPDM, non).
 */
export function PiecesOrganisation({
  organisation,
  modifiable,
}: {
  organisation: OrganisationDto;
  modifiable: boolean;
}) {
  const t = useTranslations("organisation.pieces");
  return (
    <div className="flex flex-col gap-3">
      <p className="text-texte-doux">{modifiable ? t("consigne") : t("consigneCpdm")}</p>
      <ul className="flex flex-col divide-y divide-bordure rounded-carte border border-bordure bg-white">
        {TYPES_PIECES.map((type) => (
          <li key={type}>
            <LigneType organisation={organisation} type={type} modifiable={modifiable} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function LigneType({
  organisation,
  type,
  modifiable,
}: {
  organisation: OrganisationDto;
  type: TypePiece;
  modifiable: boolean;
}) {
  const t = useTranslations("organisation.pieces");
  const id = useId();
  const router = useRouter();
  const champ = useRef<HTMLInputElement>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const fichiers = organisation.pieces.filter((p) => p.typePiece === type);

  async function ajouter(f: File) {
    const probleme = controlerFichier(f);
    if (probleme) {
      setErreur(t(`erreurs.${probleme === "DOC-002" ? "taille" : "format"}`));
      return;
    }
    setErreur(null);
    setEnvoi(true);
    try {
      const corps = new FormData();
      corps.set("typePiece", type);
      corps.set("fichier", f);
      const r = await fetch("/api/organisations/mon/pieces", { method: "POST", body: corps });
      if (!r.ok) {
        const c = (await r.json().catch(() => ({}))) as { code?: string };
        setErreur(
          c.code === "DOC-002"
            ? t("erreurs.taille")
            : c.code === "DOC-001"
              ? t("erreurs.format")
              : t("erreurs.envoi"),
        );
        return;
      }
      actualiser(router);
    } catch {
      setErreur(t("erreurs.envoi"));
    } finally {
      setEnvoi(false);
      if (champ.current) champ.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2 p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-semibold text-navy">{t(`types.${type}`)}</p>
          <p className="text-sm text-texte-doux">{t(`aides.${type}`)}</p>
        </div>
        {modifiable ? (
          <>
            <input
              ref={champ}
              id={id}
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void ajouter(f);
              }}
            />
            <Bouton
              type="button"
              variante="secondaire"
              disabled={envoi}
              onClick={() => champ.current?.click()}
            >
              {envoi ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <FileUp aria-hidden="true" className="size-4" />
              )}
              {envoi ? t("envoiEnCours") : fichiers.length > 0 ? t("remplacer") : t("ajouter")}
              <span className="sr-only"> · {t(`types.${type}`)}</span>
            </Bouton>
          </>
        ) : null}
      </div>
      {fichiers.length === 0 ? (
        <p className="text-sm text-texte-doux">{t("aucune")}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {fichiers.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 text-sm">
              <a
                href={`/api/organisations/${organisation.id}/pieces/${p.id}/contenu`}
                className="inline-flex min-h-11 min-w-0 items-center gap-2 font-semibold break-all text-royal underline"
              >
                <Download aria-hidden="true" className="size-4 shrink-0" />
                {p.nomFichier}
              </a>
              <span className="text-texte-doux">
                {formaterTaille(p.tailleOctets)} ·{" "}
                {t("deposeLe", { date: formaterDate(p.deposeLe) })}
              </span>
            </li>
          ))}
        </ul>
      )}
      {erreur ? (
        <Alerte nature="erreur" titre={t("erreurs.titre")}>
          {erreur}
        </Alerte>
      ) : null}
    </div>
  );
}
