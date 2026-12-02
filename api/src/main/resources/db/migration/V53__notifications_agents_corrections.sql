-- e-mine · V53 — Notifications aux agents : corrections après relecture (US-07.8, 02/12/2026).
--
-- V52 est appliquée : elle ne se modifie plus (L-22). Cette migration corrige :
--   1. Destinataire de chaque événement (demandeur ou agent), lu par l'écran des canaux, qui les
--      présente en deux groupes ; libellés des événements d'agent sans le préfixe « Agents : ».
--   2. Variante « rejet » de la décision attendue : après un avis conforme défavorable (Comité
--      technique des titres), seul le rejet motivé est possible (DEM-015, V51) ; le message le dit
--      et nomme l'instance.
--   3. Complément reçu : l'agent qui l'a demandé n'est prévenu que s'il a encore le droit
--      d'instruire (profil changé entre-temps).
--   4. Calcul des files sous verrou du dossier : deux transactions simultanées (deux avis
--      enregistrés en même temps) ne peuvent plus calculer chacune sans voir l'autre.
--   5. Un agent qui entre dans deux files au même passage (DNM : avis technique et avis des
--      instances) reçoit une seule notification qui annonce les deux actions.
--   6. Durcissement : tables des files en lecture seule pour l'application, fonction de calcul
--      réservée aux triggers, profils qui rendent des avis lus dans le catalogue actif (même règle
--      que ServiceDemandes.groupesDe).

-- 1. Destinataire des événements --------------------------------------------------------------
ALTER TABLE notification_evenement ADD COLUMN destinataire text NOT NULL DEFAULT 'demandeur'
  CHECK (destinataire IN ('demandeur', 'agent'));
COMMENT ON COLUMN notification_evenement.destinataire IS
  'Qui reçoit l''événement : le demandeur ou un agent du Ministère (écran des canaux, V53)';

-- Libellés figés par trigger (V21) : reprise ponctuelle, comme V22 et V41.
ALTER TABLE notification_evenement DISABLE TRIGGER USER;
UPDATE notification_evenement SET destinataire = 'agent'
 WHERE modele IN ('REMBOURSEMENT_VALIDE', 'REMBOURSEMENT_REFUSE');
UPDATE notification_evenement e
   SET destinataire = 'agent', libelle_fr = v.libelle_fr, libelle_en = v.libelle_en
  FROM (VALUES
    ('DOSSIER_A_EXAMINER', 'Dossier à examiner (recevabilité)',
     'File to examine (admissibility)'),
    ('AVIS_TECHNIQUE_ATTENDU', 'Avis technique attendu', 'Technical opinion expected'),
    ('AVIS_INSTANCES_A_ENREGISTRER', 'Avis des instances consultées à enregistrer',
     'Opinions of consulted bodies to record'),
    ('DOSSIER_RENVOYE', 'Dossier renvoyé par le Secrétaire général',
     'File returned by the Secretary General'),
    ('DOSSIER_AU_PARAPHEUR', 'Dossier au parapheur du Secrétaire général',
     'File awaiting the Secretary General’s review'),
    ('DOSSIER_TRANSMIS', 'Dossier transmis au signataire par le Secrétaire général',
     'File forwarded to the signatory by the Secretary General'),
    ('DECISION_ATTENDUE', 'Décision à signer', 'Decision to sign'),
    ('DOCUMENT_A_SIGNER', 'Document à signer et délivrer', 'Document to sign and issue'),
    ('COMPLEMENT_RECU', 'Complément reçu du demandeur',
     'Additional information received from the applicant'),
    ('COMPLEMENT_SANS_REPONSE', 'Complément sans réponse dans le délai',
     'Additional information not received in time')
  ) AS v(modele, libelle_fr, libelle_en)
 WHERE e.modele = v.modele;
ALTER TABLE notification_evenement ENABLE TRIGGER USER;

-- Le destinataire est figé comme les libellés : seuls les canaux se modifient (V21).
CREATE OR REPLACE FUNCTION fn_notification_evenement_fige() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF (NEW.id, NEW.modele, NEW.libelle_fr, NEW.libelle_en, NEW.destinataire)
     IS DISTINCT FROM (OLD.id, OLD.modele, OLD.libelle_fr, OLD.libelle_en, OLD.destinataire) THEN
    RAISE EXCEPTION 'Événement % : seuls les canaux se modifient', OLD.modele
      USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  RETURN NEW;
END $$;

-- 6. Profils qui rendent des avis : catalogue actif, comme ServiceDemandes.groupesDe ------------
CREATE OR REPLACE FUNCTION fn_profil_rend_des_avis(p_profil smallint) RETURNS boolean
LANGUAGE sql STABLE AS
$$
  SELECT EXISTS (SELECT 1 FROM type_document_avis a
                   JOIN type_document td ON td.id = a.type_document_id
                  WHERE a.profil_id = p_profil AND td.actif AND td.deleted_at IS NULL)
$$;

