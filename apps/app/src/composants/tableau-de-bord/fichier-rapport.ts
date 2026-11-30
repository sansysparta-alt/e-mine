/**
 * Nom du rapport de pilotage selon la période (lot 7, recette du lot 6-ter) : le mois
 * (« rapport-pilotage-2026-11 »), l'année (« rapport-pilotage-2026 ») ou les 30 jours jusqu'au jour
 * de l'export (« rapport-pilotage-30-jours-au-2026-11-30 »). Dates de l'API, en UTC (Conakry).
 */
export function fichierRapportPilotage(periode: string, debut: string, fin: string): string {
  if (periode === "annee") return `rapport-pilotage-${debut.slice(0, 4)}`;
  if (periode === "30-jours") return `rapport-pilotage-30-jours-au-${fin.slice(0, 10)}`;
  return `rapport-pilotage-${debut.slice(0, 7)}`;
}
