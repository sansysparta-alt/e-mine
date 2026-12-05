import { NextResponse } from "next/server";
import { identifiant, relayer } from "@/serveur/relais";

type Contexte = { params: Promise<{ id: string; acte: string }> };

const ACTES = new Set(["conseil-ministres", "decret", "abrogation"]);

/**
 * Copie d'un acte présidentiel enregistré (US-02.12), profils internes : téléchargement, ou
 * affichage dans le visualiseur (`?inline=1`). Seul ce paramètre est transmis à l'API.
 */
export async function GET(requete: Request, contexte: Contexte) {
  const { id, acte } = await contexte.params;
  const d = identifiant(id);
  if (!d || !ACTES.has(acte)) return NextResponse.json({ code: "SYS-002" }, { status: 404 });
  const inline = new URL(requete.url).searchParams.get("inline") === "1";
  return relayer(
    requete,
    `/api/v1/demandes/${d}/titre-presidentiel/${acte}/copie${inline ? "?inline=true" : ""}`,
  );
}
