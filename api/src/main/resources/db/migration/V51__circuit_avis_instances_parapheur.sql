-- e-mine · V51 — Avis des instances consultées et parapheur du Secrétaire général (lot 7, US-02.13
-- et partie « avis » de B2 ; décision L7-Q8 de docs/01 §3, réponses du porteur du 02/12/2026).
--
-- 1. Un agent du service instructeur de la fiche (CPDM ou DNM, service_registre de la version du
--    dépôt) enregistre l'avis de chaque instance requise : sens, date, motif et copie jointe (pièce
--    jointe interne, jamais visible du demandeur). Un avis enregistré ne se modifie pas.
-- 2. Pour un document du Ministre ou du Président, le Secrétaire général vise le dossier une fois
--    tous les avis enregistrés : il le transmet au signataire, ou le renvoie au service instructeur
--    avec un motif ; le service le lui présente de nouveau. Il ne signe rien.
-- 3. Garde en base : le signataire ne décide (favorable ou rejet) qu'avec tous les avis des
--    instances et, s'il est requis, après la transmission du Secrétaire général ; un avis conforme
--    défavorable (Comité technique des titres) n'ouvre que le rejet motivé.
-- Tout est tracé (journal d'audit) ; les statuts de la demande ne changent pas (aucune transition
-- nouvelle, aucune transition contournée).

-- 1. Services instructeurs : profil de leurs agents -----------------------------------------------
CREATE TABLE service_instructeur (
  code       text PRIMARY KEY CHECK (code IN ('CPDM', 'DNM')),
  profil_id  smallint NOT NULL REFERENCES profil(id),
  libelle_fr text NOT NULL,
  libelle_en text NOT NULL
);
COMMENT ON TABLE service_instructeur IS
  'Service qui instruit une fiche (service_registre) et profil de ses agents (V51)';
INSERT INTO service_instructeur (code, profil_id, libelle_fr, libelle_en)
SELECT 'CPDM', p.id, 'Guichet unique (CPDM)', 'One-stop shop (CPDM)' FROM profil p WHERE p.code = 'GUICHET'
UNION ALL
SELECT 'DNM', p.id, 'Direction nationale des Mines', 'National Directorate of Mines'
  FROM profil p WHERE p.code = 'DNM';
CREATE TRIGGER trg_service_instructeur_audit AFTER INSERT OR UPDATE ON service_instructeur
  FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE TRIGGER trg_service_instructeur_nodelete BEFORE DELETE ON service_instructeur
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
GRANT SELECT ON service_instructeur TO emine_readonly;

-- L'utilisateur est-il un agent du service qui instruit la demande (fiche du dépôt) ?
CREATE FUNCTION fn_est_agent_instructeur(p_utilisateur bigint, p_demande bigint)
RETURNS boolean LANGUAGE sql STABLE AS
$$
  SELECT EXISTS (
    SELECT 1
      FROM demande d
      JOIN version_document v ON v.id = d.version_document_id
      JOIN service_instructeur s ON s.code = v.service_registre
      JOIN utilisateur u ON u.id = p_utilisateur AND u.profil_id = s.profil_id
     WHERE d.id = p_demande)
$$;

-- 2. Copies des avis : pièces jointes internes, invisibles du demandeur ---------------------------
ALTER TABLE piece_jointe ADD COLUMN interne boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN piece_jointe.interne IS
  'Pièce de travail du Ministère (copie d''un avis d''instance), jamais visible du demandeur (V51)';
DROP POLICY piece_jointe_acces ON piece_jointe;
CREATE POLICY piece_jointe_acces ON piece_jointe TO emine_app
  USING (fn_est_interne()
         OR (NOT interne
             AND EXISTS (SELECT 1 FROM demande d
                          WHERE d.id = piece_jointe.demande_id
                            AND d.demandeur_id = fn_current_user_id())))
  WITH CHECK (fn_est_interne()
         OR (NOT interne
             AND EXISTS (SELECT 1 FROM demande d
                          WHERE d.id = piece_jointe.demande_id
                            AND d.demandeur_id = fn_current_user_id())));

-- 3. Règles de la demande : celles de la fiche de son dépôt ---------------------------------------
CREATE FUNCTION fn_instances_requises(p_demande bigint) RETURNS smallint[] LANGUAGE sql STABLE AS
$$
  SELECT COALESCE(v.avis_instances, '{}')
    FROM demande d LEFT JOIN version_document v ON v.id = d.version_document_id
   WHERE d.id = p_demande
$$;

