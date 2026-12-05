package gn.gov.mines.emine.demande.domaine;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Frise de suivi (US-07.3, US-07.6, point 6 de l'analyse) : les 11 statuts techniques regroupés en
 * 7 étapes visibles, dans l'<b>ordre réel</b> du circuit (choix du porteur du projet du 22/11/2026
 * : les frais sont payés avant le contrôle du guichet, règle V8) — Dépôt, Paiement des frais,
 * Contrôle, Instruction (avis techniques), Décision, Paiement des droits, Document signé. Le cahier
 * des charges les nommait « Dépôt, Contrôle, Paiement 1, Instruction, Paiement 2, Signé » : écart
 * d'ordre à signaler au Ministère ; la décision du signataire est une étape à part (US-07.6), car
 * c'est elle que l'usager attend.
 *
 * <p>Une seule définition, côté API : chaque étape est faite (avec sa date), en cours (en précisant
 * si l'action revient au demandeur), à venir, sans objet (aucun avis technique au catalogue, pas de
 * droits à payer), rejetée ou non atteinte (après un rejet).
 *
 * <p>Circuit du décret D/2014/012 (US-02.13, L7-Q8) : quand la fiche du dépôt les demande, deux
 * étapes s'ajoutent avant la décision, « Avis des instances consultées » (Comité technique,
 * Commission nationale, Service juridique) et « Visa du Secrétaire général » (documents du Ministre
 * ou du Président) ; elles n'apparaissent pas pour les autres documents.
 *
 * <p>Titre attribué par décret présidentiel (US-02.12) : l'étape « Conseil des ministres » s'ajoute
 * après le visa ; l'étape de la décision est celle du décret, et le document délivré est la notice
 * d'enregistrement du titre (libellés des écrans).
 */
public final class RegleSuivi {

  private RegleSuivi() {}

  /** Étapes de la frise, dans l'ordre. */
  public enum Etape {
    DEPOT("depot"),
    PAIEMENT_FRAIS("paiement-frais"),
    CONTROLE("controle"),
    INSTRUCTION("instruction"),
    AVIS_INSTANCES("avis-instances"),
    VISA("visa"),
    CONSEIL_MINISTRES("conseil-ministres"),
    DECISION("decision"),
    PAIEMENT_DROITS("paiement-droits"),
    SIGNE("signe");

    private final String cle;

    Etape(String cle) {
      this.cle = cle;
    }

    public String cle() {
      return cle;
    }
  }

  /** État d'une étape. */
  public enum Etat {
    FAITE("faite"),
    EN_COURS("en-cours"),
    A_VENIR("a-venir"),
    SANS_OBJET("sans-objet"),
    REJETEE("rejetee"),
    NON_ATTEINTE("non-atteinte");

    private final String cle;

    Etat(String cle) {
      this.cle = cle;
    }

    public String cle() {
      return cle;
    }
  }

  /**
   * Dates des étapes franchies (heure UTC), {@code null} si l'étape ne l'est pas.
   *
   * @param avisRendus tous les avis techniques rendus (fin de l'instruction)
   * @param decision décision du signataire
   * @param rejet passage au statut « rejetée »
   */
  public record Dates(
      Instant depot,
      Instant fraisPayes,
      Instant recevabilite,
      Instant avisRendus,
      Instant decision,
      Instant droitsPayes,
      Instant delivre,
      Instant rejet) {}

  /**
   * Circuit du décret de la fiche du dépôt (US-02.13).
   *
   * @param instancesRequises la fiche demande l'avis d'au moins une instance consultée
   * @param visaRequis le dossier passe par le parapheur du Secrétaire général
   * @param etapeEnCours pour une demande qui attend la décision : {@code avis-instances} tant qu'un
   *     avis manque, {@code visa} tant que le Secrétaire général n'a pas transmis, {@code null}
   *     ensuite
   * @param instancesLe dernier avis d'instance enregistré, {@code null} s'il n'y en a pas
   * @param visaLe transmission au signataire, {@code null} s'il n'y en a pas
   * @param decretRequis titre attribué par décret présidentiel (V55) ; {@code etapeEnCours} vaut
   *     alors {@code conseil-ministres} puis {@code decret} après la transmission
   * @param conseilLe délibération du Conseil des ministres enregistrée, {@code null} sinon
   */
  public record Circuit(
      boolean instancesRequises,
      boolean visaRequis,
      String etapeEnCours,
      Instant instancesLe,
      Instant visaLe,
      boolean decretRequis,
      Instant conseilLe) {

    /** Document sans avis d'instance ni parapheur. */
    public static final Circuit AUCUN = new Circuit(false, false, null, null, null);

    /** Circuit d'un document qui n'est pas attribué par décret présidentiel. */
    public Circuit(
        boolean instancesRequises,
        boolean visaRequis,
        String etapeEnCours,
        Instant instancesLe,
        Instant visaLe) {
      this(instancesRequises, visaRequis, etapeEnCours, instancesLe, visaLe, false, null);
    }
  }

