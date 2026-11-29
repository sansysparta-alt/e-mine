import { relayer } from "@/serveur/relais";

/** Export PDF d'un écran en plusieurs tableaux (tableau de bord, lot 6 bis) : relais BFF. */
export async function POST(requete: Request) {
  return relayer(requete, "/api/v1/exports/rapport.pdf");
}
