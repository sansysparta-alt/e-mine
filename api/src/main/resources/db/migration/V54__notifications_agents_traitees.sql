-- e-mine · V54 — Notifications aux agents : action accomplie, complément reçu, écran des canaux
-- (US-07.8, relecture des écrans du 02/12/2026).
--
-- V52 et V53 sont appliquées : elles ne se modifient plus (L-22). Cette migration :
--   1. `fn_actions_restantes(notification)` : actions d'une notification d'agent encore attendues.
--      Une action est accomplie quand le dossier a quitté la file du profil où il était entré
--      (`demande_file.sortie_le`) ; un nouveau retour dans la file ne réactive pas l'ancienne
--      notification (la nouvelle porte l'action). L'e-mail, envoyé, reste tel quel.
--   2. Complément reçu : l'agent qui l'a demandé reçoit une seule notification, qui annonce aussi
--      les files où le dossier entre pour son profil au même passage (`actions`), au lieu d'en être
--      écarté par la règle « une notification par passage ».
--   3. Écran des canaux : ordre des événements (`ordre`, circuit du Ministère pour les agents) et
--      libellés des événements d'agent alignés sur les titres reçus.

-- 1. Actions encore attendues -------------------------------------------------------------------
-- File d'un événement d'agent : celle de `file_a_traiter`, ou celle que précise la variante.
CREATE FUNCTION fn_groupe_du_modele(p_modele text) RETURNS text LANGUAGE sql STABLE AS
$$
  SELECT COALESCE((SELECT f.groupe FROM file_a_traiter f WHERE f.modele = p_modele),
                  CASE p_modele WHEN 'DOSSIER_RENVOYE' THEN 'avis-instances'
                                WHEN 'DOSSIER_TRANSMIS' THEN 'a-decider' END)
$$;

-- Événements annoncés par une notification d'agent, dans l'ordre : `actions` s'il est donné
-- (complément reçu), sinon l'événement puis les files suivantes du même passage (`autres`).
-- NULL pour une notification qui n'est pas celle d'un agent du destinataire connecté.
CREATE FUNCTION fn_actions_restantes(p_notification bigint) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  n         record;
  v_annonce text[];
  v_reste   text[] := '{}';
  m         text;
  g         text;
BEGIN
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

-- 2. Complément reçu : noté pendant la transaction, notifié avec le calcul des files ----------
CREATE OR REPLACE FUNCTION fn_complement_recu_notifier() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
BEGIN
  -- Repris par fn_actualiser_files en fin de transaction (trigger différé du complément).
  PERFORM set_config('emine.complement_recu_' || NEW.demande_id, NEW.demande_par::text, true);
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION fn_actualiser_files(p_demande bigint) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  f         record;
  g         record;
  v_contenu jsonb;
  v_entrees jsonb := '[]';
  v_recu    bigint;
  v_profil  smallint;
  v_actions jsonb;
  n         integer := 0;
BEGIN
  IF p_demande IS NULL THEN
    RETURN 0;
  END IF;
  -- Verrou du dossier jusqu'à la fin de la transaction (V53).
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

  -- Complément reçu (noté par fn_complement_recu_notifier) : l'agent qui l'a demandé, s'il a
  -- toujours le droit d'instruire, reçoit une notification qui annonce aussi les files où le
  -- dossier vient d'entrer pour son profil ; la règle « une par passage » l'écarte ensuite.
  v_recu := NULLIF(current_setting('emine.complement_recu_' || p_demande, true), '')::bigint;
  IF v_recu IS NOT NULL THEN
    PERFORM set_config('emine.complement_recu_' || p_demande, '', true);
    SELECT u.profil_id INTO v_profil
      FROM utilisateur u JOIN profil p ON p.id = u.profil_id
     WHERE u.id = v_recu AND p.est_interne AND u.statut = 'actif' AND u.deleted_at IS NULL
       AND fn_profil_a_permission(p.id, 'INSTRUIRE')
       AND u.id IS DISTINCT FROM fn_current_user_id();
    IF FOUND THEN
      v_contenu := fn_contenu_agent(p_demande);
      SELECT jsonb_agg(x.e->>'modele' ORDER BY x.o) INTO v_actions
        FROM jsonb_array_elements(v_entrees) WITH ORDINALITY AS x(e, o)
       WHERE (x.e->>'profil')::smallint = v_profil;
      IF v_actions IS NOT NULL THEN
        v_contenu := v_contenu || jsonb_build_object('actions', v_actions);
        SELECT v_contenu || COALESCE(jsonb_object_agg(k.key, k.value), '{}') INTO v_contenu
          FROM jsonb_array_elements(v_entrees) AS x(e), jsonb_each(x.e->'contenu') AS k
         WHERE (x.e->>'profil')::smallint = v_profil;
      END IF;
      PERFORM fn_notifier(v_recu, 'COMPLEMENT_RECU', p_demande, NULL, v_contenu);
    END IF;
  END IF;

  -- Une notification par profil (V53).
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
REVOKE ALL ON FUNCTION fn_actualiser_files(bigint) FROM PUBLIC;

-- 3. Écran des canaux : ordre et libellés ---------------------------------------------------------
ALTER TABLE notification_evenement ADD COLUMN ordre smallint;
COMMENT ON COLUMN notification_evenement.ordre IS
  'Ordre de présentation sur l''écran des canaux : étapes du dossier, circuit du Ministère (V54)';

-- Libellés et ordre figés par trigger (V21, V53) : reprise ponctuelle, comme V22 et V41.
ALTER TABLE notification_evenement DISABLE TRIGGER USER;
UPDATE notification_evenement SET ordre = id * 10;
UPDATE notification_evenement e
   SET ordre = v.ordre, libelle_fr = COALESCE(v.libelle_fr, e.libelle_fr),
       libelle_en = COALESCE(v.libelle_en, e.libelle_en)
  FROM (VALUES
    ('DOSSIER_A_EXAMINER',           1001, NULL, NULL),
    ('COMPLEMENT_RECU',              1002, 'Complément reçu', 'Additional information received'),
    ('COMPLEMENT_SANS_REPONSE',      1003, 'Complément sans réponse',
     'Additional information not received'),
    ('AVIS_TECHNIQUE_ATTENDU',       1004, NULL, NULL),
    ('AVIS_INSTANCES_A_ENREGISTRER', 1005, 'Avis des instances à enregistrer',
     'Opinions of consulted bodies to record'),
    ('DOSSIER_AU_PARAPHEUR',         1006, NULL, NULL),
    ('DOSSIER_RENVOYE',              1007, NULL, NULL),
    ('DOSSIER_TRANSMIS',             1008, 'Dossier transmis par le Secrétaire général',
     'File forwarded by the Secretary General'),
    ('DECISION_ATTENDUE',            1009, NULL, NULL),
    ('DOCUMENT_A_SIGNER',            1010, NULL, NULL),
    ('REMBOURSEMENT_VALIDE',         1011, NULL, NULL),
    ('REMBOURSEMENT_REFUSE',         1012, NULL, NULL)
  ) AS v(modele, ordre, libelle_fr, libelle_en)
 WHERE e.modele = v.modele;
ALTER TABLE notification_evenement ENABLE TRIGGER USER;
-- Un événement ajouté plus tard sans ordre se range à la fin.
ALTER TABLE notification_evenement ALTER COLUMN ordre SET NOT NULL,
  ALTER COLUMN ordre SET DEFAULT 9000;

-- L'ordre est figé comme les libellés et le destinataire : seuls les canaux se modifient.
CREATE OR REPLACE FUNCTION fn_notification_evenement_fige() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF (NEW.id, NEW.modele, NEW.libelle_fr, NEW.libelle_en, NEW.destinataire, NEW.ordre)
     IS DISTINCT FROM (OLD.id, OLD.modele, OLD.libelle_fr, OLD.libelle_en, OLD.destinataire,
                       OLD.ordre) THEN
    RAISE EXCEPTION 'Événement % : seuls les canaux se modifient', OLD.modele
      USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  RETURN NEW;
END $$;
