package gn.gov.mines.emine.notification.infrastructure;

import static gn.gov.mines.emine.shared.jooq.Tables.DEMANDE;
import static gn.gov.mines.emine.shared.jooq.Tables.NOTIFICATION;
import static gn.gov.mines.emine.shared.jooq.Tables.ORGANISATION;
import static gn.gov.mines.emine.shared.jooq.Tables.UTILISATEUR;

import gn.gov.mines.emine.demande.Demandes;
import gn.gov.mines.emine.notification.domaine.CompteursNotifications;
import gn.gov.mines.emine.notification.domaine.NotificationAEnvoyer;
import gn.gov.mines.emine.notification.domaine.NotificationInterne;
import gn.gov.mines.emine.notification.domaine.VueNotifications;
import gn.gov.mines.emine.shared.jooq.enums.CanalNotification;
import gn.gov.mines.emine.shared.pagination.PageResultat;
import gn.gov.mines.emine.shared.pagination.Pagination;
import java.time.Instant;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.jooq.Condition;
import org.jooq.DSLContext;
import org.jooq.Field;
import org.jooq.JSONB;
import org.jooq.Record;
import org.jooq.impl.DSL;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Boîte d'envoi des notifications (US-07.1, V15). La tâche d'envoi n'a pas d'utilisateur connecté :
 * elle passe par deux fonctions {@code SECURITY DEFINER} limitées à la prise d'un lot et à
 * l'enregistrement du résultat ; la RLS réserve tout le reste au destinataire.
 */
@Repository
public class NotificationRepository {

  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final TypeReference<Map<String, Object>> CARTE = new TypeReference<>() {};

  private final DSLContext dsl;

  public NotificationRepository(DSLContext dsl) {
    this.dsl = dsl;
  }

  /**
   * Prend au plus {@code taille} notifications dues (SMS et e-mail), sans attendre celles qu'une
   * autre instance traite ; l'essai est compté et le prochain reporté avant l'envoi.
   */
  public List<NotificationAEnvoyer> prendreLot(int taille) {
    return dsl.resultQuery("SELECT * FROM fn_notifications_a_envoyer(?)", taille)
        .fetch(NotificationRepository::versNotification);
  }

  /**
   * Enregistre le résultat d'un essai ({@code erreur} nulle = envoyée) ; renvoie le nouveau statut
   * ({@code envoyee}, {@code en_attente} ou {@code echec}).
   */
  public String enregistrerResultat(long id, String erreur) {
    return dsl.resultQuery("SELECT fn_notification_resultat(?, ?)", id, erreur)
        .fetchOne(0, String.class);
  }

  /**
   * Actions d'une notification d'agent encore attendues (V54) : vide quand le dossier a quitté les
   * files annoncées (« Traité ») ; {@code null} pour une notification qui n'est pas d'agent.
   */
  static final Field<String[]> ACTIONS_RESTANTES =
      DSL.field("fn_actions_restantes({0})", String[].class, NOTIFICATION.ID)
          .as("actions_restantes");

  /** Demandeur du dossier, si le destinataire connecté a le droit de le voir (RLS). */
  static final Field<String> DEMANDEUR =
      DSL.concat(UTILISATEUR.PRENOM, DSL.inline(" "), UTILISATEUR.NOM).as("demandeur");

  private static final Condition INTERNE = NOTIFICATION.CANAL.eq(CanalNotification.interne);

  /**
   * Notification d'agent dont une action est encore attendue, d'après l'état réel déjà calculé par
   * la base (L-25) : {@code fn_notifications_a_faire()} écarte d'abord ce qui ne peut plus l'être,
   * puis s'en remet à {@code fn_actions_restantes}.
   */
  private static final Condition A_FAIRE_AGENT =
      NOTIFICATION.ID.in(
          DSL.select(DSL.field(DSL.name("fn_notifications_a_faire"), Long.class))
              .from(DSL.table("fn_notifications_a_faire()")));

  /** Messages qui demandent de payer les frais, puis les droits, puis de compléter. */
  private static final List<String> MODELES_FRAIS =
      List.of(
          "DEMANDE_DEPOSEE", "REFERENCE_EXPIRE_BIENTOT", "PAIEMENT_COMPLEMENT", "PAIEMENT_REJETE");

  private static final List<String> MODELES_DROITS =
      List.of(
          "DECISION_DROITS",
          "RAPPEL_PAIEMENT_DROITS",
          "REFERENCE_EXPIRE_BIENTOT",
          "PAIEMENT_COMPLEMENT",
          "PAIEMENT_REJETE");

  private static final List<String> MODELES_COMPLEMENT =
      List.of("COMPLEMENT_DEMANDE", "COMPLEMENT_RELANCE");

