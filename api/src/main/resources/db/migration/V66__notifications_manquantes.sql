-- e-mine · V66 — Notifications manquantes (lot N1, documents du responsable du 30/11/2026 ;
-- US-07.8 pour les agents, US-07.2 pour le demandeur).
--
-- V65 et les migrations antérieures sont appliquées : elles ne se modifient plus (L-22). Même
-- mécanique que US-07.8 (événements paramétrables sur l'écran des canaux, notification écrite en
-- base par fn_notifier, rédigée en FR et EN, outbox existante), pour trois manques :
--   1. Responsable fiscal : prévenu (application et e-mail, pas de SMS) chaque fois qu'un paiement
--      passe « à vérifier », quel que soit le chemin (écart du relevé bancaire, montant notifié
--      par TrésorPay différent, TrésorPay sans réponse, reprise manuelle) : le trigger est posé sur
--      le statut du paiement lui-même. Le payeur garde son propre message (PAIEMENT_A_VERIFIER).
--   2. Ministre : prévenu de chaque dépôt de demande, dans l'application seulement (ni e-mail ni
--      SMS), pour information : aucune action ne lui est demandée à cette étape.
--   3. Demandeur : SMS (simulé, D5) activé par défaut au dépôt, au paiement confirmé, à la décision
--      favorable et au rejet, comme il l'était déjà pour « Décision favorable, droits à payer ».
--
-- Destinataires de 1 et 2 : désignés par un droit ou un profil dans `notification_abonne`
-- (paramètre, aucun identifiant dans le code des fonctions), agents internes actifs, jamais
-- l'auteur de l'action, une notification par passage (même événement, même dossier ou paiement,
-- même transaction : une seule). Aucune décision automatique : on prévient, rien d'autre.

-- 1. Événements des agents -------------------------------------------------------------------------
-- Ordre de l'écran des canaux (figé par trigger, V54) : le dépôt vient juste après l'organisation
-- à vérifier (1000), avant le dossier à examiner ; le paiement à vérifier juste avant les
-- remboursements, avec les autres événements du Responsable fiscal. Reprise ponctuelle de l'ordre
-- des événements d'agent suivants, comme V57.
ALTER TABLE notification_evenement DISABLE TRIGGER USER;
UPDATE notification_evenement
   SET ordre = ordre + CASE WHEN modele IN ('REMBOURSEMENT_VALIDE', 'REMBOURSEMENT_REFUSE')
                            THEN 2 ELSE 1 END
 WHERE destinataire = 'agent' AND ordre >= 1001;
ALTER TABLE notification_evenement ENABLE TRIGGER USER;

INSERT INTO notification_evenement (modele, libelle_fr, libelle_en, sms, email, interne,
                                    destinataire, ordre)
SELECT 'NOUVELLE_DEMANDE', 'Nouvelle demande déposée', 'New request submitted',
       false, false, true, 'agent', 1001
UNION ALL
SELECT 'PAIEMENT_A_CONTROLER', 'Paiement à vérifier : décision attendue',
       'Payment to check: decision expected', false, true, true, 'agent', e.ordre - 1
  FROM notification_evenement e WHERE e.modele = 'REMBOURSEMENT_VALIDE';

-- 2. Destinataires paramétrés ----------------------------------------------------------------------
CREATE TABLE notification_abonne (
  id         smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  modele     text NOT NULL REFERENCES notification_evenement(modele),
  permission text REFERENCES permission(code),
  profil_id  smallint REFERENCES profil(id),
  CONSTRAINT notification_abonne_un_critere CHECK ((permission IS NULL) <> (profil_id IS NULL))
);
COMMENT ON TABLE notification_abonne IS
  'Agents prévenus d''un événement hors file « À traiter » : profils internes qui ont ce droit, '
  'ou ce profil (V66). Les agents actifs du profil sont prévenus, jamais l''auteur de l''action';
CREATE UNIQUE INDEX ux_notification_abonne
  ON notification_abonne (modele, COALESCE(permission, ''), COALESCE(profil_id, 0));
CREATE TRIGGER trg_notification_abonne_audit AFTER INSERT OR UPDATE ON notification_abonne
  FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE TRIGGER trg_notification_abonne_nodelete BEFORE DELETE ON notification_abonne
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
-- Écrite par migration seulement ; l'application et le reporting la lisent.
REVOKE INSERT, UPDATE, DELETE ON notification_abonne FROM emine_app;
GRANT SELECT ON notification_abonne TO emine_readonly;

-- Paiement à vérifier : ceux qui encaissent et rapprochent (écran « À vérifier », droit ENCAISSER).
-- Dépôt : le profil du Ministre (D2, profils du cahier des charges).
INSERT INTO notification_abonne (modele, permission, profil_id)
SELECT 'PAIEMENT_A_CONTROLER', 'ENCAISSER', NULL::smallint
UNION ALL
SELECT 'NOUVELLE_DEMANDE', NULL, p.id FROM profil p WHERE p.code = 'MINISTRE';