-- 2. Files du dossier : variante « rejet » de la décision attendue -------------------------------
CREATE OR REPLACE FUNCTION fn_files_demande(p_demande bigint)
RETURNS TABLE (groupe text, profil_id smallint, modele text, contenu jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  WITH d AS (
    SELECT d.id, d.statut, d.signataire_profil_id, v.service_registre,
           cardinality(COALESCE(v.avis_instances, '{}')) > 0 AS instances_requises,
           fn_avis_instances_manquants(d.id) > 0 AS instance_manquante,
           fn_visa_requis(d.id) AS visa_requis,
           fn_dernier_visa(d.id) AS dernier_visa,
           COALESCE(fn_attend_decision(d.id), false) AS attend_decision,
           EXISTS (SELECT 1 FROM paiement p
                    WHERE p.demande_id = d.id AND p.objet IN ('FRAIS_DOSSIER', 'ATTESTATION')
                      AND p.statut = 'paye') AS frais_payes,
           -- Même règle que la garde de la décision (V51, DEM-015) ; l'instance est nommée dans
           -- le message.
           (SELECT jsonb_build_object('variante', 'rejet', 'instance_fr', i.libelle_fr,
                                      'instance_en', i.libelle_en)
              FROM avis_instance a JOIN instance_avis i ON i.id = a.instance_id
             WHERE a.demande_id = d.id AND i.conforme AND NOT a.favorable
             ORDER BY i.ordre LIMIT 1) AS rejet_seul
      FROM demande d LEFT JOIN version_document v ON v.id = d.version_document_id
     WHERE d.id = p_demande
  )
  -- Guichet : recevabilité à prononcer (frais payés).
  SELECT 'a-examiner', p.id, NULL::text, NULL::jsonb
    FROM d, profil p
   WHERE d.statut = 'deposee' AND d.frais_payes AND p.est_interne
     AND fn_profil_a_permission(p.id, 'INSTRUIRE') AND NOT fn_profil_rend_des_avis(p.id)
  UNION ALL
  -- Profils désignés par la fiche du dépôt pour un avis technique encore attendu.
  SELECT 'avis-a-rendre', r.profil_id, NULL, NULL
    FROM d, unnest(fn_avis_requis(d.id)) AS r(profil_id)
   WHERE d.statut = 'en_instruction'
     AND NOT EXISTS (SELECT 1 FROM avis_decision a
                      WHERE a.demande_id = d.id AND a.nature = 'avis' AND a.profil_id = r.profil_id)
  UNION ALL
  -- Service instructeur : avis des instances à enregistrer, ou dossier renvoyé par le SG.
  SELECT 'avis-instances', s.profil_id,
         CASE WHEN d.dernier_visa = 'renvoyee' THEN 'DOSSIER_RENVOYE' END,
         CASE WHEN d.dernier_visa = 'renvoyee' THEN
           jsonb_build_object('motif', (SELECT x.motif FROM visa_secretaire_general x
                                         WHERE x.demande_id = d.id ORDER BY x.id DESC LIMIT 1))
         END
    FROM d JOIN service_instructeur s ON s.code = d.service_registre
   WHERE d.instances_requises
     AND d.statut IN ('recevable', 'en_instruction', 'avis_rendu')
     AND ((d.dernier_visa IS DISTINCT FROM 'transmise' AND d.instance_manquante)
          OR (d.statut IN ('recevable', 'avis_rendu') AND d.dernier_visa = 'renvoyee'))
  UNION ALL
  -- Profil de l'agent qui a demandé un complément resté sans réponse dans le délai.
  (SELECT DISTINCT ON (u.profil_id) 'sans-reponse', u.profil_id, NULL,
          jsonb_build_object('dateLimite', c.date_limite)
     FROM d JOIN complement c ON c.demande_id = d.id JOIN utilisateur u ON u.id = c.demande_par
    WHERE d.statut = 'complement_requis' AND c.repondu_le IS NULL AND c.clos_le IS NULL
      AND c.date_limite < now()
    ORDER BY u.profil_id, c.date_limite)
  UNION ALL
  -- Secrétaire général : dossier au parapheur.
  SELECT 'au-parapheur', p.id, NULL, NULL
    FROM d, profil p
   WHERE fn_au_parapheur(d.id) AND p.est_interne AND fn_profil_a_permission(p.id, 'VISER')
  UNION ALL
  -- Signataire du catalogue : décision attendue (transmise par le SG, s'il est requis) ; seul le
  -- rejet motivé est possible après un avis conforme défavorable.
  SELECT 'a-decider', d.signataire_profil_id,
         CASE WHEN d.visa_requis THEN 'DOSSIER_TRANSMIS' END,
         d.rejet_seul
    FROM d
   WHERE d.signataire_profil_id IS NOT NULL AND d.attend_decision AND NOT d.instance_manquante
     AND (NOT d.visa_requis OR d.dernier_visa = 'transmise')
  UNION ALL
  -- Signataire du catalogue : document à signer et délivrer.
  SELECT 'a-signer', d.signataire_profil_id, NULL, NULL
    FROM d
   WHERE d.signataire_profil_id IS NOT NULL AND d.statut = 'droits_payes'
$$;
REVOKE ALL ON FUNCTION fn_files_demande(bigint) FROM PUBLIC;

-- 4 et 5. Calcul des files sous verrou ; une notification par agent et par passage, qui annonce
-- toutes les files où le dossier entre pour son profil (`autres` : événements des files suivantes).
CREATE OR REPLACE FUNCTION fn_actualiser_files(p_demande bigint) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  f        record;
  g        record;
  v_contenu jsonb;
  v_entrees jsonb := '[]';
  n        integer := 0;
BEGIN
  IF p_demande IS NULL THEN
    RETURN 0;
  END IF;
  -- Verrou du dossier jusqu'à la fin de la transaction : une transaction simultanée (autre avis
  -- enregistré en même temps) attend, puis calcule en voyant ce qui vient d'être validé. FOR NO
  -- KEY UPDATE ne bloque pas les insertions qui référencent la demande (clés étrangères).
  PERFORM 1 FROM demande WHERE id = p_demande FOR NO KEY UPDATE;

  UPDATE demande_file df SET sortie_le = now()
   WHERE df.demande_id = p_demande AND df.sortie_le IS NULL
     AND NOT EXISTS (SELECT 1 FROM fn_files_demande(p_demande) m
                      WHERE m.groupe = df.groupe AND m.profil_id = df.profil_id);

  FOR f IN
    SELECT m.groupe, m.profil_id, COALESCE(m.modele, fa.modele) AS modele, fa.permission,
           COALESCE(m.contenu, '{}') AS contenu
      FROM fn_files_demande(p_demande) m JOIN file_a_traiter fa ON fa.groupe = m.groupe
     ORDER BY m.profil_id, fa.ordre
  LOOP
    INSERT INTO demande_file (demande_id, groupe, profil_id)
    VALUES (p_demande, f.groupe, f.profil_id)
    ON CONFLICT (demande_id, groupe, profil_id) WHERE sortie_le IS NULL DO NOTHING;
    IF FOUND AND fn_profil_a_permission(f.profil_id, f.permission) THEN
      v_entrees := v_entrees || jsonb_build_array(jsonb_build_object(
        'profil', f.profil_id, 'modele', f.modele, 'permission', f.permission,
        'contenu', f.contenu));
    END IF;
  END LOOP;

  -- Une notification par profil : l'événement de la première file (ordre de file_a_traiter),
  -- les suivantes annoncées dans `autres` ; les contenus fusionnés (la première file l'emporte).
  FOR g IN
    SELECT (x.e->>'profil')::smallint AS profil_id,
           array_agg(x.e ORDER BY x.ordre) AS entrees
      FROM jsonb_array_elements(v_entrees) WITH ORDINALITY AS x(e, ordre)
     GROUP BY 1
     ORDER BY 1
  LOOP
    v_contenu := fn_contenu_agent(p_demande);
    FOR i IN REVERSE cardinality(g.entrees)..1 LOOP
      v_contenu := v_contenu || (g.entrees[i]->'contenu');
    END LOOP;
    IF cardinality(g.entrees) > 1 THEN
      v_contenu := v_contenu || jsonb_build_object('autres',
        (SELECT jsonb_agg(e->>'modele' ORDER BY o)
           FROM unnest(g.entrees[2:]) WITH ORDINALITY AS u(e, o)));
    END IF;
    n := n + fn_notifier_agents(g.profil_id, g.entrees[1]->>'permission',
                                g.entrees[1]->>'modele', p_demande, v_contenu);
  END LOOP;
  RETURN n;
END $$;
-- Appelée par les seuls triggers et la tâche des compléments (SECURITY DEFINER) : rien pour
-- l'application.
REVOKE ALL ON FUNCTION fn_actualiser_files(bigint) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION fn_actualiser_files(bigint) FROM emine_app;

-- 3. Complément reçu : seulement si l'agent qui l'a demandé a encore le droit d'instruire -------
CREATE OR REPLACE FUNCTION fn_complement_recu_notifier() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM utilisateur u JOIN profil p ON p.id = u.profil_id
              WHERE u.id = NEW.demande_par AND p.est_interne AND u.statut = 'actif'
                AND u.deleted_at IS NULL
                AND fn_profil_a_permission(p.id, 'INSTRUIRE')
                AND u.id IS DISTINCT FROM fn_current_user_id()) THEN
    PERFORM fn_notifier(NEW.demande_par, 'COMPLEMENT_RECU', NEW.demande_id, NULL,
                        fn_contenu_agent(NEW.demande_id));
  END IF;
  RETURN NULL;
END $$;

-- 6. Files et passages écrits par les seules fonctions SECURITY DEFINER ci-dessus ----------------
REVOKE INSERT, UPDATE, DELETE ON file_a_traiter, demande_file FROM emine_app;
