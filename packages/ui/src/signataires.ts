/**
 * Titres des signataires du catalogue (D4), tels qu'enregistrés en base, et clé de leur intitulé
 * officiel dans les messages de chaque application (`signataires.<clé>`). « Directeur national »
 * s'affiche « Directeur national des Mines » (R10) ; le titre de la base est figé dans les fiches
 * du catalogue jusqu'à leur nouvelle version (lot 7).
 */
export const CLES_SIGNATAIRES: Record<string, string> = {
  Ministre: "ministre",
  "Directeur général": "directeurGeneral",
  "Directeur national": "directeurNational",
  "Chef du BNE": "chefBne",
};
