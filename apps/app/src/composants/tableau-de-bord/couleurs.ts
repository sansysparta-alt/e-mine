/**
 * Couleurs communes des graphiques (socle, lot 6 bis) : séries dans un ordre fixe, vérifiées pour
 * le daltonisme et le contraste sur fond blanc (Azure, puis or foncé), axes et grille discrets.
 * Module neutre (ni client ni serveur) : lu par les graphiques dessinés sur le serveur (lot 7) et
 * repris par le PDF du rapport de pilotage (mêmes couleurs, GenerateurTableauPdf).
 */
export const COULEURS_SERIES = ["#1e6fd9", "#a8841a"] as const;
export const COULEUR_AXE = "#3b4a66";
export const COULEUR_GRILLE = "#e3e8f0";
