-- e-mine · V52 — Notifications aux agents (US-07.8, décisions du porteur du 02/12/2026).
--
-- Règle unique : quand un dossier ENTRE dans la file « À traiter » d'un profil (RegleATraiter,
-- GroupeATraiter), les agents actifs de ce profil (et du service concerné) sont prévenus, jamais
-- l'auteur de l'action, une seule fois par passage et par agent. Canaux par défaut : application et
-- e-mail, pas de SMS (coût réel) ; réglables comme les autres événements (écran des canaux).
-- Le demandeur ne reçoit rien de plus. Aucune décision automatique : on prévient, rien d'autre.
--
-- Mécanique, en un seul endroit :
--   1. `file_a_traiter` : une ligne par file d'agent (clé de GroupeATraiter), avec le droit requis
--      et l'événement notifié. Un test (FilesATraiterTest) échoue si une file n'y figure pas.
--   2. `fn_files_demande(demande)` : files où se trouve le dossier maintenant, et pour quel profil
--      (mêmes règles que DemandeRepository.condition, écrites en SQL).
--   3. `demande_file` : files où le dossier se trouvait au dernier calcul (entrée, sortie).
--   4. `fn_actualiser_files(demande)` compare, note les entrées et sorties, et notifie les entrées.
--      Appelée par des triggers différés (fin de transaction : état final seulement, aucune étape
--      intermédiaire notifiée) sur la demande, ses paiements, avis, visas et compléments, et par la
--      tâche horaire des compléments (délai dépassé : le temps fait entrer dans une file).
-- Ajouter une file (lot A2 : Conseil des ministres, décret) = une ligne dans `file_a_traiter`, un
-- événement, une branche dans `fn_files_demande` et ses modèles de message.

-- 1. Événements des agents (application + e-mail, pas de SMS) ------------------------------------
INSERT INTO notification_evenement (modele, libelle_fr, libelle_en, sms, email, interne) VALUES
  ('DOSSIER_A_EXAMINER', 'Agents : dossier à examiner (recevabilité)',
   'Staff: file to examine (admissibility)', false, true, true),
  ('AVIS_TECHNIQUE_ATTENDU', 'Agents : avis technique attendu',
   'Staff: technical opinion expected', false, true, true),
  ('AVIS_INSTANCES_A_ENREGISTRER', 'Agents : avis des instances consultées à enregistrer',
   'Staff: opinions of consulted bodies to record', false, true, true),
  ('DOSSIER_RENVOYE', 'Agents : dossier renvoyé par le Secrétaire général',
   'Staff: file returned by the Secretary General', false, true, true),
  ('DOSSIER_AU_PARAPHEUR', 'Agents : dossier au parapheur du Secrétaire général',
   'Staff: file awaiting the Secretary General’s review', false, true, true),
  ('DOSSIER_TRANSMIS', 'Agents : dossier transmis au signataire par le Secrétaire général',
   'Staff: file forwarded to the signatory by the Secretary General', false, true, true),
  ('DECISION_ATTENDUE', 'Agents : décision attendue du signataire',
   'Staff: signatory decision expected', false, true, true),
  ('DOCUMENT_A_SIGNER', 'Agents : document à signer et délivrer',
   'Staff: document to sign and issue', false, true, true),
  ('COMPLEMENT_RECU', 'Agents : complément reçu du demandeur',
   'Staff: additional information received from the applicant', false, true, true),
  ('COMPLEMENT_SANS_REPONSE', 'Agents : complément sans réponse dans le délai',
   'Staff: additional information not received in time', false, true, true);

-- 2. Files « À traiter » des agents ----------------------------------------------------------------
CREATE TABLE file_a_traiter (
  groupe     text PRIMARY KEY CHECK (groupe ~ '^[a-z-]{3,40}$'),
  permission text NOT NULL REFERENCES permission(code),
  modele     text NOT NULL REFERENCES notification_evenement(modele),
  ordre      smallint NOT NULL UNIQUE
);
COMMENT ON TABLE file_a_traiter IS
  'File « À traiter » d''un agent (clé de GroupeATraiter), droit requis et événement notifié à '
  'l''entrée d''un dossier (V52, US-07.8)';
