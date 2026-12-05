-- e-mine · V60 — Délais internes de la CPDM et de la DNM, droit attribué à un agent
-- (lot 7, US-02.16, PR A3 ; décision L7-Q7, docs/01 §3).
--
--   1. Deux droits : régler les délais internes de la DNM (profil Directeur, qui compte le
--      Directeur national) et ceux de la CPDM. Ce second droit n'est porté par aucun profil : il
--      est attribué par l'administrateur à un agent du guichet CPDM désigné, sans nouveau profil
--      (valeur provisoire, à confirmer par le Ministère). Attribution et retrait sont tracés.
--   2. Délai interne : une ligne par réglage (jamais modifiée), par fiche et par service. La
--      valeur en vigueur est la dernière ; un dossier garde la valeur de son dépôt
--      (fn_delai_interne à la date de dépôt). La somme des délais internes d'une fiche ne dépasse
--      jamais son délai légal (type_document.delai_jours, soumis à la gouvernance du catalogue).

-- 1. Droits ---------------------------------------------------------------------------------------
INSERT INTO permission (code, libelle) VALUES
  ('REGLER_DELAIS_DNM', 'Régler les délais internes de la DNM'),
  ('REGLER_DELAIS_CPDM', 'Régler les délais internes de la CPDM (droit attribué à un agent)');
INSERT INTO profil_permission (profil_id, permission_id)
SELECT p.id, pm.id FROM profil p, permission pm
 WHERE p.code = 'DIRECTEUR' AND pm.code = 'REGLER_DELAIS_DNM';

-- Droit attribué à un agent précis : seul le droit des délais internes de la CPDM peut l'être.
CREATE TABLE droit_attribue (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  utilisateur_id bigint NOT NULL REFERENCES utilisateur(id),
  permission     text NOT NULL CHECK (permission = 'REGLER_DELAIS_CPDM'),
  motif          text NOT NULL CHECK (char_length(btrim(motif)) BETWEEN 10 AND 2000),
  attribue_par   bigint NOT NULL REFERENCES utilisateur(id),
  attribue_le    timestamptz NOT NULL DEFAULT now(),
  retire_par     bigint REFERENCES utilisateur(id),
  retire_le      timestamptz,
  motif_retrait  text CHECK (motif_retrait IS NULL
                             OR char_length(btrim(motif_retrait)) BETWEEN 10 AND 2000),
  CHECK ((retire_le IS NULL) = (retire_par IS NULL)),
  CHECK ((retire_le IS NULL) = (motif_retrait IS NULL))
);
COMMENT ON TABLE droit_attribue IS
  'Droit attribué par l''administrateur à un agent désigné, sans nouveau profil (V60, L7-Q7)';
CREATE UNIQUE INDEX ux_droit_attribue_actif ON droit_attribue (utilisateur_id, permission)
  WHERE retire_le IS NULL;

-- Le profil connecté, ou l'agent désigné, a-t-il ce droit ? (remplace la fonction de V18)
CREATE OR REPLACE FUNCTION fn_a_permission(p_code text) RETURNS boolean LANGUAGE sql STABLE AS
$$
  SELECT EXISTS (SELECT 1 FROM utilisateur u
                   JOIN profil_permission pp ON pp.profil_id = u.profil_id
                   JOIN permission pm ON pm.id = pp.permission_id
                  WHERE u.id = fn_current_user_id() AND pm.code = p_code)
      OR EXISTS (SELECT 1 FROM droit_attribue d
                  WHERE d.utilisateur_id = fn_current_user_id()
                    AND d.permission = p_code AND d.retire_le IS NULL)
$$;

-- Droits attribués à un agent, lus à la connexion, avant que la session porte son identité (la RLS
-- ne montrerait rien) : fonction du propriétaire, qui ne rend que les codes de cet agent.
CREATE FUNCTION fn_droits_attribues(p_utilisateur bigint) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT COALESCE(array_agg(d.permission), '{}') FROM droit_attribue d
   WHERE d.utilisateur_id = p_utilisateur AND d.retire_le IS NULL