CREATE FUNCTION fn_visa_requis(p_demande bigint) RETURNS boolean LANGUAGE sql STABLE AS
$$
  SELECT COALESCE(v.visa_secretaire_general, false)
    FROM demande d LEFT JOIN version_document v ON v.id = d.version_document_id
   WHERE d.id = p_demande
$$;

-- La demande attend la décision du signataire : « avis rendu », ou « recevable » sans avis
-- technique requis (même règle que RegleDecision).
CREATE FUNCTION fn_attend_decision(p_demande bigint) RETURNS boolean LANGUAGE sql STABLE AS
$$
  SELECT d.statut = 'avis_rendu'
         OR (d.statut = 'recevable' AND cardinality(fn_avis_requis(d.id)) = 0)
    FROM demande d WHERE d.id = p_demande
$$;

-- 4. Avis des instances ---------------------------------------------------------------------------
CREATE TABLE avis_instance (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  demande_id      bigint NOT NULL REFERENCES demande(id),
  instance_id     smallint NOT NULL REFERENCES instance_avis(id),
  favorable       boolean NOT NULL,
  date_avis       date NOT NULL,
  motif           text NOT NULL CHECK (char_length(btrim(motif)) BETWEEN 10 AND 2000),
  piece_jointe_id bigint NOT NULL REFERENCES piece_jointe(id),
  enregistre_par  bigint NOT NULL REFERENCES utilisateur(id),
  enregistre_le   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (demande_id, instance_id)
);
COMMENT ON TABLE avis_instance IS
  'Avis d''une instance consultée sans compte, enregistré par le service instructeur avec sa copie (V51)';

CREATE FUNCTION fn_avis_instances_manquants(p_demande bigint) RETURNS integer LANGUAGE sql STABLE AS
$$
  SELECT count(*)::integer
    FROM unnest(fn_instances_requises(p_demande)) AS r(instance_id)
   WHERE NOT EXISTS (SELECT 1 FROM avis_instance a
                      WHERE a.demande_id = p_demande AND a.instance_id = r.instance_id)
$$;

-- 5. Parapheur du Secrétaire général --------------------------------------------------------------
CREATE TABLE visa_secretaire_general (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  demande_id bigint NOT NULL REFERENCES demande(id),
  action     text NOT NULL CHECK (action IN ('transmise', 'renvoyee', 'presentee')),
  motif      text CHECK (motif IS NULL OR char_length(btrim(motif)) BETWEEN 10 AND 2000),
  auteur_id  bigint NOT NULL REFERENCES utilisateur(id),
  le         timestamptz NOT NULL DEFAULT now(),
  CHECK (action <> 'renvoyee' OR motif IS NOT NULL)
);
COMMENT ON TABLE visa_secretaire_general IS
  'Parapheur du Secrétaire général : transmission au signataire, renvoi motivé au service '
  'instructeur, nouvelle présentation par ce service (V51)';
CREATE INDEX ix_visa_sg_demande ON visa_secretaire_general (demande_id, id DESC);

CREATE FUNCTION fn_dernier_visa(p_demande bigint) RETURNS text LANGUAGE sql STABLE AS
$$
  SELECT action FROM visa_secretaire_general WHERE demande_id = p_demande ORDER BY id DESC LIMIT 1
$$;

-- Au parapheur : visa requis, décision attendue, tous les avis des instances enregistrés, et ni
-- transmis ni renvoyé depuis la dernière présentation.
CREATE FUNCTION fn_au_parapheur(p_demande bigint) RETURNS boolean LANGUAGE sql STABLE AS
$$
  SELECT fn_visa_requis(p_demande) AND fn_attend_decision(p_demande)
         AND fn_avis_instances_manquants(p_demande) = 0
         AND COALESCE(fn_dernier_visa(p_demande), 'presentee') = 'presentee'
$$;

