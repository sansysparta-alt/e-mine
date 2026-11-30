/**
 * Titres des signataires du catalogue (D4), tels qu'enregistrés en base, et clé de leur intitulé
 * officiel dans les messages de chaque application (`signataires.<clé>`). « Directeur national »
 * et « Directeur général » s'affichent « Directeur national des Mines » (R10, décret D/2014/012) :
 * les documents délivrés avant la nouvelle version des fiches (V44) gardent leur titre en base.
 */
export const CLES_SIGNATAIRES: Record<string, string> = {
  Ministre: "ministre",
  // « Directeur général » n'existe pas : c'est le Directeur national des Mines (décret, lot 7).
  "Directeur général": "directeurGeneral",
  "Directeur national": "directeurNational",
  "Directeur national des Mines": "directeurNational",
  "Président de la République": "president",
  "Chef du BNE": "chefBne",
};
