import { NextResponse } from "next/server";
import { identifiant, relayer } from "@/serveur/relais";

type Contexte = { params: Promise<{ id: string; pieceId: string }> };

/** Contenu d'une pièce de l'organisation (relais BFF) : la CPDM ou son déclarant seulement. */
export async function GET(requete: Request, contexte: Contexte) {
  const p = await contexte.params;
  const id = identifiant(p.id);
  const pieceId = identifiant(p.pieceId);
  if (!id || !pieceId) return NextResponse.json({ code: "SYS-002" }, { status: 404 });
  const inline = new URL(requete.url).searchParams.get("inline") === "true";
  return relayer(
    requete,
    `/api/v1/organisations/${id}/pieces/${pieceId}/contenu${inline ? "?inline=true" : ""}`,
  );
}
