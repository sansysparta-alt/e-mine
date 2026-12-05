import { NextResponse } from "next/server";
import { identifiant, relayer } from "@/serveur/relais";

type Contexte = { params: Promise<{ id: string; acte: string }> };

/** Actes d'un titre attribué par décret que le guichet unique (CPDM) enregistre (US-02.12). */
const ACTES = new Set(["conseil-ministres", "decret", "rejet", "abrogation"]);

/**
 * Délibération du Conseil des ministres, décret présidentiel, rejet motivé ou décret d'abrogation
 * (US-02.12), relayés en flux vers l'API (relais BFF) avec leur copie ; l'API contrôle le profil.
 */
export async function POST(requete: Request, contexte: Contexte) {
  const { id, acte } = await contexte.params;
  const d = identifiant(id);
  return d && ACTES.has(acte)
    ? relayer(requete, `/api/v1/demandes/${d}/titre-presidentiel/${acte}`)
    : NextResponse.json({ code: "SYS-002" }, { status: 404 });
}
