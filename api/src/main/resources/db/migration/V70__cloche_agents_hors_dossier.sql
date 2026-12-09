-- e-mine · V70 — Cloche des agents : la pastille compte les dossiers « À traiter » (US-07.8, relecture
-- des captures de la PR #179, 09/12/2026).
--
-- V69 est appliquée : elle ne se modifie plus (L-22). Un dossier peut attendre un agent sans
-- notification (dossier arrivé par reprise de données, agent arrivé après l'entrée du dossier dans la
-- file, tâche horaire pas encore passée) : la cloche ne doit pas le taire (« l'usager voit toujours
-- ce qu'il doit faire »). Chez l'agent, la pastille compte donc les dossiers de « À traiter » (règle
-- côté API, comme le menu) ; la notification ne compte plus que pour ce qui n'est pas un dossier :
-- paiement à vérifier, relevé, complément échu, organisation à vérifier, remboursement validé.
-- fn_notifications_a_faire_hors_dossier() les donne, sans toucher aux notifications de dossier (la
-- lecture de demande_file n'est plus nécessaire à chaque relecture de la cloche).

CREATE FUNCTION fn_notifications_a_faire_hors_dossier() RETURNS SETOF bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  WITH candidates AS MATERIALIZED (
    SELECT x.id
      FROM notification x
     WHERE x.destinataire_id = fn_current_user_id() AND x.canal = 'interne'
       AND x.modele IN ('PAIEMENT_A_CONTROLER', 'RELEVE_A_DECIDER', 'COMPLEMENT_ECHU',
                        'ORGANISATION_A_VERIFIER', 'REMBOURSEMENT_VALIDE')
       AND CASE WHEN x.modele = 'PAIEMENT_A_CONTROLER' THEN
                  EXISTS (SELECT 1 FROM paiement p WHERE p.id = x.paiement_id
                                                     AND p.statut = 'a_verifier')
                ELSE true END
  )
  SELECT c.id FROM candidates c WHERE cardinality(fn_actions_restantes(c.id)) > 0
$$;
REVOKE ALL ON FUNCTION fn_notifications_a_faire_hors_dossier() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_notifications_a_faire_hors_dossier() TO emine_app;