  /**
   * Situation de la demande.
   *
   * @param droitsRequis le document a des droits à payer après la décision (catalogue)
   * @param avisRequis le document demande des avis techniques avant la décision (catalogue) : sans
   *     eux, l'instruction est sans objet et la décision suit le contrôle
   * @param paiementEnVerification la somme attendue à ce stade est au ministère, en cours de
   *     vérification (virement déclaré, montant à vérifier) : le demandeur n'a rien à faire
   * @param origineComplement étape d'où vient le complément en cours ({@code deposee} ou {@code
   *     en_instruction}), {@code null} sans complément
   * @param circuit avis des instances et parapheur du Secrétaire général (US-02.13)
   */
  public record Situation(
      String statut,
      boolean fraisPayes,
      boolean paiementEnVerification,
      boolean droitsRequis,
      boolean avisRequis,
      String origineComplement,
      Dates dates,
      Circuit circuit) {

    public Situation {
      circuit = circuit == null ? Circuit.AUCUN : circuit;
    }

    /** Situation d'un document sans avis d'instance ni parapheur. */
    public Situation(
        String statut,
        boolean fraisPayes,
        boolean paiementEnVerification,
        boolean droitsRequis,
        boolean avisRequis,
        String origineComplement,
        Dates dates) {
      this(
          statut,
          fraisPayes,
          paiementEnVerification,
          droitsRequis,
          avisRequis,
          origineComplement,
          dates,
          Circuit.AUCUN);
    }
  }

  /**
   * Une étape de la frise.
   *
   * @param date date à laquelle l'étape a été franchie (ou rejetée), {@code null} sinon
   * @param actionDemandeur étape en cours dont l'action revient au demandeur (payer, compléter)
   * @param enVerification étape de paiement en cours dont la somme est en vérification au ministère
   *     (R1 de la recette du 27/11/2026)
   */
  public record EtapeSuivi(
      Etape etape, Etat etat, Instant date, boolean actionDemandeur, boolean enVerification) {}

  /** Frise d'une demande déposée (vide pour un brouillon). */
  public static List<EtapeSuivi> suivi(Situation s) {
    if ("brouillon".equals(s.statut())) {
      return List.of();
    }
    Etape[] etapes = Etape.values();
    boolean rejetee = "rejetee".equals(s.statut());
    int courante = rejetee ? etapeDuRejet(s) : etapeCourante(s);
    boolean actionDemandeur = !rejetee && actionDemandeur(s);
    List<EtapeSuivi> frise = new ArrayList<>();
    for (int i = 0; i < etapes.length; i++) {
      Etape e = etapes[i];
      // Étapes du décret : seulement si la fiche du dépôt les demande (US-02.13).
      if ((e == Etape.AVIS_INSTANCES && !s.circuit().instancesRequises())
          || (e == Etape.VISA && !s.circuit().visaRequis())
          || (e == Etape.CONSEIL_MINISTRES && !s.circuit().decretRequis())) {
        continue;
      }
      boolean sansObjet =
          (e == Etape.PAIEMENT_DROITS && !s.droitsRequis())
              || (e == Etape.INSTRUCTION && !s.avisRequis());
      Etat etat;
      if (sansObjet) {
        etat = Etat.SANS_OBJET;
      } else if (i < courante) {
        etat = Etat.FAITE;
      } else if (i == courante) {
        etat = rejetee ? Etat.REJETEE : Etat.EN_COURS;
      } else {
        etat = rejetee ? Etat.NON_ATTEINTE : Etat.A_VENIR;
      }
      Instant date =
          etat == Etat.FAITE ? date(e, s) : etat == Etat.REJETEE ? s.dates().rejet() : null;
      boolean enCours = etat == Etat.EN_COURS;
      boolean paiement = e == Etape.PAIEMENT_FRAIS || e == Etape.PAIEMENT_DROITS;
      frise.add(
          new EtapeSuivi(
              e,
              etat,
              date,
              enCours && actionDemandeur,
              enCours && paiement && s.paiementEnVerification()));
    }
    return List.copyOf(frise);
  }