-- Prévient les agents abonnés à un événement : internes, actifs, sauf l'auteur de l'action et ceux
-- déjà prévenus du même événement pour le même dossier ou paiement dans la transaction.
CREATE FUNCTION fn_notifier_abonnes(p_modele text, p_demande bigint, p_paiement uuid,
                                    p_contenu jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v_agent bigint;
  n       integer := 0;
BEGIN
  FOR v_agent IN
    SELECT u.id FROM utilisateur u JOIN profil p ON p.id = u.profil_id
     WHERE p.est_interne AND u.statut = 'actif' AND u.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM notification_abonne a
                    WHERE a.modele = p_modele
                      AND (a.profil_id = p.id
                           OR (a.permission IS NOT NULL
                               AND fn_profil_a_permission(p.id, a.permission))))
       AND u.id IS DISTINCT FROM fn_current_user_id()
       AND NOT EXISTS (SELECT 1 FROM notification x
                        WHERE x.destinataire_id = u.id AND x.modele = p_modele
                          AND x.created_at = now()
                          AND x.demande_id IS NOT DISTINCT FROM p_demande
                          AND x.paiement_id IS NOT DISTINCT FROM p_paiement)
     ORDER BY u.id
  LOOP
    PERFORM fn_notifier(v_agent, p_modele, p_demande, p_paiement, p_contenu);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fn_notifier_abonnes(text, bigint, uuid, jsonb) FROM PUBLIC;

-- 3. Paiement à vérifier : chaque passage au statut, par tout chemin (insertion comprise) ---------
-- Contenu : document et sigle du dossier s'il y en a un, référence, montant attendu, montant reçu
-- s'il est connu, et l'écran que la notification ouvre (`chemin`) : « À vérifier », où la décision
-- se prend. `variante` annonce les seules décisions possibles, comme RegleEcarts.pourPaiement et
-- pourLigne : reçu au moins égal à l'attendu = valider ou rejeter (`superieur`) ; reçu partiel =
-- demander le complément ou rejeter (sans variante) ; reçu partiel d'un paiement qui est déjà un
-- complément = rejet seul (`rejetComplement`) ; aucun montant reçu confirmé (TrésorPay sans
-- réponse) = rejet seul (`rejet`).
CREATE FUNCTION fn_paiement_a_verifier_agents() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v_variante text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.statut IS NOT DISTINCT FROM NEW.statut THEN
    RETURN NULL;
  END IF;
  v_variante := CASE WHEN COALESCE(NEW.montant_recu_gnf, 0) <= 0 THEN 'rejet'
                     WHEN NEW.montant_recu_gnf >= NEW.montant_gnf THEN 'superieur'
                     WHEN NEW.complement_de IS NOT NULL THEN 'rejetComplement'
                END;
  PERFORM fn_notifier_abonnes(
            'PAIEMENT_A_CONTROLER', NEW.demande_id, NEW.id,
            COALESCE(fn_contenu_agent(NEW.demande_id), '{}')
              || jsonb_strip_nulls(jsonb_build_object(
                   'reference', NEW.reference,
                   'montant_gnf', NEW.montant_gnf,
                   'montant_recu_gnf', NULLIF(NEW.montant_recu_gnf, 0),
                   'variante', v_variante,
                   'chemin', '/a-verifier')));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION fn_paiement_a_verifier_agents() FROM PUBLIC;
CREATE TRIGGER trg_paiement_a_verifier_agents AFTER INSERT OR UPDATE OF statut ON paiement
  FOR EACH ROW WHEN (NEW.statut = 'a_verifier')
  EXECUTE FUNCTION fn_paiement_a_verifier_agents();

-- 4. Dépôt d'une demande : le Ministre en est informé -----------------------------------------------
CREATE FUNCTION fn_demande_deposee_agents() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
BEGIN
  PERFORM fn_notifier_abonnes('NOUVELLE_DEMANDE', NEW.id, NULL, fn_contenu_agent(NEW.id));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION fn_demande_deposee_agents() FROM PUBLIC;
CREATE TRIGGER trg_demande_deposee_agents AFTER UPDATE OF statut ON demande
  FOR EACH ROW WHEN (OLD.statut = 'brouillon' AND NEW.statut = 'deposee')
  EXECUTE FUNCTION fn_demande_deposee_agents();

-- 5. État réel de la notification du Responsable fiscal (L-25) ---------------------------------------
-- « À faire » tant que le paiement est à vérifier ; « Traité » dès qu'il ne l'est plus (validé,
-- complément demandé, rejeté). Le reste de la fonction est repris de V62.
CREATE OR REPLACE FUNCTION fn_actions_restantes(p_notification bigint) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  n         record;
  v_annonce text[];
  v_reste   text[] := '{}';
  m         text;
  g         text;
