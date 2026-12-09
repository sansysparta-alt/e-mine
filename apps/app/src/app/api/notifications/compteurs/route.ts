import { relayer } from "@/serveur/relais";

/** Compteurs des notifications de l'utilisateur connecté (cloche de la barre du haut). */
export async function GET(requete: Request) {
  return relayer(requete, "/api/v1/notifications/compteurs");
}