  /**
   * Avancement d'une demande en cours (« Étape 3 sur 7 ») : rang de l'étape en cours parmi les
   * étapes qui s'appliquent (sans « Instruction » pour un document sans avis technique, sans «
   * Paiement des droits » pour un document sans droits).
   */
  public record Avancement(int etape, int total) {}

  /**
   * Avancement déduit de la frise (même règle, une seule définition). Une demande délivrée est à la
   * dernière étape (« Étape 7 sur 7 », homogène avec les demandes en cours) ; {@code null} pour un
   * brouillon, une demande rejetée ou archivée.
   */
  public static Avancement avancement(Situation s) {
    List<EtapeSuivi> applicables =
        suivi(s).stream().filter(e -> e.etat() != Etat.SANS_OBJET).toList();
    if ("delivree".equals(s.statut())) {
      return new Avancement(applicables.size(), applicables.size());
    }
    for (int i = 0; i < applicables.size(); i++) {
      if (applicables.get(i).etat() == Etat.EN_COURS) {
        return new Avancement(i + 1, applicables.size());
      }
    }
    return null;
  }

  /** Indice de l'étape en cours ; 7 (au-delà de la dernière) quand le document est délivré. */
  private static int etapeCourante(Situation s) {
    return switch (s.statut()) {
      case "deposee" -> s.fraisPayes() ? Etape.CONTROLE.ordinal() : Etape.PAIEMENT_FRAIS.ordinal();
      case "complement_requis" ->
          "en_instruction".equals(s.origineComplement())
              ? Etape.INSTRUCTION.ordinal()
              : Etape.CONTROLE.ordinal();
      // Avis techniques en cours ; « recevable » sans avis requis et « avis rendu » attendent la
      // décision du signataire.
      case "en_instruction" -> Etape.INSTRUCTION.ordinal();
      case "recevable", "avis_rendu" -> etapeAvantDecision(s.circuit());
      case "decision" -> Etape.PAIEMENT_DROITS.ordinal();
      case "droits_payes" -> Etape.SIGNE.ordinal();
      default -> Etape.values().length; // délivrée, archivée
    };
  }

  /**
   * Demande qui attend la décision : avis des instances, puis visa du Secrétaire général, puis
   * décision du signataire (US-02.13).
   */
  private static int etapeAvantDecision(Circuit c) {
    if (c.instancesRequises() && "avis-instances".equals(c.etapeEnCours())) {
      return Etape.AVIS_INSTANCES.ordinal();
    }
    if (c.visaRequis() && ("visa".equals(c.etapeEnCours()) || "renvoi".equals(c.etapeEnCours()))) {
      return Etape.VISA.ordinal();
    }
    if (c.decretRequis() && "conseil-ministres".equals(c.etapeEnCours())) {
      return Etape.CONSEIL_MINISTRES.ordinal();
    }
    return Etape.DECISION.ordinal();
  }

  /** Étape où la demande a été rejetée : au contrôle (non recevable) ou à la décision. */
  private static int etapeDuRejet(Situation s) {
    return s.dates().recevabilite() == null ? Etape.CONTROLE.ordinal() : Etape.DECISION.ordinal();
  }

  /**
   * L'étape en cours attend le demandeur : frais, complément ou droits à payer. Une somme en
   * vérification au ministère n'attend rien de lui (même règle que l'action attendue des listes).
   */
  private static boolean actionDemandeur(Situation s) {
    return switch (s.statut()) {
      case "deposee" -> !s.fraisPayes() && !s.paiementEnVerification();
      case "decision" -> !s.paiementEnVerification();
      case "complement_requis" -> true;
      default -> false;
    };
  }

  private static Instant date(Etape e, Situation s) {
    Dates d = s.dates();
    return switch (e) {
      case DEPOT -> d.depot();
      case PAIEMENT_FRAIS -> d.fraisPayes();
      case CONTROLE -> d.recevabilite();
      case INSTRUCTION -> d.avisRendus();
      case AVIS_INSTANCES -> s.circuit().instancesLe();
      case VISA -> s.circuit().visaLe();
      case CONSEIL_MINISTRES -> s.circuit().conseilLe();
      case DECISION -> d.decision();
      case PAIEMENT_DROITS -> d.droitsPayes();
      case SIGNE -> d.delivre();
    };
  }
}
