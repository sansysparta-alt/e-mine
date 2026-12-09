-- e-mine · V69 — La cloche ne compte que les actions à faire (US-07.8, décision du porteur du
-- 09/12/2026).
--
-- Le compteur de l'application se lit dans l'état réel déjà calculé : fn_actions_restantes (L-25).
-- Un seul manque : « Remboursement validé » attend du Responsable fiscal l'enregistrement de l'ordre
-- du Trésor, mais la fonction la rangeait « pour information » (NULL). Elle est « À faire » tant que
-- le remboursement est « valide », puis « Traité » une fois exécuté. Le reste de la fonction est
-- repris de V67 sans changement. Aucune donnée modifiée.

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
