package gn.gov.mines.emine.demande.api;

import gn.gov.mines.emine.demande.domaine.ActiviteMensuelle;
import java.time.LocalDate;

/**
 * Activité d'un mois calendaire (heure de Conakry) : demandes déposées, documents délivrés et
 * encaissements en GNF entiers, selon les mêmes règles que les cartes du tableau de bord.
 *
 * @param mois premier jour du mois
 */
record ActiviteMensuelleDto(LocalDate mois, long deposees, long delivrees, long encaissementsGnf) {

  static ActiviteMensuelleDto depuis(ActiviteMensuelle a) {
    return new ActiviteMensuelleDto(a.mois(), a.deposees(), a.delivrees(), a.encaissementsGnf());
  }
}
