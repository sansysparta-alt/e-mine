-- e-mine · V67 — « À vérifier » : le Responsable fiscal prévenu de ce que V66 ne couvrait pas
-- (lot N1, US-07.8, documents du responsable du 30/11/2026).
--
-- V66 et les migrations antérieures sont appliquées : elles ne se modifient plus (L-22). V66
-- prévient le Responsable fiscal (droit ENCAISSER, `notification_abonne`) de chaque paiement passé
-- « à vérifier ». Deux familles d'éléments de l'écran « À vérifier » (EcartRepository.file) ne
-- changent le statut d'aucun paiement et restaient donc sans notification :
--   1. Lignes de relevé à décider sans paiement passé « à vérifier » : référence inconnue (aucun
--      paiement), double virement (paiement déjà payé ou déjà « à vérifier » : second écart), virement
--      tardif (référence expirée, annulée, rejetée ou en attente de complément), retour bancaire
--      (débit). Les lignes « inférieur » et « supérieur » font passer leur paiement « à vérifier »
--      dans le même rapprochement (V30) : V66 les signale déjà, une par paiement ; elles sont
--      exclues ici (aucun doublon). UN récapitulatif par relevé importé, avec le nombre de lignes,
--      jamais une notification par ligne.
--   2. Complément de paiement non rapproché à l'échéance (US-04.12) : une notification par échéance,
--      écrite par la tâche horaire existante (alerte des références, TacheEnvoiNotifications).
-- Même mécanique que V66 : destinataires par `notification_abonne` (droit ENCAISSER), agents
-- internes actifs, jamais l'auteur de l'action, application et e-mail sans SMS (réglables sur
-- l'écran des canaux), lien vers « À vérifier », « À faire » puis « Traité » selon l'état réel.
-- Aucune décision automatique : on prévient, rien d'autre.

-- 1. Événements, rangés juste après « Paiement à vérifier », avant les remboursements -------------
ALTER TABLE notification_evenement DISABLE TRIGGER USER;
UPDATE notification_evenement
   SET ordre = ordre + 2
 WHERE destinataire = 'agent'
   AND ordre > (SELECT ordre FROM notification_evenement WHERE modele = 'PAIEMENT_A_CONTROLER');
ALTER TABLE notification_evenement ENABLE TRIGGER USER;

INSERT INTO notification_evenement (modele, libelle_fr, libelle_en, sms, email, interne,
                                    destinataire, ordre)
SELECT 'RELEVE_A_DECIDER', 'Relevé importé : lignes à décider',
       'Bank statement imported: lines to decide', false, true, true, 'agent', e.ordre + 1
  FROM notification_evenement e WHERE e.modele = 'PAIEMENT_A_CONTROLER'
UNION ALL
SELECT 'COMPLEMENT_ECHU', 'Complément de paiement non rapproché à l''échéance',
       'Payment top-up not matched by the due date', false, true, true, 'agent', e.ordre + 2
  FROM notification_evenement e WHERE e.modele = 'PAIEMENT_A_CONTROLER';

-- Mêmes destinataires que le paiement à vérifier : ceux qui encaissent et rapprochent.
INSERT INTO notification_abonne (modele, permission, profil_id)
VALUES ('RELEVE_A_DECIDER', 'ENCAISSER', NULL), ('COMPLEMENT_ECHU', 'ENCAISSER', NULL);

-- Recherche du récapitulatif d'un relevé (un seul par relevé).
CREATE INDEX ix_notification_releve_a_decider ON notification ((contenu ->> 'releve_id'))
  WHERE modele = 'RELEVE_A_DECIDER';

-- 2. Décisions possibles sur une ligne dont le paiement n'attend pas de décision -----------------
-- Reprise de RegleEcarts.pourLigne(nature, false, false), seule règle (côté API) : la notification
-- n'annonce que ces décisions. NotificationsAVerifierTest vérifie que les deux disent la même chose
-- pour chaque nature.
CREATE FUNCTION fn_decisions_ligne_releve(p_nature text) RETURNS text[]
LANGUAGE sql IMMUTABLE AS
$$
  SELECT CASE p_nature
           WHEN 'superieur' THEN ARRAY['CLASSER']
           WHEN 'inferieur' THEN ARRAY['CLASSER']
           WHEN 'inconnue'  THEN ARRAY['ASSOCIER', 'CLASSER']
           WHEN 'tardif'    THEN ARRAY['ASSOCIER', 'REMBOURSER', 'CLASSER']
           WHEN 'doublon'   THEN ARRAY['REMBOURSER', 'CLASSER']
           WHEN 'retour'    THEN ARRAY['CLASSER']
           ELSE '{}'::text[]
         END
$$;

-- Ligne du récapitulatif : à décider (écart ou inconnue non traitée, comme LIGNE_A_VERIFIER), hors
-- montant inférieur ou supérieur (signalés par paiement, V66).
CREATE FUNCTION fn_ligne_releve_recapitulee(p_statut statut_ligne_releve, p_decision text,
                                            p_nature text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS
$$
  SELECT p_statut IN ('ecart', 'inconnue') AND p_decision IS NULL
         AND p_nature IS DISTINCT FROM 'inferieur' AND p_nature IS DISTINCT FROM 'superieur'
$$;

-- 3. Récapitulatif d'un relevé importé ---------------------------------------------------------------
-- Appelé par l'API juste après le rapprochement (ServiceReleves.importer), dans sa transaction :
-- l'auteur de l'import n'est pas prévenu. Rien si aucune ligne n'est à décider, ou si le relevé a
-- déjà son récapitulatif. Contenu : nombre de lignes, banque et date du relevé, et la variante qui
-- n'annonce que les décisions possibles (réunion de celles des lignes) : associer et rembourser
-- tous deux possibles = texte par défaut ; sinon `associer`, `rembourser` ou `classer` seul.
-- « Associer » n'est annoncé que si un virement en cours du même montant existe à l'import pour
-- l'une des lignes (même condition que EcartRepository.associables) ; le texte ne le promet pas
-- pour autant (« s'il y en a un »), ce virement pouvant aboutir ou expirer entre-temps. La mention
-- des paiements au montant différent signalés à part (V66) n'est ajoutée (`mentions`) que si le
-- relevé en contient.
CREATE FUNCTION fn_notifier_releve_a_decider(p_releve bigint) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  r           releve_bancaire%ROWTYPE;
  v_nombre    integer;
  v_decisions text[];
  v_variante  text;
  v_mentions  jsonb;
BEGIN
  SELECT * INTO r FROM releve_bancaire WHERE id = p_releve;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM notification x
                           WHERE x.modele = 'RELEVE_A_DECIDER'
                             AND x.contenu ->> 'releve_id' = p_releve::text) THEN
    RETURN 0;
  END IF;
  SELECT count(*) INTO v_nombre FROM ligne_releve l
   WHERE l.releve_id = p_releve AND fn_ligne_releve_recapitulee(l.statut, l.decision, l.nature);
  IF v_nombre = 0 THEN
    RETURN 0;
  END IF;
  SELECT COALESCE(array_agg(DISTINCT d), '{}') INTO v_decisions
    FROM ligne_releve l, unnest(fn_decisions_ligne_releve(l.nature)) AS d
   WHERE l.releve_id = p_releve AND fn_ligne_releve_recapitulee(l.statut, l.decision, l.nature);
  IF NOT EXISTS (
       SELECT 1 FROM ligne_releve l
        WHERE l.releve_id = p_releve
          AND fn_ligne_releve_recapitulee(l.statut, l.decision, l.nature)
          AND 'ASSOCIER' = ANY (fn_decisions_ligne_releve(l.nature))
          AND EXISTS (SELECT 1 FROM paiement v
                       WHERE v.moyen = 'VIREMENT' AND v.statut IN ('initie', 'en_attente')
                         AND v.montant_gnf = l.montant_gnf)) THEN
    v_decisions := array_remove(v_decisions, 'ASSOCIER');
  END IF;
  IF EXISTS (SELECT 1 FROM ligne_releve l
              WHERE l.releve_id = p_releve AND l.nature IN ('inferieur', 'superieur')) THEN
    v_mentions := jsonb_build_array('montantsDifferents');
  END IF;
  v_variante := CASE
                  WHEN 'ASSOCIER' = ANY (v_decisions) AND 'REMBOURSER' = ANY (v_decisions) THEN NULL
                  WHEN 'ASSOCIER' = ANY (v_decisions) THEN 'associer'
                  WHEN 'REMBOURSER' = ANY (v_decisions) THEN 'rembourser'
                  ELSE 'classer'
                END;
  RETURN fn_notifier_abonnes(
           'RELEVE_A_DECIDER', NULL, NULL,
           jsonb_strip_nulls(jsonb_build_object(
             'releve_id', p_releve,
             'nombre', v_nombre,
             'banque', r.banque,
             'dateReleve', r.date_releve,
             'variante', v_variante,
             'mentions', v_mentions,
             'chemin', '/a-verifier')));
END $$;
REVOKE ALL ON FUNCTION fn_notifier_releve_a_decider(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_notifier_releve_a_decider(bigint) TO emine_app;

-- 4. Complément non rapproché à l'échéance -------------------------------------------------------------
-- Même condition que EcartRepository.COMPLEMENT_ECHU : complément attendu, échéance dépassée, aucun
-- paiement complémentaire en cours. Une seule notification par échéance (quel que soit le nombre de
-- passages de la tâche). Seule décision sur le paiement : le rejet motivé (RegleEcarts.pourPaiement),
-- ou attendre le reste, l'échéance étant indicative. « Non rapproché » ne veut pas dire « non
-- versé » : le reste peut figurer sur un relevé, en ligne non décidée (V30 : « tardif » sur la
-- référence initiale, ou sur une référence de complément expirée). Si une ligne de crédit non
-- décidée porte sur ce paiement ou l'un de ses compléments, la variante `ligne` invite à décider
-- d'abord cette ligne et ne propose pas le rejet ; sinon le texte reste prudent (vérifier les lignes
-- de relevé avant de rejeter). Le rapprochement de V30 n'est pas modifié (décision du porteur
-- attendue).
CREATE FUNCTION fn_complement_echu(p_paiement uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT EXISTS (
    SELECT 1 FROM paiement p
     WHERE p.id = p_paiement AND p.statut = 'complement_attendu'
       AND p.complement_echeance < now()
       AND NOT EXISTS (SELECT 1 FROM paiement c
                        WHERE c.complement_de = p.id
                          AND c.statut IN ('initie', 'en_attente', 'a_verifier')))
$$;
REVOKE ALL ON FUNCTION fn_complement_echu(uuid) FROM PUBLIC;

CREATE FUNCTION fn_alerter_complements_echus() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  p record;
  n integer := 0;
BEGIN
  FOR p IN
    SELECT pa.* FROM paiement pa
     WHERE pa.statut = 'complement_attendu'
       AND pa.complement_echeance < now()
       AND fn_complement_echu(pa.id)
       AND NOT EXISTS (SELECT 1 FROM notification x
                        WHERE x.paiement_id = pa.id AND x.modele = 'COMPLEMENT_ECHU'
                          AND (x.contenu ->> 'echeance_le')::timestamptz = pa.complement_echeance)
     ORDER BY pa.complement_echeance, pa.id
     FOR UPDATE SKIP LOCKED
  LOOP
    PERFORM fn_notifier_abonnes(
              'COMPLEMENT_ECHU', p.demande_id, p.id,
              COALESCE(fn_contenu_agent(p.demande_id), '{}')
                || jsonb_build_object(
                     'reference', p.reference,
                     'montant_gnf', p.montant_gnf,
                     'montant_recu_gnf', p.montant_recu_gnf,
                     'reste_gnf', p.montant_gnf - p.montant_recu_gnf,
                     'echeance', to_char(p.complement_echeance AT TIME ZONE 'Africa/Conakry',
                                         'DD/MM/YYYY'),
                     'echeance_le', p.complement_echeance,
                     'chemin', '/a-verifier')
                || CASE WHEN EXISTS (
                          SELECT 1 FROM ligne_releve l
                           WHERE l.sens = 'C' AND l.decision IS NULL
                             AND l.statut IN ('ecart', 'inconnue')
                             AND (l.paiement_id = p.id
                                  OR l.paiement_id IN (SELECT c.id FROM paiement c
                                                        WHERE c.complement_de = p.id)))
                        THEN jsonb_build_object('variante', 'ligne')
                        ELSE '{}'::jsonb END);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fn_alerter_complements_echus() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_alerter_complements_echus() TO emine_app;

-- 5. État réel (L-25) ----------------------------------------------------------------------------------
-- Relevé : « À faire » tant qu'une ligne du récapitulatif n'est pas décidée ; complément échu :
-- tant que le complément reste attendu et échu sans paiement en cours. Le reste de la fonction est
-- repris de V66.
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
