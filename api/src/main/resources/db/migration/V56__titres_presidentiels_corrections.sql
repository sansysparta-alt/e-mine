-- e-mine · V56 — Titres attribués par décret présidentiel : corrections de la relecture (lot 7,
-- US-02.12, PR A2). V55 est appliquée : elle ne se modifie plus.
--   1. Copie jointe : la copie du décret signé accompagne la notice délivrée ; le titulaire la
--      télécharge dans son espace (lecture seule, jamais sur la page publique).
--   2. Notifications du demandeur : le contenu dit si le titre est attribué par décret (textes
--      sans signature : décret enregistré, notice scellée).
--   3. Titres décidés avant V55 (décision favorable rendue, rien de délivré, pas de décret) : la
--      CPDM enregistre le décret qui les attribue avant de délivrer la notice ; ils ne restent dans
--      aucune file où l'action échouerait.
--   4. Abrogation : l'autorité est le signataire de la fiche du dépôt (catalogue, D4), pas un
--      libellé écrit dans la migration.

-- 3 (utilisé plus bas). Titre décidé avant V55, à régulariser par l'enregistrement du décret.
CREATE FUNCTION fn_decret_a_regulariser(p_demande bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT fn_decret_requis(d.id) AND d.statut IN ('decision', 'droits_payes')
         AND (fn_acte_presidentiel(d.id, 'decret')).id IS NULL
         AND NOT EXISTS (SELECT 1 FROM document_delivre dd WHERE dd.demande_id = d.id)
    FROM demande d
   WHERE d.id = p_demande
$$;
REVOKE ALL ON FUNCTION fn_decret_a_regulariser(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_decret_a_regulariser(bigint) TO emine_app;

-- 1. Copie du décret remise avec la notice ----------------------------------------------------------
-- Pièce de la copie du décret d'une demande dont la notice est délivrée (sinon NULL). Ne dit rien
-- d'autre qu'un identifiant : la lecture de la pièce reste soumise à la RLS ci-dessous.
CREATE FUNCTION fn_copie_decret_remise(p_demande bigint) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT a.piece_jointe_id FROM acte_presidentiel a
   WHERE a.demande_id = p_demande AND a.nature = 'decret'
     AND EXISTS (SELECT 1 FROM document_delivre dd WHERE dd.demande_id = p_demande)
$$;
REVOKE ALL ON FUNCTION fn_copie_decret_remise(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_copie_decret_remise(bigint) TO emine_app, emine_readonly;

-- Le titulaire lit cette seule pièce interne (lecture : aucune écriture, aucune autre pièce).
CREATE POLICY piece_jointe_copie_decret ON piece_jointe FOR SELECT TO emine_app
  USING (interne AND deleted_at IS NULL
         AND id = fn_copie_decret_remise(demande_id)
         AND EXISTS (SELECT 1 FROM demande d
                      WHERE d.id = piece_jointe.demande_id
                        AND d.demandeur_id = fn_current_user_id()));

-- 2. Contenu des notifications du demandeur ---------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_contenu_demande(p_demande bigint) RETURNS jsonb
LANGUAGE sql STABLE AS
$$
  SELECT jsonb_build_object('document_fr', td.libelle_fr,
                            'document_en', COALESCE(td.libelle_en, td.libelle_fr))
         || CASE WHEN fn_decret_requis(d.id) THEN jsonb_build_object('titre_decret', true)
                 ELSE '{}'::jsonb END
    FROM demande d JOIN type_document td ON td.id = d.type_document_id
   WHERE d.id = p_demande;
$$;

-- 3. Régularisation : contrôle des actes, étape du circuit et files ---------------------------------
CREATE OR REPLACE FUNCTION fn_acte_presidentiel_controle() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  v_conseil acte_presidentiel;
  v_decret  acte_presidentiel;
BEGIN
  IF NOT fn_decret_requis(NEW.demande_id) THEN
    RAISE EXCEPTION 'Demande % : document non attribué par décret présidentiel', NEW.demande_id
      USING ERRCODE = 'P0001', HINT = 'DEM-019';
  END IF;
  IF fn_current_user_id() IS NOT NULL THEN
    IF NOT fn_a_permission('INSTRUIRE')
       OR NOT fn_porte_signataire(fn_current_user_id(), NEW.demande_id) THEN
      RAISE EXCEPTION 'Demande % : acte enregistré par le service qui porte le signataire',
        NEW.demande_id USING ERRCODE = 'P0001', HINT = 'DEM-017';
    END IF;
    NEW.enregistre_par := fn_current_user_id();
  END IF;
  IF NEW.date_acte > fn_aujourdhui_conakry() THEN
    RAISE EXCEPTION 'Date de l''acte dans le futur' USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM piece_jointe p
                  WHERE p.id = NEW.piece_jointe_id AND p.demande_id = NEW.demande_id
                    AND p.interne AND p.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Demande % : copie de l''acte introuvable', NEW.demande_id
      USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  v_conseil := fn_acte_presidentiel(NEW.demande_id, 'conseil_ministres');
  v_decret := fn_acte_presidentiel(NEW.demande_id, 'decret');
  IF NEW.nature = 'conseil_ministres' THEN
    -- Après tous les avis et la transmission du Secrétaire général, avant la décision.
    IF NOT COALESCE(fn_attend_decision(NEW.demande_id), false)
       OR fn_avis_instances_manquants(NEW.demande_id) > 0
       OR (fn_visa_requis(NEW.demande_id)
           AND fn_dernier_visa(NEW.demande_id) IS DISTINCT FROM 'transmise') THEN
      RAISE EXCEPTION 'Demande % : pas encore transmise au Conseil des ministres', NEW.demande_id
        USING ERRCODE = 'P0001', HINT = 'DEM-019';
    END IF;
    -- Avis conforme défavorable (Comité technique des titres) : seul le rejet motivé (V51).
    IF EXISTS (SELECT 1 FROM avis_instance a JOIN instance_avis i ON i.id = a.instance_id
                WHERE a.demande_id = NEW.demande_id AND i.conforme AND NOT a.favorable) THEN
      RAISE EXCEPTION 'Demande % : avis conforme défavorable, seul le rejet motivé est possible',
        NEW.demande_id USING ERRCODE = 'P0001', HINT = 'DEM-015';
    END IF;
  ELSIF NEW.nature = 'decret' THEN
    -- Régularisation : titre décidé avant V55 (décision favorable déjà rendue, rien de délivré) ;
    -- la CPDM enregistre le décret qui l'attribue, sans autre changement du dossier.
    IF fn_decret_a_regulariser(NEW.demande_id) THEN
      NULL;
    ELSIF v_conseil.id IS NULL OR NOT v_conseil.adopte
       OR NOT COALESCE(fn_attend_decision(NEW.demande_id), false) THEN
      RAISE EXCEPTION 'Demande % : décret sans délibération adoptée du Conseil des ministres',
        NEW.demande_id USING ERRCODE = 'P0001', HINT = 'DEM-019';
    END IF;
    IF v_conseil.id IS NOT NULL AND NEW.date_acte < v_conseil.date_acte THEN
      RAISE EXCEPTION 'Le décret ne précède pas la délibération du Conseil des ministres'
        USING ERRCODE = 'P0001', HINT = 'VAL-001';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM document_delivre dd
                    WHERE dd.demande_id = NEW.demande_id AND dd.statut = 'valide') THEN
      RAISE EXCEPTION 'Demande % : aucune notice valide à abroger', NEW.demande_id
        USING ERRCODE = 'P0001', HINT = 'DEM-019';
    END IF;
    IF v_decret.id IS NOT NULL AND NEW.date_acte < v_decret.date_acte THEN
      RAISE EXCEPTION 'Le décret d''abrogation ne précède pas le décret d''attribution'
        USING ERRCODE = 'P0001', HINT = 'VAL-001';
    END IF;
  END IF;
  NEW.numero := NULLIF(btrim(NEW.numero), '');
  NEW.motif := NULLIF(btrim(NEW.motif), '');
  NEW.enregistre_le := now();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION fn_circuit_etape_en_cours(p_demande bigint) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT CASE
           WHEN fn_avis_instances_manquants(d.id) > 0 THEN 'avis-instances'
           WHEN fn_visa_requis(d.id) AND fn_dernier_visa(d.id) = 'renvoyee' THEN 'renvoi'
           WHEN fn_visa_requis(d.id) AND fn_dernier_visa(d.id) IS DISTINCT FROM 'transmise'
             THEN 'visa'
           WHEN fn_decret_requis(d.id) AND COALESCE(fn_attend_decision(d.id), false)
                AND (fn_acte_presidentiel(d.id, 'conseil_ministres')).id IS NULL
             THEN 'conseil-ministres'
           WHEN fn_decret_requis(d.id) AND COALESCE(fn_attend_decision(d.id), false)
             THEN 'decret'
           WHEN fn_decret_a_regulariser(d.id) THEN 'decret'
         END
    FROM demande d
   WHERE d.id = p_demande AND (fn_est_interne() OR d.demandeur_id = fn_current_user_id())
$$;


CREATE OR REPLACE FUNCTION fn_files_demande(p_demande bigint)
RETURNS TABLE (groupe text, profil_id smallint, modele text, contenu jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  WITH d AS (
    SELECT d.id, d.statut, d.signataire_profil_id, v.service_registre,
           fn_avis_instances_manquants(d.id) > 0 AS instance_manquante,
           fn_visa_requis(d.id) AS visa_requis,
           fn_dernier_visa(d.id) AS dernier_visa,
           COALESCE(fn_attend_decision(d.id), false) AS attend_decision,
           fn_decret_requis(d.id) AS decret_requis,
           (fn_acte_presidentiel(d.id, 'conseil_ministres')).adopte AS conseil_adopte,
           (fn_acte_presidentiel(d.id, 'decret')).id IS NOT NULL AS decret_enregistre,
           fn_decret_a_regulariser(d.id) AS a_regulariser,
           EXISTS (SELECT 1 FROM paiement p
                    WHERE p.demande_id = d.id AND p.objet IN ('FRAIS_DOSSIER', 'ATTESTATION')
                      AND p.statut = 'paye') AS frais_payes,
           (SELECT jsonb_build_object('variante', 'rejet', 'instance_fr', i.libelle_fr,
                                      'instance_en', i.libelle_en)
              FROM avis_instance a JOIN instance_avis i ON i.id = a.instance_id
             WHERE a.demande_id = d.id AND i.conforme AND NOT a.favorable
             ORDER BY i.ordre LIMIT 1) AS rejet_seul
      FROM demande d LEFT JOIN version_document v ON v.id = d.version_document_id
     WHERE d.id = p_demande
  ),
  e AS (
    -- Décision attendue, avis des instances enregistrés et, s'il est requis, visa transmis.
    SELECT d.*, d.attend_decision AND NOT d.instance_manquante
                AND (NOT d.visa_requis OR d.dernier_visa = 'transmise') AS pret_decision
      FROM d
  )
  -- Guichet : recevabilité à prononcer (frais payés).
  SELECT 'a-examiner', p.id, NULL::text, NULL::jsonb
    FROM e, profil p
   WHERE e.statut = 'deposee' AND e.frais_payes AND p.est_interne
     AND fn_profil_a_permission(p.id, 'INSTRUIRE') AND NOT fn_profil_rend_des_avis(p.id)
  UNION ALL
  -- Profils désignés par la fiche du dépôt pour un avis technique encore attendu.
  SELECT 'avis-a-rendre', r.profil_id, NULL, NULL
    FROM e, unnest(fn_avis_requis(e.id)) AS r(profil_id)
   WHERE e.statut = 'en_instruction'
     AND NOT EXISTS (SELECT 1 FROM avis_decision a
                      WHERE a.demande_id = e.id AND a.nature = 'avis' AND a.profil_id = r.profil_id)
  UNION ALL
  -- Service instructeur : avis des instances à enregistrer, ou dossier renvoyé par le SG (fiche
  -- avec ou sans instance consultée).
  SELECT 'avis-instances', s.profil_id,
         CASE WHEN e.dernier_visa = 'renvoyee' THEN 'DOSSIER_RENVOYE' END,
         CASE WHEN e.dernier_visa = 'renvoyee' THEN
           jsonb_build_object('motif', (SELECT x.motif FROM visa_secretaire_general x
                                         WHERE x.demande_id = e.id ORDER BY x.id DESC LIMIT 1))
         END
    FROM e JOIN service_instructeur s ON s.code = e.service_registre
   WHERE e.statut IN ('recevable', 'en_instruction', 'avis_rendu')
     AND ((e.dernier_visa IS DISTINCT FROM 'transmise' AND e.instance_manquante)
          OR (e.statut IN ('recevable', 'avis_rendu') AND e.dernier_visa = 'renvoyee'))
  UNION ALL
  -- Profil de l'agent qui a demandé un complément resté sans réponse dans le délai.
  (SELECT DISTINCT ON (u.profil_id) 'sans-reponse', u.profil_id, NULL,
          jsonb_build_object('dateLimite', c.date_limite)
     FROM e JOIN complement c ON c.demande_id = e.id JOIN utilisateur u ON u.id = c.demande_par
    WHERE e.statut = 'complement_requis' AND c.repondu_le IS NULL AND c.clos_le IS NULL
      AND c.date_limite < now()
    ORDER BY u.profil_id, c.date_limite)
  UNION ALL
  -- Secrétaire général : dossier au parapheur.
  SELECT 'au-parapheur', p.id, NULL, NULL
    FROM e, profil p
   WHERE fn_au_parapheur(e.id) AND p.est_interne AND fn_profil_a_permission(p.id, 'VISER')
  UNION ALL
  -- Signataire du catalogue : décision attendue (hors titres attribués par décret).
  SELECT 'a-decider', e.signataire_profil_id,
         CASE WHEN e.visa_requis THEN 'DOSSIER_TRANSMIS' END,
         e.rejet_seul
    FROM e
   WHERE e.signataire_profil_id IS NOT NULL AND e.pret_decision AND NOT e.decret_requis
  UNION ALL
  -- Titre attribué par décret : le service qui porte le signataire (CPDM) enregistre la
  -- délibération du Conseil des ministres (seul le rejet motivé après un avis conforme
  -- défavorable)…
  SELECT 'conseil-ministres', e.signataire_profil_id, NULL, e.rejet_seul
    FROM e
   WHERE e.signataire_profil_id IS NOT NULL AND e.pret_decision AND e.decret_requis
     AND e.conseil_adopte IS NULL
  UNION ALL
  -- … puis le décret ; projet non adopté : seul le rejet motivé reste possible.
  SELECT 'decret', e.signataire_profil_id, NULL,
         CASE WHEN NOT e.conseil_adopte THEN jsonb_build_object('variante', 'rejet') END
    FROM e
   WHERE e.signataire_profil_id IS NOT NULL AND e.decret_requis
     AND ((e.pret_decision AND e.conseil_adopte IS NOT NULL) OR e.a_regulariser)
  UNION ALL
  -- Signataire du catalogue : document à signer et délivrer (hors titres attribués par décret).
  SELECT 'a-signer', e.signataire_profil_id, NULL, NULL
    FROM e
   WHERE e.signataire_profil_id IS NOT NULL AND e.statut = 'droits_payes' AND NOT e.decret_requis
  UNION ALL
  -- Titre attribué par décret : notice d'enregistrement à établir et délivrer.
  SELECT 'notice', e.signataire_profil_id, NULL, NULL
    FROM e
   WHERE e.signataire_profil_id IS NOT NULL AND e.statut = 'droits_payes' AND e.decret_requis
     AND e.decret_enregistre
$$;
REVOKE ALL ON FUNCTION fn_files_demande(bigint) FROM PUBLIC;

-- 4. Abrogation : autorité lue au catalogue (signataire de la fiche du dépôt) ----------------------
CREATE OR REPLACE FUNCTION fn_document_delivre_revocation() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  a acte_presidentiel;
  t titre_signataire;
BEGIN
  IF OLD.statut = 'non_valide' AND NEW.statut = 'valide' THEN
    RAISE EXCEPTION 'Un document révoqué ne redevient pas valide'
      USING ERRCODE = 'P0001', HINT = 'DOC-006';
  END IF;
  IF OLD.statut = 'valide' AND NEW.statut = 'non_valide' THEN
    IF fn_decret_requis(NEW.demande_id) THEN
      a := fn_acte_presidentiel(NEW.demande_id, 'abrogation');
      IF a.id IS NULL OR a.id::text IS DISTINCT FROM current_setting('emine.abrogation', true) THEN
        RAISE EXCEPTION 'Document % : attribué par décret, annulé par un décret d''abrogation seulement',
          NEW.numero USING ERRCODE = 'P0001', HINT = 'DOC-013';
      END IF;
      SELECT ts.* INTO t
        FROM demande d
        JOIN type_document td ON td.id = d.type_document_id
        LEFT JOIN version_document v ON v.id = d.version_document_id
        JOIN titre_signataire ts ON ts.libelle = fn_titre_officiel(COALESCE(v.signe_par, td.signe_par))
       WHERE d.id = NEW.demande_id;
      NEW.revoque_le := now();
      NEW.revoque_par := COALESCE(fn_current_user_id(), a.enregistre_par);
      NEW.revoque_autorite := t.libelle || ' (décret n° ' || a.numero || ' du '
                              || to_char(a.date_acte, 'DD/MM/YYYY') || ')';
      NEW.revoque_autorite_en := COALESCE(t.libelle_en, t.libelle) || ' (decree No. ' || a.numero
                                 || ' of ' || to_char(a.date_acte, 'DD/MM/YYYY') || ')';
      RETURN NEW;
    END IF;
    IF NOT fn_est_signataire_document(fn_current_user_id(), NEW.demande_id) THEN
      RAISE EXCEPTION 'Document % : seul son signataire l''annule', NEW.numero
        USING ERRCODE = 'P0001', HINT = 'PERM-001';
    END IF;
    NEW.revoque_le := now();
    NEW.revoque_par := fn_current_user_id();
    SELECT a2.fr, a2.en INTO NEW.revoque_autorite, NEW.revoque_autorite_en
      FROM fn_autorite_revocation(NEW.revoque_par, NEW.demande_id) a2;
  END IF;
  RETURN NEW;
END $$;

-- État de départ : files recalculées pour les dossiers en cours, sans notification.
UPDATE demande_file df SET sortie_le = now()
 WHERE df.sortie_le IS NULL
   AND NOT EXISTS (SELECT 1 FROM fn_files_demande(df.demande_id) m
                    WHERE m.groupe = df.groupe AND m.profil_id = df.profil_id);
INSERT INTO demande_file (demande_id, groupe, profil_id)
SELECT d.id, f.groupe, f.profil_id
  FROM demande d, fn_files_demande(d.id) f
 WHERE d.statut NOT IN ('brouillon', 'delivree', 'archivee', 'rejetee')
ON CONFLICT DO NOTHING;
