package gn.gov.mines.emine.demande.domaine;

import java.time.LocalDate;

/**
 * Activité d'un mois calendaire, à l'heure de Conakry (tableau de bord du Ministre, lot 6 bis) :
 * mêmes règles que les cartes de la période — demandes déposées (date de dépôt), documents délivrés
 * (passage au statut « délivrée ») et encaissements (paiements payés, complément exclu : une seule
 * recette), sur les demandes et paiements visibles (RLS).
 *
 * @param mois premier jour du mois
 * @param encaissementsGnf montants reçus, en GNF entiers
 */
public record ActiviteMensuelle(
    LocalDate mois, long deposees, long delivrees, long encaissementsGnf) {

  /** Nombre de mois de l'évolution, mois en cours compris. */
  public static final int NOMBRE_MOIS = 12;
}
