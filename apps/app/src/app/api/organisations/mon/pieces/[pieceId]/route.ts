import { NextResponse } from "next/server";
import { identifiant, relayer } from "@/serveur/relais";

type Contexte = { params: Promise<{ pieceId: string }> };

/** Retrait d'une pièce de l'organisation de l'investisseur (relais BFF vers l'API, US-01.9). */
export async function DELETE(requete: Request, contexte: Contexte) {
  const pieceId = identifiant((await contexte.params).pieceId);
  if (!pieceId) return NextResponse.json({ code: "SYS-002" }, { status: 404 });
  return relayer(requete, `/api/v1/organisations/mon/pieces/${pieceId}`);
}
