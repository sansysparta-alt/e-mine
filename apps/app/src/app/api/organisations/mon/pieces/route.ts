import { relayer } from "@/serveur/relais";

/** Ajout d'une pièce de l'organisation (statuts, extrait RCCM, capital) : relais BFF vers l'API. */
export async function POST(requete: Request) {
  return relayer(requete, "/api/v1/organisations/mon/pieces");
}
