"use client";

import { Eye } from "@emine/ui/icones";
import { useTranslations } from "next-intl";
import { useVisualiseurDocument } from "../documents/visualiseur";

/**
 * Récépissé de dépôt (US-02.16) : il atteste la date du dépôt et son numéro d'ordre au registre
 * du service (CPDM ou DNM) ; ouvert dans le visualiseur, d'où il se télécharge.
 */
export function RecepisseDepot({
  demandeId,
  numero,
}: {
  demandeId: number;
  numero: string | null;
}) {
  const t = useTranslations("detail.recepisse");
  const { ouvrir, visualiseur } = useVisualiseurDocument();
  const base = `/api/demandes/${demandeId}/recepisse`;
  return (
    <>
      <button
        type="button"
        onClick={() =>
          ouvrir({
            nomFichier: `recepisse-${numero ?? demandeId}.pdf`,
            typeMime: "application/pdf",
            urlAffichage: `${base}?inline=1`,
            urlTelechargement: base,
          })
        }
        className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-royal hover:bg-ice"
      >
        <Eye aria-hidden="true" className="size-4" />
        {t("voir")}
      </button>
      {visualiseur}
    </>
  );
}