INSERT INTO file_a_traiter (groupe, permission, modele, ordre) VALUES
  ('a-examiner',     'INSTRUIRE', 'DOSSIER_A_EXAMINER',           1),
  ('avis-a-rendre',  'INSTRUIRE', 'AVIS_TECHNIQUE_ATTENDU',       2),
  ('avis-instances', 'INSTRUIRE', 'AVIS_INSTANCES_A_ENREGISTRER', 3),
  ('sans-reponse',   'INSTRUIRE', 'COMPLEMENT_SANS_REPONSE',      4),
  ('au-parapheur',   'VISER',     'DOSSIER_AU_PARAPHEUR',         5),
  ('a-decider',      'SIGNER',    'DECISION_ATTENDUE',            6),
  ('a-signer',       'SIGNER',    'DOCUMENT_A_SIGNER',            7);
CREATE TRIGGER trg_file_a_traiter_audit AFTER INSERT OR UPDATE ON file_a_traiter
  FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE TRIGGER trg_file_a_traiter_nodelete BEFORE DELETE ON file_a_traiter
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
GRANT SELECT ON file_a_traiter TO emine_readonly;

-- 3. Présence des dossiers dans les files (entrées et sorties, jamais supprimées) -----------------
CREATE TABLE demande_file (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  demande_id bigint NOT NULL REFERENCES demande(id),
  groupe     text NOT NULL REFERENCES file_a_traiter(groupe),
  profil_id  smallint NOT NULL REFERENCES profil(id),
  entree_le  timestamptz NOT NULL DEFAULT now(),
  sortie_le  timestamptz
);
COMMENT ON TABLE demande_file IS
  'Passages d''un dossier dans les files « À traiter » des agents : une entrée notifie (V52)';
CREATE UNIQUE INDEX ux_demande_file_presente ON demande_file (demande_id, groupe, profil_id)
  WHERE sortie_le IS NULL;
-- Écrite par les seules fonctions ci-dessous (SECURITY DEFINER) ; lecture pour le reporting.
ALTER TABLE demande_file ENABLE ROW LEVEL SECURITY;
CREATE POLICY demande_file_lecture ON demande_file FOR SELECT TO emine_readonly USING (true);
GRANT SELECT ON demande_file TO emine_readonly;

-- 4. Règles -------------------------------------------------------------------------------------
CREATE FUNCTION fn_profil_a_permission(p_profil smallint, p_code text) RETURNS boolean
LANGUAGE sql STABLE AS
$$
  SELECT EXISTS (SELECT 1 FROM profil_permission pp JOIN permission pm ON pm.id = pp.permission_id
                  WHERE pp.profil_id = p_profil AND pm.code = p_code)
$$;

-- Le catalogue désigne ce profil pour un avis technique (même règle que ServiceDemandes.groupesDe).
CREATE FUNCTION fn_profil_rend_des_avis(p_profil smallint) RETURNS boolean LANGUAGE sql STABLE AS
$$
  SELECT EXISTS (SELECT 1 FROM type_document_avis a WHERE a.profil_id = p_profil)
      OR EXISTS (SELECT 1 FROM version_document v WHERE p_profil = ANY (v.avis_profils))
$$;

-- Contenu d'une notification d'agent : document (FR/EN) et sigle officiel de la fiche du dépôt.
CREATE FUNCTION fn_contenu_agent(p_demande bigint) RETURNS jsonb LANGUAGE sql STABLE AS
$$
  SELECT fn_contenu_demande(d.id) || jsonb_build_object('sigle', COALESCE(v.sigle, td.sigle))
    FROM demande d
    JOIN type_document td ON td.id = d.type_document_id
    LEFT JOIN version_document v ON v.id = d.version_document_id
   WHERE d.id = p_demande
