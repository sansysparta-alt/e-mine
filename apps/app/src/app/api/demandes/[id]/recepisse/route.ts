import { NextResponse } from "next/server";
import { identifiant, relayer } from "@/serveur/relais";

type Contexte = { params: Promise<{ id: string }> };

/**
 * Récépissé de dépôt (US-02.16) : numéro d'ordre au registre du service, pour le demandeur et les
 * agents (RLS de l'API) ; téléchargement, ou affichage dans le visualiseur (`?inline=1`).
 */
export async function GET(requete: Request, contexte: Contexte) {
  const { id } = await contexte.params;
  const d = identifiant(id);
  if (!d) return NextResponse.json({ code: "SYS-002" }, { status: 404 });
  const inline = new URL(requete.url).searchParams.get("inline") === "1";
  return relayer(requete, `/api/v1/demandes/${d}/recepisse${inline ? "?inline=true" : ""}`);
}
