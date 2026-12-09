-- e-mine · V71 — Virement déclaré : le Responsable fiscal est prévenu sans attendre (US-07.9,
-- décision du porteur du 09/12/2026).
--
-- V70 et les migrations antérieures sont appliquées : elles ne se modifient plus (L-22). Dès qu'un
-- demandeur déclare son virement (paiement par virement « en attente », « en vérification » côté
-- payeur), ceux qui encaissent et rapprochent (droit ENCAISSER, `notification_abonne`) savent qu'un
-- relevé bancaire est à importer. Pas de signal de retard à 24 h (décision du porteur).
--
-- Notification GROUPÉE (jamais une par virement) : une seule notification ouverte par destinataire,
-- dont le compteur est tenu à jour à chaque déclaration, rapprochement, rejet ou expiration
-- (`nombre`, `dateDepuis` = déclaration du plus ancien virement qui attend). Elle passe en
-- « Traité » (état réel, L-25) et se referme quand plus aucun virement n'attend ; une nouvelle
-- déclaration en ouvre alors une autre. Application et e-mail (l'e-mail à l'ouverture seulement),
-- sans SMS, réglables sur l'écran des canaux. Jamais l'auteur de l'action. Lien vers l'import du
-- relevé (`/releves`). Aucune décision automatique : on prévient, rien d'autre.
--
-- Hors dossier comme RELEVE_A_DECIDER (V67) : `fn_groupe_du_modele` ne lui donne pas de file ; la
-- cloche (« À faire ») la lit par `fn_actions_restantes`, `fn_notifications_a_faire` et
-- `fn_notifications_a_faire_hors_dossier`, reprises ici avec le nouveau modèle.

-- 1. Événement, rangé juste avant « Paiement à vérifier » ----------------------------------------------
-- Ordre de l'écran des canaux (figé par trigger, V54) : reprise ponctuelle comme V66 et V67.
ALTER TABLE notification_evenement DISABLE TRIGGER USER;
UPDATE notification_evenement
   SET ordre = ordre + 1
 WHERE destinataire = 'agent'
   AND ordre >= (SELECT ordre FROM notification_evenement WHERE modele = 'PAIEMENT_A_CONTROLER');
ALTER TABLE notification_evenement ENABLE TRIGGER USER;

INSERT INTO notification_evenement (modele, libelle_fr, libelle_en, sms, email, interne,
                                    destinataire, ordre)
SELECT 'VIREMENTS_A_RAPPROCHER', 'Virement déclaré : relevé bancaire à importer',
       'Transfer declared: bank statement to import', false, true, true, 'agent', e.ordre - 1
  FROM notification_evenement e WHERE e.modele = 'PAIEMENT_A_CONTROLER';

-- Mêmes destinataires que le paiement à vérifier : ceux qui encaissent et rapprochent.
INSERT INTO notification_abonne (modele, permission, profil_id)
VALUES ('VIREMENTS_A_RAPPROCHER', 'ENCAISSER', NULL);

-- Recherche de la notification ouverte d'un destinataire.
CREATE INDEX ix_notification_virements_a_rapprocher ON notification (destinataire_id)
  WHERE modele = 'VIREMENTS_A_RAPPROCHER' AND canal = 'interne';

