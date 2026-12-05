package gn.gov.mines.emine.demande.domaine;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Règle « À traiter » (correctifs J5) : ce que le profil connecté doit faire <b>maintenant</b>.
 *
 * <ul>
 *   <li>demandeur (droit « déposer », profil externe) : payer les frais, payer les droits,
 *       compléter — sur ses propres demandes (RLS) ;
 *   <li>agent du guichet (droit « instruire », profil qui ne rend pas d'avis technique) : examiner
 *       la recevabilité des demandes dont les frais sont payés ;
 *   <li>profil désigné par le catalogue pour un avis technique (DNM, Géologue, Inspection) : rendre
 *       son avis sur les demandes à l'instruction (US-05.3) ;
 *   <li>tout agent qui instruit : relancer ou clore les compléments demandés par son profil restés
 *       sans réponse dans le délai (US-05.2) ;
 *   <li>agent d'un service instructeur (CPDM, DNM) : enregistrer les avis des instances consultées
 *       et présenter de nouveau les dossiers renvoyés par le Secrétaire général (US-02.13) ;
 *   <li>Secrétaire général (droit « viser ») : transmettre au signataire ou renvoyer les dossiers
 *       au parapheur (US-02.13) ;
 *   <li>signataire (droit « signer », profil interne) : décider puis signer, seulement pour les
 *       documents dont son profil est le signataire au catalogue (D4) ;
 *   <li>agent qui instruit et dont le profil porte un signataire présidentiel (CPDM pour le
 *       Président de la République) : enregistrer la délibération du Conseil des ministres, puis le
 *       décret, puis délivrer la notice d'enregistrement du titre (US-02.12) ;
 *   <li>agent du guichet unique (CPDM) : décider du rejet motivé des dossiers dont les droits ne
 *       sont pas payés dans le délai (US-02.16, L7-Q10).
 * </ul>
 *
 * Un profil sans action (responsable fiscal, administrateur…) n'a rien « à traiter ».
 */
public final class RegleATraiter {

  private RegleATraiter() {}

  /**
   * Groupes « à traiter » du profil, dans l'ordre d'affichage.
   *
   * @param rendDesAvis le catalogue désigne ce profil pour au moins un avis technique
   * @param serviceInstructeur le profil est celui des agents d'un service instructeur (CPDM, DNM)
   */
  public static List<GroupeATraiter> groupesPour(
      boolean interne, Set<String> permissions, boolean rendDesAvis, boolean serviceInstructeur) {
    return groupesPour(interne, permissions, rendDesAvis, serviceInstructeur, false, false);
  }

  /**
   * Groupes « à traiter » du profil, dans l'ordre d'affichage.
   *
   * @param portePresidentiel le profil porte un signataire dont les titres sont attribués par
   *     décret présidentiel (catalogue, V55)
   */
  public static List<GroupeATraiter> groupesPour(
      boolean interne,
      Set<String> permissions,
      boolean rendDesAvis,
      boolean serviceInstructeur,
      boolean portePresidentiel) {
    return groupesPour(
        interne, permissions, rendDesAvis, serviceInstructeur, portePresidentiel, false);
  }

  /**
   * Groupes « à traiter » du profil, dans l'ordre d'affichage.
   *
   * @param portePresidentiel le profil porte un signataire dont les titres sont attribués par
   *     décret présidentiel (catalogue, V55)
   * @param guichetUnique le profil est celui du guichet unique (service instructeur CPDM, V51)
   */
  public static List<GroupeATraiter> groupesPour(
      boolean interne,
      Set<String> permissions,
      boolean rendDesAvis,
      boolean serviceInstructeur,
      boolean portePresidentiel,
      boolean guichetUnique) {
    List<GroupeATraiter> groupes = new ArrayList<>();
    if (!interne && permissions.contains("DEPOSER")) {
      groupes.addAll(
          List.of(
              GroupeATraiter.PAYER_FRAIS, GroupeATraiter.PAYER_DROITS, GroupeATraiter.COMPLETER));
    }
    if (interne && permissions.contains("INSTRUIRE")) {
      groupes.add(rendDesAvis ? GroupeATraiter.AVIS_A_RENDRE : GroupeATraiter.A_EXAMINER);
      if (serviceInstructeur) {
        groupes.add(GroupeATraiter.AVIS_INSTANCES);
      }
      groupes.add(GroupeATraiter.SANS_REPONSE);
      if (portePresidentiel) {
        groupes.addAll(
            List.of(
                GroupeATraiter.CONSEIL_MINISTRES, GroupeATraiter.DECRET, GroupeATraiter.NOTICE));
      }
      if (guichetUnique) {
        groupes.add(GroupeATraiter.PAIEMENT_DEPASSE);
      }
    }
    if (interne && permissions.contains("VISER")) {
      groupes.add(GroupeATraiter.AU_PARAPHEUR);
    }
    if (interne && permissions.contains("SIGNER")) {
      groupes.addAll(List.of(GroupeATraiter.A_DECIDER, GroupeATraiter.A_SIGNER));
    }
    return List.copyOf(groupes);
  }

  /**
   * Filtre « à traiter » appliqué à une liste de demandes.
   *
   * @param groupes groupes retenus (tous ceux du profil, ou un seul)
   * @param profilCode profil connecté, pour les groupes du signataire
   */
  public record Filtre(List<GroupeATraiter> groupes, String profilCode) {

    public Filtre {
      groupes = List.copyOf(groupes);
    }
  }
}
