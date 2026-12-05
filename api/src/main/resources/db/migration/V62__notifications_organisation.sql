-- e-mine · V62 — Notifications de l'organisation (US-01.10, suite d'US-01.9 ; recette de B1, 04/12/2026).
--
-- Même mécanique que US-07.8 (événements paramétrables, notification écrite en base, rédigée en FR
-- et EN, e-mail en historique), sans toucher aux files « À traiter » des dossiers :
--   * l'investisseur est prévenu (application et e-mail, pas de SMS) quand la CPDM vérifie ou
--     refuse son organisation, avec le motif du refus ;
--   * les agents de la CPDM (cloche seulement) sont prévenus quand une organisation passe à
--     « à vérifier » : déclaration, modification, pièce ajoutée ou retirée, nouvelle demande après
--     un refus. Jamais l'auteur de l'action, une fois par organisation et par transaction.
--   * la notification d'un agent se lit dans l'état réel (L-25) : « Traité » dès que l'organisation
--     est décidée (fn_actions_restantes).
-- Le contenu porte `organisation_id`, `raison_sociale`, `chemin` (écran que la notification ouvre :
-- /organisation pour l'investisseur, /organisations/<id> pour la CPDM) et `motif` pour un refus.
-- Aucune décision automatique : on prévient, rien d'autre.

-- 1. Événements ------------------------------------------------------------------------------------
INSERT INTO notification_evenement (modele, libelle_fr, libelle_en, sms, email, interne,
                                    destinataire, ordre) VALUES
  ('ORGANISATION_VERIFIEE', 'Organisation vérifiée par la CPDM',
   'Organisation verified by the CPDM', false, true, true, 'demandeur', 130),
  ('ORGANISATION_REFUSEE', 'Organisation refusée par la CPDM',
   'Organisation refused by the CPDM', false, true, true, 'demandeur', 131),
  ('ORGANISATION_A_VERIFIER', 'Organisation à vérifier',
   'Organisation to check', false, false, true, 'agent', 1000);

-- 2. Qui est prévenu --------------------------------------------------------------------------------
-- Agents de la CPDM (guichet unique) actifs avec le droit d'instruire, sauf l'auteur de l'action et
-- ceux déjà prévenus pour cette organisation dans la même transaction.
CREATE FUNCTION fn_notifier_cpdm_organisation(p_organisation bigint, p_raison text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v_agent bigint;
  n       integer := 0;
BEGIN
  FOR v_agent IN
    SELECT u.id FROM utilisateur u JOIN profil p ON p.id = u.profil_id
     WHERE p.code = 'GUICHET' AND p.est_interne
       AND u.statut = 'actif' AND u.deleted_at IS NULL
       AND fn_profil_a_permission(p.id, 'INSTRUIRE')
       AND u.id IS DISTINCT FROM fn_current_user_id()
       AND NOT EXISTS (SELECT 1 FROM notification x
                        WHERE x.destinataire_id = u.id AND x.modele = 'ORGANISATION_A_VERIFIER'
                          AND x.created_at = now()
                          AND x.contenu ->> 'organisation_id' = p_organisation::text)
     ORDER BY u.id
  LOOP
    PERFORM fn_notifier(v_agent, 'ORGANISATION_A_VERIFIER', NULL, NULL,
                        jsonb_build_object('organisation_id', p_organisation,
                                           'raison_sociale', p_raison,
                                           'chemin', '/organisations/' || p_organisation));
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fn_notifier_cpdm_organisation(bigint, text) FROM PUBLIC;

-- Membres externes actifs de l'organisation : ceux qui l'ont déclarée et ceux qui la partagent.
CREATE FUNCTION fn_notifier_membres_organisation(p_organisation bigint, p_modele text,
                                                 p_contenu jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v_membre bigint;
  n        integer := 0;
BEGIN
  FOR v_membre IN
    SELECT u.id FROM utilisateur u JOIN profil p ON p.id = u.profil_id
     WHERE u.organisation_id = p_organisation AND NOT p.est_interne
       AND u.statut = 'actif' AND u.deleted_at IS NULL
     ORDER BY u.id
  LOOP
    PERFORM fn_notifier(v_membre, p_modele, NULL, NULL, p_contenu);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fn_notifier_membres_organisation(bigint, text, jsonb) FROM PUBLIC;

-- 3. Quand ------------------------------------------------------------------------------------------
-- Après l'écriture de l'organisation : une organisation nouvelle, ou dont l'état de vérification
-- change. Une modification qui laisse l'organisation « à vérifier » ne prévient pas deux fois.
CREATE FUNCTION fn_organisation_notifier() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v_contenu jsonb := jsonb_build_object('organisation_id', NEW.id,
                                        'raison_sociale', NEW.raison_sociale,
                                        'chemin', '/organisation');
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Toute organisation nouvelle est « à vérifier » (V61).
    PERFORM fn_notifier_cpdm_organisation(NEW.id, NEW.raison_sociale);
    RETURN NULL;
  END IF;
  IF NEW.statut_verification IS NOT DISTINCT FROM OLD.statut_verification THEN
    RETURN NULL;
  END IF;
  IF NEW.statut_verification = 'verifiee' THEN
    PERFORM fn_notifier_membres_organisation(NEW.id, 'ORGANISATION_VERIFIEE', v_contenu);
  ELSIF NEW.statut_verification = 'refusee' THEN
    PERFORM fn_notifier_membres_organisation(
              NEW.id, 'ORGANISATION_REFUSEE',
              v_contenu || jsonb_build_object('motif', NEW.motif_refus));
  ELSIF NEW.statut_verification = 'a_verifier' THEN
    PERFORM fn_notifier_cpdm_organisation(NEW.id, NEW.raison_sociale);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION fn_organisation_notifier() FROM PUBLIC;
CREATE TRIGGER trg_organisation_notifier AFTER INSERT OR UPDATE ON organisation
  FOR EACH ROW EXECUTE FUNCTION fn_organisation_notifier();

-- 4. État réel d'une notification d'agent -----------------------------------------------------------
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
