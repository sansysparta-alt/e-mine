import { relayer } from "@/serveur/relais";

/** Export PDF d'une liste d'agent (relais BFF, lot 6-bis R8) : mis en page par l'API. */
export async function POST(requete: Request) {
  return relayer(requete, "/api/v1/exports/tableau.pdf");
}