$$;

-- Files où se trouve le dossier maintenant, par profil ; `modele` (facultatif) précise l'événement
-- de la file (renvoi du Secrétaire général, transmission au signataire), `contenu` le complète.
CREATE FUNCTION fn_files_demande(p_demande bigint)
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
                      AND p.statut = 'paye') AS frais_payes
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
  -- Agent qui a demandé un complément resté sans réponse dans le délai.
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
  -- Signataire du catalogue : décision attendue (transmise par le SG, s'il est requis).
  SELECT 'a-decider', d.signataire_profil_id,
         CASE WHEN d.visa_requis THEN 'DOSSIER_TRANSMIS' END, NULL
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

-- Prévient les agents actifs d'un profil qui ont le droit requis, sauf l'auteur de l'action, et
-- sauf ceux déjà prévenus pour ce dossier dans la même transaction (une notification par passage).
CREATE FUNCTION fn_notifier_agents(p_profil smallint, p_permission text, p_modele text,
                                   p_demande bigint, p_contenu jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v_agent bigint;
  n       integer := 0;
BEGIN
  FOR v_agent IN
    SELECT u.id FROM utilisateur u JOIN profil p ON p.id = u.profil_id
     WHERE u.profil_id = p_profil AND p.est_interne
       AND u.statut = 'actif' AND u.deleted_at IS NULL
       AND fn_profil_a_permission(p.id, p_permission)
       AND u.id IS DISTINCT FROM fn_current_user_id()
       AND NOT EXISTS (SELECT 1 FROM notification n
                        WHERE n.destinataire_id = u.id AND n.demande_id = p_demande
                          AND n.created_at = now())
     ORDER BY u.id
  LOOP
    PERFORM fn_notifier(v_agent, p_modele, p_demande, NULL, p_contenu);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fn_notifier_agents(smallint, text, text, bigint, jsonb) FROM PUBLIC;

-- Compare les files du dossier avec le dernier calcul : sorties notées, entrées notées et notifiées.
CREATE FUNCTION fn_actualiser_files(p_demande bigint) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  f record;
  n integer := 0;
BEGIN
  IF p_demande IS NULL THEN
    RETURN 0;
  END IF;
  UPDATE demande_file df SET sortie_le = now()
   WHERE df.demande_id = p_demande AND df.sortie_le IS NULL
     AND NOT EXISTS (SELECT 1 FROM fn_files_demande(p_demande) m
                      WHERE m.groupe = df.groupe AND m.profil_id = df.profil_id);

  FOR f IN
    SELECT m.groupe, m.profil_id, COALESCE(m.modele, fa.modele) AS modele, fa.permission,
           fn_contenu_agent(p_demande) || COALESCE(m.contenu, '{}') AS contenu
      FROM fn_files_demande(p_demande) m JOIN file_a_traiter fa ON fa.groupe = m.groupe
     ORDER BY fa.ordre, m.profil_id
  LOOP
    INSERT INTO demande_file (demande_id, groupe, profil_id)
    VALUES (p_demande, f.groupe, f.profil_id)
    ON CONFLICT (demande_id, groupe, profil_id) WHERE sortie_le IS NULL DO NOTHING;
    IF FOUND THEN
      n := n + fn_notifier_agents(f.profil_id, f.permission, f.modele, p_demande, f.contenu);
    END IF;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fn_actualiser_files(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_actualiser_files(bigint) TO emine_app;

-- 5. Déclencheurs : en fin de transaction (contrainte différée), sur l'état final du dossier -------
CREATE FUNCTION fn_files_apres_changement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v_demande bigint;
BEGIN
  IF TG_TABLE_NAME = 'demande' THEN
    v_demande := NEW.id;
  ELSE
    v_demande := NEW.demande_id;
  END IF;
  PERFORM fn_actualiser_files(v_demande);
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER trg_demande_files AFTER INSERT OR UPDATE OF statut ON demande
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_files_apres_changement();
CREATE CONSTRAINT TRIGGER trg_paiement_files AFTER INSERT OR UPDATE OF statut ON paiement
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_files_apres_changement();
CREATE CONSTRAINT TRIGGER trg_avis_decision_files AFTER INSERT ON avis_decision
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_files_apres_changement();
CREATE CONSTRAINT TRIGGER trg_avis_instance_files AFTER INSERT ON avis_instance
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_files_apres_changement();
CREATE CONSTRAINT TRIGGER trg_visa_sg_files AFTER INSERT ON visa_secretaire_general
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_files_apres_changement();
CREATE CONSTRAINT TRIGGER trg_complement_files AFTER INSERT OR UPDATE ON complement
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_files_apres_changement();

-- 6. Complément reçu : l'agent qui l'a demandé est prévenu (avant le calcul des files, qui ne le
--    prévient pas une seconde fois dans la même transaction).
CREATE FUNCTION fn_complement_recu_notifier() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM utilisateur u JOIN profil p ON p.id = u.profil_id
              WHERE u.id = NEW.demande_par AND p.est_interne AND u.statut = 'actif'
                AND u.deleted_at IS NULL
                AND u.id IS DISTINCT FROM fn_current_user_id()) THEN
    PERFORM fn_notifier(NEW.demande_par, 'COMPLEMENT_RECU', NEW.demande_id, NULL,
                        fn_contenu_agent(NEW.demande_id));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_complement_recu_notifier AFTER UPDATE OF repondu_le ON complement
  FOR EACH ROW WHEN (OLD.repondu_le IS NULL AND NEW.repondu_le IS NOT NULL)
  EXECUTE FUNCTION fn_complement_recu_notifier();

-- 7. Délai d'un complément dépassé : la tâche horaire des compléments (US-05.2) fait entrer le
--    dossier dans la file « sans réponse » de l'agent qui l'a demandé. Corps repris de V16.
CREATE OR REPLACE FUNCTION fn_relancer_complements() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  a record;
  n integer := 0;
BEGIN
  FOR a IN
    UPDATE complement c SET relance_le = now()
     WHERE c.repondu_le IS NULL AND c.clos_le IS NULL AND c.relance_le IS NULL
       AND now() >= c.demande_le + interval '3 days'
     RETURNING c.demande_id, c.date_limite
  LOOP
    PERFORM fn_notifier(d.demandeur_id, 'COMPLEMENT_RELANCE', d.id, NULL,
                        fn_contenu_demande(d.id) || jsonb_build_object('dateLimite', a.date_limite))
       FROM demande d WHERE d.id = a.demande_id;
    n := n + 1;
  END LOOP;
  PERFORM fn_actualiser_files(x.demande_id)
     FROM (SELECT DISTINCT c.demande_id FROM complement c JOIN demande d ON d.id = c.demande_id
            WHERE d.statut = 'complement_requis' AND c.repondu_le IS NULL AND c.clos_le IS NULL
              AND c.date_limite < now()
              AND NOT EXISTS (SELECT 1 FROM demande_file df
                               WHERE df.demande_id = c.demande_id AND df.groupe = 'sans-reponse'
                                 AND df.sortie_le IS NULL)) x;
  RETURN n;
END $$;

-- 8. État de départ : les dossiers déjà dans une file y sont notés, sans notification (ils sont
--    déjà visibles dans « À traiter »).
INSERT INTO demande_file (demande_id, groupe, profil_id)
SELECT d.id, f.groupe, f.profil_id
  FROM demande d, fn_files_demande(d.id) f
 WHERE d.statut NOT IN ('brouillon', 'delivree', 'archivee', 'rejetee')
ON CONFLICT DO NOTHING;