$$;
REVOKE ALL ON FUNCTION fn_droits_attribues(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_droits_attribues(bigint) TO emine_app;

CREATE FUNCTION fn_droit_attribue_controle() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF NOT fn_a_permission('PARAMETRER') THEN
    RAISE EXCEPTION 'Droit PARAMETRER requis' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM utilisateur u JOIN profil p ON p.id = u.profil_id
                    WHERE u.id = NEW.utilisateur_id AND p.code = 'GUICHET'
                      AND u.statut = 'actif' AND u.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'Ce droit ne s''attribue qu''à un agent actif de la CPDM'
        USING ERRCODE = 'P0001', HINT = 'VAL-001';
    END IF;
    NEW.attribue_par := fn_current_user_id();
    NEW.attribue_le := now();
    NEW.retire_par := NULL; NEW.retire_le := NULL; NEW.motif_retrait := NULL;
  ELSE
    IF OLD.retire_le IS NOT NULL THEN
      RAISE EXCEPTION 'Droit déjà retiré' USING ERRCODE = 'P0001', HINT = 'VAL-001';
    END IF;
    IF (NEW.utilisateur_id, NEW.permission, NEW.motif, NEW.attribue_par, NEW.attribue_le)
       IS DISTINCT FROM (OLD.utilisateur_id, OLD.permission, OLD.motif, OLD.attribue_par,
                         OLD.attribue_le) THEN
      RAISE EXCEPTION 'Une attribution ne se modifie pas : on la retire'
        USING ERRCODE = 'P0001', HINT = 'VAL-001';
    END IF;
    NEW.retire_par := fn_current_user_id();
    NEW.retire_le := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_droit_attribue_controle BEFORE INSERT OR UPDATE ON droit_attribue
  FOR EACH ROW EXECUTE FUNCTION fn_droit_attribue_controle();
CREATE TRIGGER trg_droit_attribue_pas_de_suppression BEFORE DELETE ON droit_attribue
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
CREATE TRIGGER trg_droit_attribue_audit AFTER INSERT OR UPDATE ON droit_attribue
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

-- Lecture : l'agent voit ses droits (fn_a_permission) ; les agents internes voient la liste.
-- La RLS ne rappelle pas fn_a_permission (récursion).
ALTER TABLE droit_attribue ENABLE ROW LEVEL SECURITY;
CREATE POLICY droit_attribue_lecture ON droit_attribue FOR SELECT TO emine_app
  USING (utilisateur_id = fn_current_user_id() OR fn_est_interne());
CREATE POLICY droit_attribue_ecriture ON droit_attribue FOR INSERT TO emine_app
  WITH CHECK (fn_est_interne());
CREATE POLICY droit_attribue_retrait ON droit_attribue FOR UPDATE TO emine_app
  USING (fn_est_interne()) WITH CHECK (fn_est_interne());
CREATE POLICY droit_attribue_reporting ON droit_attribue FOR SELECT TO emine_readonly USING (true);
GRANT SELECT, INSERT ON droit_attribue TO emine_app;
GRANT UPDATE (motif_retrait, retire_par, retire_le) ON droit_attribue TO emine_app;
GRANT SELECT ON droit_attribue TO emine_readonly;

-- 2. Délais internes ------------------------------------------------------------------------------
CREATE TABLE delai_interne (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  type_document_id smallint NOT NULL REFERENCES type_document(id),
  service          text NOT NULL CHECK (service IN ('CPDM', 'DNM')),
  jours            smallint NOT NULL CHECK (jours BETWEEN 1 AND 365),
  motif            text NOT NULL CHECK (char_length(btrim(motif)) BETWEEN 10 AND 2000),
  fixe_par         bigint NOT NULL REFERENCES utilisateur(id),
  fixe_le          timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE delai_interne IS
  'Délais internes d''un service pour une fiche : un réglage par ligne, jamais modifié (V60)';
CREATE INDEX ix_delai_interne_courant ON delai_interne (type_document_id, service, fixe_le DESC);

-- Valeur d'un service pour une fiche à une date (NULL : aucun délai interne réglé).
CREATE FUNCTION fn_delai_interne(p_type smallint, p_service text, p_date timestamptz DEFAULT now())
RETURNS smallint LANGUAGE sql STABLE AS
$$
  SELECT d.jours FROM delai_interne d
   WHERE d.type_document_id = p_type AND d.service = p_service AND d.fixe_le <= p_date
   ORDER BY d.fixe_le DESC, d.id DESC LIMIT 1
$$;

CREATE FUNCTION fn_delai_interne_controle() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  v_legal  smallint;
  v_autre  smallint;
BEGIN
  IF NOT fn_a_permission(CASE NEW.service WHEN 'DNM' THEN 'REGLER_DELAIS_DNM'
                                          ELSE 'REGLER_DELAIS_CPDM' END) THEN
    RAISE EXCEPTION 'Droit de régler les délais internes de la % requis', NEW.service
      USING ERRCODE = '42501';
  END IF;
  SELECT delai_jours INTO v_legal FROM type_document WHERE id = NEW.type_document_id;
  v_autre := COALESCE(fn_delai_interne(NEW.type_document_id,
                        CASE NEW.service WHEN 'DNM' THEN 'CPDM' ELSE 'DNM' END), 0);
  IF NEW.jours + v_autre > v_legal THEN
    RAISE EXCEPTION 'Somme des délais internes (% jours) supérieure au délai légal (% jours)',
      NEW.jours + v_autre, v_legal USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  NEW.fixe_par := fn_current_user_id();
  NEW.fixe_le := now();
  RETURN NEW;
END $$;
CREATE TRIGGER trg_delai_interne_controle BEFORE INSERT ON delai_interne
  FOR EACH ROW EXECUTE FUNCTION fn_delai_interne_controle();
CREATE TRIGGER trg_delai_interne_fige BEFORE UPDATE OR DELETE ON delai_interne
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
CREATE TRIGGER trg_delai_interne_audit AFTER INSERT ON delai_interne
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

ALTER TABLE delai_interne ENABLE ROW LEVEL SECURITY;
CREATE POLICY delai_interne_lecture ON delai_interne FOR SELECT TO emine_app
  USING (fn_est_interne());
CREATE POLICY delai_interne_ecriture ON delai_interne FOR INSERT TO emine_app
  WITH CHECK (fn_est_interne());
CREATE POLICY delai_interne_reporting ON delai_interne FOR SELECT TO emine_readonly USING (true);
GRANT SELECT, INSERT ON delai_interne TO emine_app;
GRANT SELECT ON delai_interne TO emine_readonly;
