"use client";

import type { OrganisationDto, PieceDto } from "@emine/api-client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { actualiser } from "@/composants/actualisation";
import { SectionPieces } from "@/composants/demande/section-pieces";
import { TYPES_PIECES } from "./statut";

/** Obligatoires pour tout dépôt d'une personne morale (décision du porteur, L7-Q12). */
const PIECES_OBLIGATOIRES: string[] = ["statuts", "extrait_rccm"];

/** Les pièces de l'organisation sont lues comme celles d'une demande (même composant). */
function enPiece(p: OrganisationDto["pieces"][number]): PieceDto {
  return { ...p, empreinteSha256: "", remplaceeLe: null, remplaceeParId: null };
}

/**
 * Pièces de l'organisation (US-01.9) : statuts, extrait du RCCM, répartition du capital. C'est le
 * composant de pièces des demandes (consulter dans le visualiseur, remplacer, retirer, glisser un
 * fichier) avec la source des pièces de l'organisation. `modifiable` : l'investisseur peut en
 * ajouter ou en retirer ; la CPDM les consulte seulement. Toute modification remet l'organisation
 * à vérifier : la page est alors relue.
 */
export function PiecesOrganisation({
  organisation,
  modifiable,
}: {
  organisation: OrganisationDto;
  modifiable: boolean;
}) {
  const t = useTranslations("organisation.pieces");
  const router = useRouter();
  const connues = useRef(organisation.pieces.map((p) => p.id).join());
  const libelles = Object.fromEntries(TYPES_PIECES.map((type) => [type, t(`types.${type}`)]));
  return (
    <SectionPieces
      source={{
        url: "/api/organisations/mon/pieces",
        adresseContenu: (p) => {
          const base = `/api/organisations/${organisation.id}/pieces/${p.id}/contenu`;
          return {
            nomFichier: p.nomFichier,
            typeMime: p.typeMime,
            urlAffichage: `${base}?inline=1`,
            urlTelechargement: base,
          };
        },
        remplaceParLeServeur: true,
      }}
      piecesInitiales={organisation.pieces.map(enPiece)}
      piecesRequises={PIECES_OBLIGATOIRES}
      piecesFacultatives={TYPES_PIECES.filter((type) => !PIECES_OBLIGATOIRES.includes(type))}
      autrePiece={false}
      lectureSeule={!modifiable}
      libelles={libelles}
      etiquettes={{ repartition_capital: t("etiquettes.repartition_capital") }}
      consigne={modifiable ? t("consigne") : t("consigneCpdm")}
      surChangement={(pieces) => {
        const ids = pieces.map((p) => p.id).join();
        if (ids === connues.current) return;
        connues.current = ids;
        actualiser(router);
      }}
    />
  );
}
