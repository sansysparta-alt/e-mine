-- e-mine · V55 — Circuit des titres attribués par décret présidentiel (lot 7, US-02.12, B2 ;
-- décisions L7 de docs/01 §3 et réponses du porteur du 02/12/2026).
--
-- Pour un document dont le signataire du catalogue est le Président de la République (PEI, PESI,
-- CM), après la transmission du Secrétaire général :
--   1. la CPDM (profil qui porte le signataire au catalogue, D4) enregistre la délibération du
--      Conseil des ministres : projet de décret adopté ou non, date, motif, copie jointe ;
--   2. projet adopté : elle enregistre le décret présidentiel (numéro, date, copie du décret signé
--      hors plateforme) ; c'est ce décret qui fait la décision favorable, jamais la plateforme ;
--      projet non adopté : seul le rejet motivé reste possible ;
--   3. droits payés, elle établit la notice d'enregistrement du titre (PDF scellé par le cachet
--      électronique de la plateforme, jamais au nom du Président) ;
--   4. un document présidentiel n'est jamais annulé par la plateforme : la CPDM enregistre le
--      décret d'abrogation, qui rend la notice non valide à la vérification publique.
-- Le Président et le Conseil des ministres n'ont pas de compte. Chaque acte est enregistré par un
-- agent, motivé quand il le faut, copie jointe, tracé, figé. Aucun statut ni transition nouveaux.
-- Notifications (US-07.8) : trois files de plus, chacune avec son événement.
-- Renvoi du Secrétaire général sur une fiche sans instance consultée : le dossier revient
-- désormais dans la file du service instructeur (point ouvert (c) d'US-07.8).

-- 1. Titre attribué par décret : porté par l'intitulé du signataire ---------------------------------
ALTER TABLE titre_signataire ADD COLUMN decret_presidentiel boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN titre_signataire.decret_presidentiel IS
  'Documents de ce signataire attribués par décret présidentiel, hors plateforme : la CPDM '
  'enregistre le Conseil des ministres et le décret, la plateforme délivre une notice (V55)';
UPDATE titre_signataire SET decret_presidentiel = true WHERE libelle = 'Président de la République';

-- Le signataire de la fiche du dépôt (figé dans la version) dit si le titre est attribué par décret.
CREATE FUNCTION fn_decret_requis(p_demande bigint) RETURNS boolean LANGUAGE sql STABLE AS
$$
  SELECT COALESCE((SELECT ts.decret_presidentiel FROM titre_signataire ts
                    WHERE ts.libelle = fn_titre_officiel(COALESCE(v.signe_par, td.signe_par))),
                  false)
    FROM demande d
    JOIN type_document td ON td.id = d.type_document_id
    LEFT JOIN version_document v ON v.id = d.version_document_id
   WHERE d.id = p_demande
$$;

-- 2. Actes présidentiels enregistrés ---------------------------------------------------------------
CREATE TABLE acte_presidentiel (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  demande_id      bigint NOT NULL REFERENCES demande(id),
  nature          text NOT NULL CHECK (nature IN ('conseil_ministres', 'decret', 'abrogation')),
  adopte          boolean,
  numero          text CHECK (numero IS NULL OR char_length(btrim(numero)) BETWEEN 3 AND 60),
  date_acte       date NOT NULL,
  motif           text CHECK (motif IS NULL OR char_length(btrim(motif)) BETWEEN 10 AND 2000),
  piece_jointe_id bigint NOT NULL REFERENCES piece_jointe(id),
  enregistre_par  bigint NOT NULL REFERENCES utilisateur(id),
  enregistre_le   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (demande_id, nature),
  -- Délibération : adoptée ou non, sans numéro ; décret et abrogation : numéro obligatoire.
  CHECK ((nature = 'conseil_ministres') = (adopte IS NOT NULL)),
  CHECK ((nature = 'conseil_ministres') = (numero IS NULL)),
  -- Délibération et abrogation motivées ; le décret porte son numéro et sa date.
  CHECK (nature = 'decret' OR motif IS NOT NULL)
);
COMMENT ON TABLE acte_presidentiel IS
  'Délibération du Conseil des ministres, décret présidentiel et décret d''abrogation, enregistrés '
  'par la CPDM avec leur copie (V55, US-02.12)';
CREATE INDEX ix_acte_presidentiel_demande ON acte_presidentiel (demande_id);

CREATE FUNCTION fn_acte_presidentiel(p_demande bigint, p_nature text) RETURNS acte_presidentiel
LANGUAGE sql STABLE AS
$$
  SELECT a.* FROM acte_presidentiel a WHERE a.demande_id = p_demande AND a.nature = p_nature
$$;

-- L'agent connecté porte-t-il le signataire présidentiel de la demande (profil du catalogue, D4) ?
CREATE FUNCTION fn_porte_signataire(p_utilisateur bigint, p_demande bigint) RETURNS boolean
LANGUAGE sql STABLE AS
$$
  SELECT EXISTS (SELECT 1 FROM demande d JOIN utilisateur u ON u.profil_id = d.signataire_profil_id
                  WHERE d.id = p_demande AND u.id = p_utilisateur)
$$;

CREATE FUNCTION fn_acte_presidentiel_controle() RETURNS trigger LANGUAGE plpgsql AS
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
    IF v_conseil.id IS NULL OR NOT v_conseil.adopte
       OR NOT COALESCE(fn_attend_decision(NEW.demande_id), false) THEN
      RAISE EXCEPTION 'Demande % : décret sans délibération adoptée du Conseil des ministres',
        NEW.demande_id USING ERRCODE = 'P0001', HINT = 'DEM-019';
    END IF;
    IF NEW.date_acte < v_conseil.date_acte THEN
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
CREATE TRIGGER trg_acte_presidentiel_controle BEFORE INSERT ON acte_presidentiel
  FOR EACH ROW EXECUTE FUNCTION fn_acte_presidentiel_controle();
CREATE TRIGGER trg_acte_presidentiel_fige BEFORE UPDATE OR DELETE ON acte_presidentiel
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
CREATE TRIGGER trg_acte_presidentiel_audit AFTER INSERT ON acte_presidentiel
  FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE TRIGGER trg_acte_presidentiel_garde_action BEFORE INSERT ON acte_presidentiel
  FOR EACH ROW EXECUTE FUNCTION fn_garde_action_dossier();

ALTER TABLE acte_presidentiel ENABLE ROW LEVEL SECURITY;
CREATE POLICY acte_presidentiel_acces ON acte_presidentiel TO emine_app
  USING (fn_est_interne()) WITH CHECK (fn_est_interne());
CREATE POLICY acte_presidentiel_lecture ON acte_presidentiel FOR SELECT TO emine_readonly
  USING (true);
GRANT SELECT, INSERT ON acte_presidentiel TO emine_app;
GRANT SELECT ON acte_presidentiel TO emine_readonly;

-- 3. Décision favorable : seulement par l'enregistrement du décret --------------------------------
CREATE FUNCTION fn_demande_decision_decret() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF OLD.statut IN ('recevable', 'avis_rendu') AND NEW.statut = 'decision'
     AND fn_decret_requis(NEW.id)
     AND (fn_acte_presidentiel(NEW.id, 'decret')).id IS NULL THEN
    RAISE EXCEPTION 'Demande % : titre attribué par décret présidentiel, décret non enregistré',
      NEW.id USING ERRCODE = 'P0001', HINT = 'DEM-018';
  END IF;
  -- Délibération non adoptée : seul le rejet motivé reste possible (aucune décision automatique).
  RETURN NEW;
END $$;
CREATE TRIGGER trg_demande_decision_decret BEFORE UPDATE OF statut ON demande
  FOR EACH ROW EXECUTE FUNCTION fn_demande_decision_decret();

-- 4. Abrogation : le décret d'abrogation rend la notice non valide ---------------------------------
CREATE FUNCTION fn_acte_presidentiel_abroger() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  PERFORM set_config('emine.abrogation', NEW.id::text, true);
  UPDATE document_delivre
     SET statut = 'non_valide',
         motif_invalidation = 'Abrogé par le décret n° ' || NEW.numero || ' du '
                              || to_char(NEW.date_acte, 'DD/MM/YYYY') || ' : ' || NEW.motif
   WHERE demande_id = NEW.demande_id AND statut = 'valide';
  PERFORM set_config('emine.abrogation', '', true);
  RETURN NULL;
END $$;
CREATE TRIGGER trg_acte_presidentiel_abroger AFTER INSERT ON acte_presidentiel
  FOR EACH ROW WHEN (NEW.nature = 'abrogation') EXECUTE FUNCTION fn_acte_presidentiel_abroger();

-- Révocation (V35) : un document attribué par décret n'est jamais annulé par la plateforme ; seul
-- le décret d'abrogation enregistré le rend non valide (autorité : le Président de la République).
CREATE OR REPLACE FUNCTION fn_document_delivre_revocation() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  a acte_presidentiel;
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
      NEW.revoque_le := now();
      NEW.revoque_par := COALESCE(fn_current_user_id(), a.enregistre_par);
      NEW.revoque_autorite := 'Président de la République (décret n° ' || a.numero || ' du '
                              || to_char(a.date_acte, 'DD/MM/YYYY') || ')';
      NEW.revoque_autorite_en := 'President of the Republic (decree No. ' || a.numero || ' of '
                                 || to_char(a.date_acte, 'DD/MM/YYYY') || ')';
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

-- 5. Avancement public : les décrets sont des actes publics ; jamais le sens ni le motif de la
--    délibération, ni les copies. Même visibilité que la demande.
CREATE FUNCTION fn_actes_presidentiels_suivi(p_demande bigint)
RETURNS TABLE (decret_requis boolean, conseil_le timestamptz, decret_numero text,
               decret_date date, decret_le timestamptz, abrogation_numero text,
               abrogation_date date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT fn_decret_requis(d.id),
         (SELECT a.enregistre_le FROM acte_presidentiel a
           WHERE a.demande_id = d.id AND a.nature = 'conseil_ministres'),
         x.numero, x.date_acte, x.enregistre_le, y.numero, y.date_acte
    FROM demande d
    LEFT JOIN acte_presidentiel x ON x.demande_id = d.id AND x.nature = 'decret'
    LEFT JOIN acte_presidentiel y ON y.demande_id = d.id AND y.nature = 'abrogation'
   WHERE d.id = p_demande AND (fn_est_interne() OR d.demandeur_id = fn_current_user_id())
$$;
REVOKE ALL ON FUNCTION fn_actes_presidentiels_suivi(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_actes_presidentiels_suivi(bigint) TO emine_app;

-- Décret d'attribution et d'abrogation d'un document délivré, pour la vérification publique (code
-- du QR) : numéro et date seulement.
CREATE FUNCTION fn_decret_du_document(p_code text)
RETURNS TABLE (decret_numero text, decret_date date, abrogation_numero text,
               abrogation_date date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT x.numero, x.date_acte, y.numero, y.date_acte
    FROM document_delivre dd
    JOIN acte_presidentiel x ON x.demande_id = dd.demande_id AND x.nature = 'decret'
    LEFT JOIN acte_presidentiel y ON y.demande_id = dd.demande_id AND y.nature = 'abrogation'
   WHERE dd.code_qr = p_code
$$;
REVOKE ALL ON FUNCTION fn_decret_du_document(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_decret_du_document(text) TO emine_app;

-- Étape du circuit en cours (listes et frise, V51) : Conseil des ministres puis décret.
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
         END
    FROM demande d
   WHERE d.id = p_demande AND (fn_est_interne() OR d.demandeur_id = fn_current_user_id())
$$;

-- 6. Notifications aux agents (US-07.8) : trois files, trois événements ---------------------------
INSERT INTO notification_evenement (modele, libelle_fr, libelle_en, sms, email, interne,
                                    destinataire, ordre) VALUES
  ('CONSEIL_MINISTRES_A_ENREGISTRER', 'Délibération du Conseil des ministres à enregistrer',
   'Council of Ministers deliberation to record', false, true, true, 'agent', 1009),
  ('DECRET_A_ENREGISTRER', 'Décret présidentiel à enregistrer', 'Presidential decree to record',
   false, true, true, 'agent', 1010),
  ('NOTICE_A_DELIVRER', 'Notice d’enregistrement du titre à délivrer',
   'Title registration notice to issue', false, true, true, 'agent', 1013);

-- Ordre du circuit sur l'écran des canaux (figé par trigger, V54) : reprise ponctuelle.
ALTER TABLE notification_evenement DISABLE TRIGGER USER;
UPDATE notification_evenement e SET ordre = v.ordre
  FROM (VALUES ('DECISION_ATTENDUE', 1011), ('DOCUMENT_A_SIGNER', 1012),
               ('REMBOURSEMENT_VALIDE', 1014), ('REMBOURSEMENT_REFUSE', 1015))
       AS v(modele, ordre)
 WHERE e.modele = v.modele;
ALTER TABLE notification_evenement ENABLE TRIGGER USER;

-- Tables des files en lecture seule pour l'application (V53) : écrites ici par la migration.
INSERT INTO file_a_traiter (groupe, permission, modele, ordre) VALUES
  ('conseil-ministres', 'INSTRUIRE', 'CONSEIL_MINISTRES_A_ENREGISTRER', 8),
  ('decret',            'INSTRUIRE', 'DECRET_A_ENREGISTRER',            9),
  ('notice',            'INSTRUIRE', 'NOTICE_A_DELIVRER',               10);

-- Files du dossier (V53) : titres présidentiels, et renvoi du Secrétaire général sur une fiche
-- sans instance consultée (le dossier revient au service instructeur).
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
   WHERE e.signataire_profil_id IS NOT NULL AND e.pret_decision AND e.decret_requis
     AND e.conseil_adopte IS NOT NULL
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
$$;
REVOKE ALL ON FUNCTION fn_files_demande(bigint) FROM PUBLIC;

CREATE CONSTRAINT TRIGGER trg_acte_presidentiel_files AFTER INSERT ON acte_presidentiel
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_files_apres_changement();

-- 7. État de départ : files recalculées pour les dossiers en cours, sans notification (ils sont
--    déjà visibles dans « À traiter ») : sorties notées, entrées ajoutées.
UPDATE demande_file df SET sortie_le = now()
 WHERE df.sortie_le IS NULL
   AND NOT EXISTS (SELECT 1 FROM fn_files_demande(df.demande_id) m
                    WHERE m.groupe = df.groupe AND m.profil_id = df.profil_id);
INSERT INTO demande_file (demande_id, groupe, profil_id)
SELECT d.id, f.groupe, f.profil_id
  FROM demande d, fn_files_demande(d.id) f
 WHERE d.statut NOT IN ('brouillon', 'delivree', 'archivee', 'rejetee')
ON CONFLICT DO NOTHING;
