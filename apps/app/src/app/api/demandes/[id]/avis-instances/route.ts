import { NextResponse } from "next/server";
import { identifiant, relayer } from "@/serveur/relais";

type Contexte = { params: Promise<{ id: string }> };

/**
 * Avis d'une instance consultée (US-02.13) : sens, date, motif et copie jointe, relayés en flux
 * vers l'API (relais BFF) ; l'API vérifie que l'agent est du service instructeur.
 */
export async function POST(requete: Request, contexte: Contexte) {
  const id = identifiant((await contexte.params).id);
  return id
    ? relayer(requete, `/api/v1/demandes/${id}/avis-instances`)
    : NextResponse.json({ code: "SYS-002" }, { status: 404 });
}