  /**
   * Action encore attendue de l'usager, portée par une seule notification : la plus récente qui la
   * demande pour ce dossier (un rappel remplace le message précédent, qui devient un historique).
   */
  private static Condition derniere(Set<Long> demandes, List<String> modeles) {
    if (demandes.isEmpty()) {
      return DSL.falseCondition();
    }
    var n = NOTIFICATION.as("recente");
    return NOTIFICATION.ID.in(
        DSL.select(DSL.max(n.ID))
            .from(n)
            .where(n.CANAL.eq(CanalNotification.interne))
            .and(n.MODELE.in(modeles))
            .and(n.DEMANDE_ID.eq(DSL.any(demandes.toArray(Long[]::new))))
            .groupBy(n.DEMANDE_ID));
  }

  /** Organisation toujours refusée : la corriger reste à faire (dernier refus seulement). */
  private static Condition organisationACorriger() {
    var n = NOTIFICATION.as("refus");
    return NOTIFICATION.ID.in(
        DSL.select(DSL.max(n.ID))
            .from(n)
            .join(ORGANISATION)
            .on(
                DSL.condition(
                    "{0} = ({1} ->> 'organisation_id')::bigint", ORGANISATION.ID, n.CONTENU))
            .where(n.CANAL.eq(CanalNotification.interne))
            .and(n.MODELE.eq("ORGANISATION_REFUSEE"))
            .and(ORGANISATION.STATUT_VERIFICATION.cast(String.class).eq("refusee"))
            .and(ORGANISATION.DELETED_AT.isNull())
            .groupBy(ORGANISATION.ID));
  }

  /** Action attendue de l'usager ({@code payer-frais}…), ou {@code null}. */
  private static Field<String> action(Demandes.ActionsDemandeur a) {
    return DSL.when(derniere(a.fraisAPayer(), MODELES_FRAIS), DSL.inline("payer-frais"))
        .when(derniere(a.droitsAPayer(), MODELES_DROITS), DSL.inline("payer-droits"))
        .when(derniere(a.aCompleter(), MODELES_COMPLEMENT), DSL.inline("completer"))
        .when(organisationACorriger(), DSL.inline("corriger-organisation"))
        .as("action");
  }

  /** La notification attend encore une action de son destinataire (agent ou usager). */
  private static Condition aFaire(Demandes.ActionsDemandeur a) {
    return DSL.or(
        A_FAIRE_AGENT,
        derniere(a.fraisAPayer(), MODELES_FRAIS),
        derniere(a.droitsAPayer(), MODELES_DROITS),
        derniere(a.aCompleter(), MODELES_COMPLEMENT),
        organisationACorriger());
  }

  /**
   * Notifications de l'application du destinataire connecté (la RLS ne montre que les siennes), des
   * plus récentes aux plus anciennes, dans la vue demandée.
   */
  public PageResultat<NotificationInterne> lister(
      Pagination pagination,
      VueNotifications vue,
      Demandes.ActionsDemandeur actions,
      CompteursNotifications compteurs) {
    Condition condition =
        switch (vue) {
          case TOUTES -> INTERNE;
          case A_FAIRE -> INTERNE.and(aFaire(actions));
          case INFORMATION -> INTERNE.and(DSL.not(aFaire(actions)));
        };
    // Total déjà compté en un seul passage : l'état réel n'est pas recalculé pour tout
    // l'historique.
    long total =
        switch (vue) {
          case TOUTES -> compteurs.toutes();
          case A_FAIRE -> compteurs.lignesAFaire();
          case INFORMATION -> compteurs.informations();
        };
    Field<String> action = action(actions);
    List<NotificationInterne> elements =
        dsl.select(
                NOTIFICATION.ID,
                NOTIFICATION.MODELE,
                NOTIFICATION.CONTENU,
                NOTIFICATION.DEMANDE_ID,
                DEMANDE.NUMERO,
                NOTIFICATION.CREATED_AT,
                NOTIFICATION.LUE_LE,
                action,
                ACTIONS_RESTANTES,
                DEMANDEUR)
            .from(NOTIFICATION)
            .leftJoin(DEMANDE)
            .on(DEMANDE.ID.eq(NOTIFICATION.DEMANDE_ID))
            .leftJoin(UTILISATEUR)
            .on(UTILISATEUR.ID.eq(DEMANDE.DEMANDEUR_ID))
            .where(condition)
            .orderBy(NOTIFICATION.CREATED_AT.desc(), NOTIFICATION.ID.desc())
            .limit(pagination.taille())
            .offset(pagination.decalage())
            .fetch(
                r ->
                    new NotificationInterne(
                        r.get(NOTIFICATION.ID),
                        r.get(NOTIFICATION.MODELE),
                        contenu(r.get(NOTIFICATION.CONTENU)),
                        r.get(NOTIFICATION.DEMANDE_ID),
                        r.get(DEMANDE.NUMERO),
                        r.get(NOTIFICATION.CREATED_AT),
                        r.get(NOTIFICATION.LUE_LE),
                        r.get(action),
                        r.get(ACTIONS_RESTANTES) == null
                            ? null
                            : Arrays.asList(r.get(ACTIONS_RESTANTES)),
                        r.get(DEMANDEUR)));
    return new PageResultat<>(elements, pagination.page(), pagination.taille(), total);
  }