-- 2. Tenue à jour de la notification groupée --------------------------------------------------------------
-- Tant qu'un virement déclaré attend, chaque destinataire a UNE notification ouverte (créée s'il n'en
-- a pas, jamais pour l'auteur de l'action) dont le compteur est à jour, et qui redevient « non lue »
-- quand il augmente (sauf pour l'auteur). Plus aucun virement : elles se referment. Idempotente : le
-- trigger l'appelle à la fin de la transaction (voir plus bas). Un verrou de transaction évite deux
-- notifications ouvertes pour un destinataire si deux déclarations arrivent ensemble.
CREATE FUNCTION fn_actualiser_virements_a_rapprocher() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v_nombre  integer;
  v_depuis  timestamptz;
  v_contenu jsonb;
  v_agent   bigint;
  n         integer := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('VIREMENTS_A_RAPPROCHER'));
  SELECT count(*), min(COALESCE(p.virement_declare_le, p.updated_at)) INTO v_nombre, v_depuis
    FROM paiement p WHERE p.moyen = 'VIREMENT' AND p.statut = 'en_attente';

  IF v_nombre = 0 THEN
    -- Plus rien n'attend : « Traité », et la notification se referme.
    UPDATE notification x
       SET contenu = x.contenu || jsonb_build_object('ferme', true, 'variante', 'traite',
                                                     'nombre', 0)
     WHERE x.modele = 'VIREMENTS_A_RAPPROCHER' AND x.canal = 'interne'
       AND COALESCE(x.contenu ->> 'ferme', 'false') <> 'true';
    RETURN 0;
  END IF;

  v_contenu := jsonb_build_object('nombre', v_nombre, 'dateDepuis', v_depuis,
                                  'chemin', '/releves');
  -- Compteur des notifications ouvertes ; « non lue » de nouveau quand il augmente, sauf pour
  -- l'auteur de l'action.
  UPDATE notification x
     SET lue_le = CASE WHEN x.destinataire_id IS DISTINCT FROM fn_current_user_id()
                            AND v_nombre > COALESCE((x.contenu ->> 'nombre')::integer, 0)
                       THEN NULL ELSE x.lue_le END,
         contenu = x.contenu || v_contenu
   WHERE x.modele = 'VIREMENTS_A_RAPPROCHER' AND x.canal = 'interne'
     AND COALESCE(x.contenu ->> 'ferme', 'false') <> 'true';

  FOR v_agent IN
    SELECT u.id FROM utilisateur u JOIN profil pr ON pr.id = u.profil_id
     WHERE pr.est_interne AND u.statut = 'actif' AND u.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM notification_abonne a
                    WHERE a.modele = 'VIREMENTS_A_RAPPROCHER'
                      AND (a.profil_id = pr.id
                           OR (a.permission IS NOT NULL
                               AND fn_profil_a_permission(pr.id, a.permission))))
       AND u.id IS DISTINCT FROM fn_current_user_id()
       AND NOT EXISTS (SELECT 1 FROM notification x
                        WHERE x.destinataire_id = u.id AND x.canal = 'interne'
                          AND x.modele = 'VIREMENTS_A_RAPPROCHER'
                          AND COALESCE(x.contenu ->> 'ferme', 'false') <> 'true')
     ORDER BY u.id
  LOOP
    PERFORM fn_notifier(v_agent, 'VIREMENTS_A_RAPPROCHER', NULL, NULL, v_contenu);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fn_actualiser_virements_a_rapprocher() FROM PUBLIC;

-- Un virement entre dans « en attente » (déclaration) ou en sort (rapproché, à vérifier, rejeté,
-- expiré) : par tout chemin, le trigger est posé sur le statut du paiement lui-même. Il est différé
-- à la fin de la transaction : le rapprochement d'un relevé fait passer un virement « en attente »
-- puis « payé » dans la même transaction (V30), ce qui ne doit rien annoncer.
CREATE FUNCTION fn_virement_en_attente_agents() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
BEGIN
  PERFORM fn_actualiser_virements_a_rapprocher();
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION fn_virement_en_attente_agents() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER trg_virement_en_attente_insert AFTER INSERT ON paiement
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.moyen = 'VIREMENT' AND NEW.statut = 'en_attente')
  EXECUTE FUNCTION fn_virement_en_attente_agents();
CREATE CONSTRAINT TRIGGER trg_virement_en_attente_statut AFTER UPDATE OF statut ON paiement
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.moyen = 'VIREMENT' AND OLD.statut IS DISTINCT FROM NEW.statut
                     AND (NEW.statut = 'en_attente' OR OLD.statut = 'en_attente'))
  EXECUTE FUNCTION fn_virement_en_attente_agents();