-- 6. Gardes ---------------------------------------------------------------------------------------
CREATE FUNCTION fn_avis_instance_controle() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  v_statut statut_demande;
BEGIN
  SELECT d.statut INTO v_statut FROM demande d WHERE d.id = NEW.demande_id;
  IF NOT (NEW.instance_id = ANY (fn_instances_requises(NEW.demande_id))) THEN
    RAISE EXCEPTION 'Demande % : avis de cette instance non requis', NEW.demande_id
      USING ERRCODE = 'P0001', HINT = 'DEM-016';
  END IF;
  IF v_statut NOT IN ('recevable', 'en_instruction', 'avis_rendu')
     OR fn_dernier_visa(NEW.demande_id) = 'transmise' THEN
    RAISE EXCEPTION 'Demande % : les avis ne s''enregistrent plus à cette étape', NEW.demande_id
      USING ERRCODE = 'P0001', HINT = 'DEM-001';
  END IF;
  IF fn_current_user_id() IS NOT NULL THEN
    IF NOT fn_a_permission('INSTRUIRE')
       OR NOT fn_est_agent_instructeur(fn_current_user_id(), NEW.demande_id) THEN
      RAISE EXCEPTION 'Demande % : avis enregistré par le service instructeur seulement',
        NEW.demande_id USING ERRCODE = 'P0001', HINT = 'DEM-016';
    END IF;
    NEW.enregistre_par := fn_current_user_id();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM piece_jointe p
                  WHERE p.id = NEW.piece_jointe_id AND p.demande_id = NEW.demande_id
                    AND p.interne AND p.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Demande % : copie de l''avis introuvable', NEW.demande_id
      USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  IF NEW.date_avis > fn_aujourdhui_conakry() THEN
    RAISE EXCEPTION 'Date de l''avis dans le futur' USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  NEW.enregistre_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER trg_avis_instance_controle BEFORE INSERT ON avis_instance
  FOR EACH ROW EXECUTE FUNCTION fn_avis_instance_controle();
CREATE TRIGGER trg_avis_instance_fige BEFORE UPDATE OR DELETE ON avis_instance
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
CREATE TRIGGER trg_avis_instance_audit AFTER INSERT ON avis_instance
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

CREATE FUNCTION fn_visa_controle() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  v_dernier text := fn_dernier_visa(NEW.demande_id);
BEGIN
  IF NOT fn_visa_requis(NEW.demande_id) OR NOT fn_attend_decision(NEW.demande_id) THEN
    RAISE EXCEPTION 'Demande % : pas au parapheur du Secrétaire général', NEW.demande_id
      USING ERRCODE = 'P0001', HINT = 'DEM-014';
  END IF;
  IF NEW.action IN ('transmise', 'renvoyee') THEN
    IF NOT fn_au_parapheur(NEW.demande_id) THEN
      RAISE EXCEPTION 'Demande % : avis manquants, ou dossier déjà visé', NEW.demande_id
        USING ERRCODE = 'P0001', HINT = 'DEM-014';
    END IF;
    IF fn_current_user_id() IS NOT NULL AND NOT fn_a_permission('VISER') THEN
      RAISE EXCEPTION 'Seul le Secrétaire général vise le dossier'
        USING ERRCODE = 'P0001', HINT = 'PERM-001';
    END IF;
  ELSE
    IF v_dernier IS DISTINCT FROM 'renvoyee' THEN
      RAISE EXCEPTION 'Demande % : dossier non renvoyé par le Secrétaire général', NEW.demande_id
        USING ERRCODE = 'P0001', HINT = 'DEM-014';
    END IF;
    IF fn_current_user_id() IS NOT NULL
       AND (NOT fn_a_permission('INSTRUIRE')
            OR NOT fn_est_agent_instructeur(fn_current_user_id(), NEW.demande_id)) THEN
      RAISE EXCEPTION 'Demande % : présentée par le service instructeur seulement', NEW.demande_id
        USING ERRCODE = 'P0001', HINT = 'DEM-016';
    END IF;
  END IF;
  IF fn_current_user_id() IS NOT NULL THEN
    NEW.auteur_id := fn_current_user_id();
  END IF;
  NEW.le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER trg_visa_sg_controle BEFORE INSERT ON visa_secretaire_general
  FOR EACH ROW EXECUTE FUNCTION fn_visa_controle();
CREATE TRIGGER trg_visa_sg_fige BEFORE UPDATE OR DELETE ON visa_secretaire_general
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
CREATE TRIGGER trg_visa_sg_audit AFTER INSERT ON visa_secretaire_general
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

