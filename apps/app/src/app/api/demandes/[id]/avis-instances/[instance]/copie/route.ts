import { NextResponse } from "next/server";
import { codeInstance, identifiant, relayer } from "@/serveur/relais";

type Contexte = { params: Promise<{ id: string; instance: string }> };

/**
 * Copie de l'avis d'une instance (US-02.13), profils internes : téléchargement, ou affichage dans
 * le visualiseur (`?inline=1`). Seul ce paramètre est transmis à l'API.
 */
export async function GET(requete: Request, contexte: Contexte) {
  const { id, instance } = await contexte.params;
  const d = identifiant(id);
  const i = codeInstance(instance);
  if (!d || !i) return NextResponse.json({ code: "SYS-002" }, { status: 404 });
  const inline = new URL(requete.url).searchParams.get("inline") === "1";
  return relayer(
    requete,
    `/api/v1/demandes/${d}/avis-instances/${i}/copie${inline ? "?inline=true" : ""}`,
  );
}