-- 3. État réel (L-25) et cloche « À faire » ----------------------------------------------------------------
-- « À faire » tant que la notification est ouverte et qu'un virement déclaré attend ; « Traité »
-- sinon. Le reste de la fonction est repris de V69 sans changement.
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
  -- Virements à rapprocher (V71) : encore à faire tant que la notification est ouverte et qu'un
  -- virement déclaré attend un relevé.
  IF EXISTS (SELECT 1 FROM notification x
              WHERE x.id = p_notification AND x.destinataire_id = fn_current_user_id()
                AND x.modele = 'VIREMENTS_A_RAPPROCHER') THEN
    RETURN CASE WHEN EXISTS (
                 SELECT 1 FROM notification x
                  WHERE x.id = p_notification
                    AND COALESCE(x.contenu ->> 'ferme', 'false') <> 'true'
                    AND EXISTS (SELECT 1 FROM paiement p
                                 WHERE p.moyen = 'VIREMENT' AND p.statut = 'en_attente'))
                THEN ARRAY['VIREMENTS_A_RAPPROCHER'] ELSE '{}'::text[] END;
  END IF;
  -- Remboursement validé (V69) : l'ordre du Trésor reste à enregistrer tant que le remboursement
  -- n'est pas exécuté.
  IF EXISTS (SELECT 1 FROM notification x
              WHERE x.id = p_notification AND x.destinataire_id = fn_current_user_id()
                AND x.modele = 'REMBOURSEMENT_VALIDE') THEN
    RETURN CASE WHEN EXISTS (
                 SELECT 1 FROM notification x
                   JOIN remboursement r ON r.numero = x.contenu ->> 'numero'
                  WHERE x.id = p_notification AND r.statut = 'valide')
                THEN ARRAY['REMBOURSEMENT_VALIDE'] ELSE '{}'::text[] END;
  END IF;
  -- Relevé importé (V67) : encore à faire tant qu'une de ses lignes récapitulées attend.
  IF EXISTS (SELECT 1 FROM notification x
              WHERE x.id = p_notification AND x.destinataire_id = fn_current_user_id()
                AND x.modele = 'RELEVE_A_DECIDER') THEN
    RETURN CASE WHEN EXISTS (
                 SELECT 1 FROM notification x
                   JOIN ligne_releve l ON l.releve_id = (x.contenu ->> 'releve_id')::bigint
                  WHERE x.id = p_notification
                    AND fn_ligne_releve_recapitulee(l.statut, l.decision, l.nature))
                THEN ARRAY['RELEVE_A_DECIDER'] ELSE '{}'::text[] END;
  END IF;
  -- Complément échu (V67) : encore à faire tant qu'il reste attendu, échu, sans paiement en cours.
  IF EXISTS (SELECT 1 FROM notification x
              WHERE x.id = p_notification AND x.destinataire_id = fn_current_user_id()
                AND x.modele = 'COMPLEMENT_ECHU') THEN
    RETURN CASE WHEN EXISTS (
                 SELECT 1 FROM notification x
                  WHERE x.id = p_notification AND fn_complement_echu(x.paiement_id))
                THEN ARRAY['COMPLEMENT_ECHU'] ELSE '{}'::text[] END;
  END IF;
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

CREATE OR REPLACE FUNCTION fn_notifications_a_faire() RETURNS SETOF bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  WITH candidates AS MATERIALIZED (
    SELECT x.id
      FROM notification x
     WHERE x.destinataire_id = fn_current_user_id() AND x.canal = 'interne'
       AND x.modele NOT IN ('NOUVELLE_DEMANDE', 'REMBOURSEMENT_REFUSE')
       AND x.modele IN (SELECT e.modele FROM notification_evenement e WHERE e.destinataire = 'agent')
       AND CASE
             WHEN x.modele = 'PAIEMENT_A_CONTROLER' THEN
               EXISTS (SELECT 1 FROM paiement p WHERE p.id = x.paiement_id AND p.statut = 'a_verifier')
             WHEN x.modele IN ('VIREMENTS_A_RAPPROCHER', 'RELEVE_A_DECIDER', 'COMPLEMENT_ECHU',
                               'ORGANISATION_A_VERIFIER', 'REMBOURSEMENT_VALIDE') THEN true
             ELSE EXISTS (SELECT 1 FROM demande_file df
                           WHERE df.demande_id = x.demande_id AND df.sortie_le IS NULL)
           END
  )
  SELECT c.id FROM candidates c WHERE cardinality(fn_actions_restantes(c.id)) > 0
$$;
REVOKE ALL ON FUNCTION fn_notifications_a_faire() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_notifications_a_faire() TO emine_app;

CREATE OR REPLACE FUNCTION fn_notifications_a_faire_hors_dossier() RETURNS SETOF bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  WITH candidates AS MATERIALIZED (
    SELECT x.id
      FROM notification x
     WHERE x.destinataire_id = fn_current_user_id() AND x.canal = 'interne'
       AND x.modele IN ('PAIEMENT_A_CONTROLER', 'VIREMENTS_A_RAPPROCHER', 'RELEVE_A_DECIDER',
                        'COMPLEMENT_ECHU', 'ORGANISATION_A_VERIFIER', 'REMBOURSEMENT_VALIDE')
       AND CASE WHEN x.modele = 'PAIEMENT_A_CONTROLER' THEN
                  EXISTS (SELECT 1 FROM paiement p WHERE p.id = x.paiement_id
                                                     AND p.statut = 'a_verifier')
                ELSE true END
  )
  SELECT c.id FROM candidates c WHERE cardinality(fn_actions_restantes(c.id)) > 0
$$;
REVOKE ALL ON FUNCTION fn_notifications_a_faire_hors_dossier() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_notifications_a_faire_hors_dossier() TO emine_app;