-- Décision du signataire (favorable ou rejet) : avis des instances, parapheur, avis conforme. Le
-- trigger s'exécute après celui des avis techniques (V13, ordre alphabétique des noms) : un dossier
-- sans ses avis techniques est d'abord refusé pour eux (DEM-011).
CREATE FUNCTION fn_demande_circuit_decision() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF OLD.statut IN ('recevable', 'avis_rendu') AND NEW.statut IN ('decision', 'rejetee') THEN
    IF fn_avis_instances_manquants(NEW.id) > 0 THEN
      RAISE EXCEPTION 'Demande % : avis des instances consultées manquants', NEW.id
        USING ERRCODE = 'P0001', HINT = 'DEM-013';
    END IF;
    IF fn_visa_requis(NEW.id) AND fn_dernier_visa(NEW.id) IS DISTINCT FROM 'transmise' THEN
      RAISE EXCEPTION 'Demande % : non transmise par le Secrétaire général', NEW.id
        USING ERRCODE = 'P0001', HINT = 'DEM-014';
    END IF;
    IF NEW.statut = 'decision'
       AND EXISTS (SELECT 1 FROM avis_instance a JOIN instance_avis i ON i.id = a.instance_id
                    WHERE a.demande_id = NEW.id AND i.conforme AND NOT a.favorable) THEN
      RAISE EXCEPTION 'Demande % : avis conforme défavorable, seul le rejet motivé est possible',
        NEW.id USING ERRCODE = 'P0001', HINT = 'DEM-015';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_demande_decision_circuit BEFORE UPDATE OF statut ON demande
  FOR EACH ROW EXECUTE FUNCTION fn_demande_circuit_decision();

-- 7. Droit « viser » du Secrétaire général (il consulte tout, vise, ne signe ni n'instruit) -------
INSERT INTO permission (code, libelle)
VALUES ('VISER', 'Viser les dossiers avant la décision du signataire (parapheur)');
INSERT INTO profil_permission (profil_id, permission_id)
SELECT p.id, pm.id FROM profil p, permission pm
 WHERE p.code = 'SECRETAIRE_GENERAL' AND pm.code = 'VISER';

-- 8. Réservé aux profils internes ; le demandeur ne voit que l'avancement (fonction ci-dessous) ---
ALTER TABLE avis_instance ENABLE ROW LEVEL SECURITY;
CREATE POLICY avis_instance_acces ON avis_instance TO emine_app
  USING (fn_est_interne()) WITH CHECK (fn_est_interne());
CREATE POLICY avis_instance_lecture ON avis_instance FOR SELECT TO emine_readonly USING (true);
ALTER TABLE visa_secretaire_general ENABLE ROW LEVEL SECURITY;
CREATE POLICY visa_sg_acces ON visa_secretaire_general TO emine_app
  USING (fn_est_interne()) WITH CHECK (fn_est_interne());
CREATE POLICY visa_sg_lecture ON visa_secretaire_general FOR SELECT TO emine_readonly USING (true);

-- Avancement du circuit pour la frise (US-07.6), lisible par qui voit la demande : nombres et
-- dates seulement, jamais le sens ni le motif des avis.
CREATE FUNCTION fn_circuit_instances(p_demande bigint)
RETURNS TABLE (instances_requises integer, instances_enregistrees integer,
               dernier_avis_le timestamptz, visa_requis boolean, dernier_visa text,
               transmise_le timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT cardinality(fn_instances_requises(d.id)),
         (SELECT count(*)::integer FROM avis_instance a WHERE a.demande_id = d.id),
         (SELECT max(a.enregistre_le) FROM avis_instance a WHERE a.demande_id = d.id),
         fn_visa_requis(d.id),
         fn_dernier_visa(d.id),
         (SELECT max(x.le) FROM visa_secretaire_general x
           WHERE x.demande_id = d.id AND x.action = 'transmise')
    FROM demande d
   WHERE d.id = p_demande AND (fn_est_interne() OR d.demandeur_id = fn_current_user_id())
$$;
REVOKE ALL ON FUNCTION fn_circuit_instances(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_circuit_instances(bigint) TO emine_app;

-- Étape du circuit en cours d'une demande qui attend la décision (listes et frise, US-07.6) :
-- « avis-instances » tant qu'un avis manque, « renvoi » quand le Secrétaire général a renvoyé le
-- dossier au service instructeur, « visa » tant qu'il ne l'a pas transmis, vide sinon. Même
-- visibilité que la demande.
CREATE FUNCTION fn_circuit_etape_en_cours(p_demande bigint) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT CASE
           WHEN fn_avis_instances_manquants(d.id) > 0 THEN 'avis-instances'
           WHEN fn_visa_requis(d.id) AND fn_dernier_visa(d.id) = 'renvoyee' THEN 'renvoi'
           WHEN fn_visa_requis(d.id) AND fn_dernier_visa(d.id) IS DISTINCT FROM 'transmise'
             THEN 'visa'
         END
    FROM demande d
   WHERE d.id = p_demande AND (fn_est_interne() OR d.demandeur_id = fn_current_user_id())
$$;
REVOKE ALL ON FUNCTION fn_circuit_etape_en_cours(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_circuit_etape_en_cours(bigint) TO emine_app;