  /**
   * Compteurs du destinataire connecté, en un seul passage sur ses notifications. La pastille de la
   * cloche compte une action par dossier chez l'usager (dossiers de {@code actions}, d'où qu'ils
   * viennent : aucune notification n'est nécessaire) et une par notification chez l'agent ; la
   * notification ne sert qu'à porter le bouton et à classer la liste.
   */
  public CompteursNotifications compteurs(Demandes.ActionsDemandeur actions) {
    var t =
        dsl.select(
                DSL.field(NOTIFICATION.LUE_LE.isNull()).as("nl"),
                DSL.field(DSL.coalesce(DSL.field(A_FAIRE_AGENT), false)).as("ag"),
                DSL.field(DSL.coalesce(DSL.field(organisationACorriger()), false)).as("og"),
                DSL.field(
                        DSL.coalesce(
                            DSL.field(
                                DSL.or(
                                    derniere(actions.fraisAPayer(), MODELES_FRAIS),
                                    derniere(actions.droitsAPayer(), MODELES_DROITS),
                                    derniere(actions.aCompleter(), MODELES_COMPLEMENT))),
                            false))
                    .as("dm"))
            .from(NOTIFICATION)
            .where(INTERNE)
            .asTable("t");
    Condition nl = DSL.condition(t.field("nl", Boolean.class));
    Condition ag = DSL.condition(t.field("ag", Boolean.class));
    Condition og = DSL.condition(t.field("og", Boolean.class));
    Condition dm = DSL.condition(t.field("dm", Boolean.class));
    Condition ligneAFaire = ag.or(og).or(dm);
    var r =
        dsl.select(
                DSL.count(),
                DSL.count().filterWhere(nl),
                DSL.count().filterWhere(ag.or(og)),
                DSL.count().filterWhere(ligneAFaire),
                DSL.count().filterWhere(nl.and(DSL.not(ligneAFaire))))
            .from(t)
            .fetchOne();
    long dossiers =
        (long) actions.fraisAPayer().size()
            + actions.droitsAPayer().size()
            + actions.aCompleter().size();
    long toutes = r.value1();
    long lignesAFaire = r.value4();
    return new CompteursNotifications(
        toutes, r.value3() + dossiers, r.value2(), r.value5(), lignesAFaire, toutes - lignesAFaire);
  }

  /** Nombre de notifications non lues du destinataire connecté. */
  public long nonLues() {
    return dsl.fetchCount(NOTIFICATION, INTERNE.and(NOTIFICATION.LUE_LE.isNull()));
  }

  /** Marque comme lue une notification du destinataire connecté ; faux si elle n'existe pas. */
  public boolean marquerLue(long id, Instant maintenant) {
    int lignes =
        dsl.update(NOTIFICATION)
            .set(
                NOTIFICATION.LUE_LE,
                DSL.coalesce(NOTIFICATION.LUE_LE, DSL.val(maintenant, NOTIFICATION.LUE_LE)))
            .where(NOTIFICATION.ID.eq(id).and(NOTIFICATION.CANAL.eq(CanalNotification.interne)))
            .execute();
    return lignes == 1;
  }

  /** Marque comme lues toutes les notifications du destinataire connecté ; renvoie leur nombre. */
  public int marquerToutesLues(Instant maintenant) {
    return dsl.update(NOTIFICATION)
        .set(NOTIFICATION.LUE_LE, maintenant)
        .where(NOTIFICATION.CANAL.eq(CanalNotification.interne).and(NOTIFICATION.LUE_LE.isNull()))
        .execute();
  }

  /**
   * Alerte J-2 des références de paiement proches de l'expiration (une seule par paiement) ;
   * renvoie le nombre d'alertes écrites.
   */
  public int alerterReferencesExpirantes() {
    return dsl.resultQuery("SELECT fn_alerter_references_expirantes()").fetchOne(0, Integer.class);
  }

  /**
   * Compléments de paiement non rapprochés à l'échéance (V67), une notification par échéance aux
   * agents qui encaissent ; renvoie le nombre de compléments signalés.
   */
  public int alerterComplementsEchus() {
    return dsl.resultQuery("SELECT fn_alerter_complements_echus()").fetchOne(0, Integer.class);
  }

  private static NotificationAEnvoyer versNotification(Record r) {
    return new NotificationAEnvoyer(
        r.get("id", Long.class),
        r.get("canal", String.class),
        r.get("modele", String.class),
        contenu(r.get("contenu", JSONB.class)),
        r.get("tentative", Integer.class),
        r.get("email", String.class),
        r.get("telephone", String.class),
        r.get("langue", String.class),
        r.get("prenom", String.class),
        r.get("demande_id", Long.class),
        r.get("numero_demande", String.class));
  }

  static Map<String, Object> contenu(JSONB json) {
    if (json == null || json.data() == null) {
      return Map.of();
    }
    Map<String, Object> valeurs = JSON.readValue(json.data(), CARTE);
    Map<String, Object> sansNull = new LinkedHashMap<>();
    valeurs.forEach(
        (cle, valeur) -> {
          if (valeur != null) {
            sansNull.put(cle, valeur);
          }
        });
    return sansNull;
  }
}