BEGIN
  -- Paiement à vérifier (V66) : encore à faire tant que le paiement attend la décision.
  IF EXISTS (SELECT 1 FROM notification x
              WHERE x.id = p_notification AND x.destinataire_id = fn_current_user_id()
                AND x.modele = 'PAIEMENT_A_CONTROLER') THEN
    RETURN CASE WHEN EXISTS (
                 SELECT 1 FROM notification x JOIN paiement p ON p.id = x.paiement_id
                  WHERE x.id = p_notification AND p.statut = 'a_verifier')
                THEN ARRAY['PAIEMENT_A_CONTROLER'] ELSE '{}'::text[] END;
  END IF;
  -- Organisation à vérifier (V62, US-01.10) : encore à faire tant que la CPDM n'a pas décidé ;
  -- « Traité » dès que l'organisation est vérifiée ou refusée (L-25, état réel).
  IF EXISTS (SELECT 1 FROM notification x
              WHERE x.id = p_notification AND x.destinataire_id = fn_current_user_id()
                AND x.modele = 'ORGANISATION_A_VERIFIER') THEN
    RETURN CASE WHEN EXISTS (
                 SELECT 1 FROM notification x
                   JOIN organisation o ON o.id = (x.contenu ->> 'organisation_id')::bigint
                  WHERE x.id = p_notification AND o.statut_verification = 'a_verifier'
                    AND o.deleted_at IS NULL)
                THEN ARRAY['ORGANISATION_A_VERIFIER'] ELSE '{}'::text[] END;
  END IF;
  SELECT x.modele, x.demande_id, x.created_at, x.contenu, u.profil_id INTO n
    FROM notification x
    JOIN utilisateur u ON u.id = x.destinataire_id
    JOIN notification_evenement e ON e.modele = x.modele AND e.destinataire = 'agent'
   WHERE x.id = p_notification AND x.destinataire_id = fn_current_user_id()
     AND x.demande_id IS NOT NULL;
  IF NOT FOUND OR (fn_groupe_du_modele(n.modele) IS NULL AND n.modele <> 'COMPLEMENT_RECU') THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(n.contenu -> 'actions') = 'array' THEN
    SELECT array_agg(a ORDER BY o) INTO v_annonce
      FROM jsonb_array_elements_text(n.contenu -> 'actions') WITH ORDINALITY AS t(a, o);
  ELSE
    v_annonce := ARRAY[n.modele];
    IF jsonb_typeof(n.contenu -> 'autres') = 'array' THEN
      v_annonce := v_annonce || ARRAY(SELECT a FROM jsonb_array_elements_text(n.contenu -> 'autres')
                                        WITH ORDINALITY AS t(a, o) ORDER BY o);
    END IF;
  END IF;
  FOREACH m IN ARRAY COALESCE(v_annonce, '{}') LOOP
    g := fn_groupe_du_modele(m);
    -- Encore à faire : le dossier est toujours dans la file où il était entré (au plus tard au
    -- moment de la notification) ; sans file (complément reçu seul), dans une file du profil.
    IF EXISTS (SELECT 1 FROM demande_file df
                WHERE df.demande_id = n.demande_id AND df.profil_id = n.profil_id
                  AND (g IS NULL OR df.groupe = g)
                  AND df.entree_le <= n.created_at AND df.sortie_le IS NULL) THEN
      v_reste := v_reste || m;
    END IF;
  END LOOP;
  RETURN v_reste;
END $$;
REVOKE ALL ON FUNCTION fn_actions_restantes(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_actions_restantes(bigint) TO emine_app;

-- 6. SMS du demandeur aux étapes clés -----------------------------------------------------------------
-- Défaut de V24 (SMS réservé aux étapes où l'usager agit) étendu au dépôt, au paiement confirmé, à
-- la décision favorable et au rejet. Un réglage du SMS déjà fait par l'administrateur sur l'un de
-- ces événements (modification tracée au journal d'audit, avec son auteur) est respecté : la
-- migration ne change que les événements dont le SMS n'a jamais été réglé à la main. La mise à jour
-- passe par les triggers (contrôle, audit) : elle est tracée, sans auteur (migration).
UPDATE notification_evenement e SET sms = true
 WHERE e.modele IN ('DEMANDE_DEPOSEE', 'PAIEMENT_CONFIRME', 'DECISION_FAVORABLE', 'DEMANDE_REJETEE')
   AND NOT e.sms
   AND NOT EXISTS (SELECT 1 FROM journal_audit j
                    WHERE j.table_nom = 'notification_evenement' AND j.operation = 'U'
                      AND j.utilisateur_id IS NOT NULL AND j.objet_id = e.id::text
                      AND (j.anciennes_valeurs ->> 'sms') IS DISTINCT FROM
                          (j.nouvelles_valeurs ->> 'sms'));
