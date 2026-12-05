-- e-mine · V58 — Registres de la CPDM et de la DNM, récépissé de dépôt, recevabilité en français
-- (lot 7, US-02.16, PR A3 ; décisions L7-Q3 et L7-SC, docs/01 §3).
--
--   1. Registre : chaque service tient le sien (service de registre de la fiche du dépôt, V44).
--      Une ligne par dépôt et par document délivré, numérotée par la base dans l'ordre, par
--      registre et par année ; jamais modifiée ni supprimée.
--   2. Dépôt : enregistré au registre du service de la fiche dès le dépôt en ligne. Pour la CPDM,
--      au nom du Secrétariat central (L7-SC : rôle confié à la CPDM, sans nouveau profil). Le
--      récépissé de dépôt reprend cette ligne.
--   3. Copie de l'AR (L7-Q3) : l'autorisation de reconnaissance est délivrée et enregistrée par la
--      DNM ; sa copie est portée au registre de la CPDM, sans fiche à part.
--   4. Recevabilité en français : l'agent du guichet atteste que le dossier est rédigé en français
--      avant de le déclarer recevable (date de l'attestation conservée, tracée).

-- 1. Registres ------------------------------------------------------------------------------------
CREATE TABLE registre_entree (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  registre            text NOT NULL CHECK (registre IN ('CPDM', 'DNM')),
  annee               smallint NOT NULL,
  numero_ordre        integer NOT NULL CHECK (numero_ordre > 0),
  nature              text NOT NULL CHECK (nature IN ('depot', 'acte', 'copie')),
  demande_id          bigint NOT NULL REFERENCES demande(id),
  document_delivre_id bigint REFERENCES document_delivre(id),
  au_nom_de           text,
  enregistre_le       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (registre, annee, numero_ordre),
  CHECK ((nature = 'depot') = (document_delivre_id IS NULL))
);
COMMENT ON TABLE registre_entree IS
  'Registres de la CPDM et de la DNM : dépôts et documents délivrés, numérotés par la base (V58)';
COMMENT ON COLUMN registre_entree.nature IS
  'depot : demande déposée ; acte : document délivré ; copie : copie portée à un autre registre';
COMMENT ON COLUMN registre_entree.au_nom_de IS
  'Service au nom duquel la ligne est enregistrée (Secrétariat central pour la CPDM, L7-SC)';
CREATE UNIQUE INDEX ux_registre_entree_depot ON registre_entree (demande_id) WHERE nature = 'depot';
CREATE UNIQUE INDEX ux_registre_entree_document ON registre_entree (document_delivre_id, registre)
  WHERE document_delivre_id IS NOT NULL;
CREATE INDEX ix_registre_entree_liste ON registre_entree (registre, enregistre_le DESC);

-- Numéro d'ordre attribué par la base, dans l'ordre d'enregistrement (par registre et par année,
-- heure de Conakry).
CREATE FUNCTION fn_registre_entree_numero() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  NEW.annee := extract(year FROM NEW.enregistre_le AT TIME ZONE 'Africa/Conakry');
  PERFORM pg_advisory_xact_lock(hashtext('registre_entree:' || NEW.registre || ':' || NEW.annee));
  SELECT COALESCE(max(r.numero_ordre), 0) + 1 INTO NEW.numero_ordre
    FROM registre_entree r WHERE r.registre = NEW.registre AND r.annee = NEW.annee;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_registre_entree_numero BEFORE INSERT ON registre_entree
  FOR EACH ROW EXECUTE FUNCTION fn_registre_entree_numero();
CREATE TRIGGER trg_registre_entree_fige BEFORE UPDATE OR DELETE ON registre_entree
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
CREATE TRIGGER trg_registre_entree_audit AFTER INSERT ON registre_entree
  FOR EACH ROW EXECUTE FUNCTION fn_audit();

-- Lecture : agents internes ; le demandeur voit la ligne de dépôt de ses demandes (récépissé).
-- Écriture : seulement par les triggers ci-dessous (SECURITY DEFINER).
ALTER TABLE registre_entree ENABLE ROW LEVEL SECURITY;
CREATE POLICY registre_entree_acces ON registre_entree FOR SELECT TO emine_app
  USING (fn_est_interne()
         OR (nature = 'depot'
             AND EXISTS (SELECT 1 FROM demande d
                          WHERE d.id = registre_entree.demande_id
                            AND d.demandeur_id = fn_current_user_id())));
CREATE POLICY registre_entree_lecture ON registre_entree FOR SELECT TO emine_readonly USING (true);
GRANT SELECT ON registre_entree TO emine_app, emine_readonly;

-- Fiches dont le document délivré est aussi porté, en copie, à un autre registre (L7-Q3).
CREATE TABLE registre_copie (
  type_document_id smallint PRIMARY KEY REFERENCES type_document(id),
  registre         text NOT NULL CHECK (registre IN ('CPDM', 'DNM'))
);
COMMENT ON TABLE registre_copie IS
  'Copie d''un document délivré portée à un autre registre que celui de sa fiche (V58, L7-Q3)';
INSERT INTO registre_copie (type_document_id, registre)
SELECT td.id, 'CPDM' FROM type_document td WHERE td.code = 'PRC';
CREATE TRIGGER trg_registre_copie_audit AFTER INSERT OR UPDATE ON registre_copie
  FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE TRIGGER trg_registre_copie_nodelete BEFORE DELETE ON registre_copie
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
GRANT SELECT ON registre_copie TO emine_app, emine_readonly;

-- Service qui tient le registre d'une demande : celui de la fiche du dépôt.
CREATE FUNCTION fn_registre_demande(p_demande bigint) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT COALESCE(v.service_registre, td.service_registre)
    FROM demande d
    JOIN type_document td ON td.id = d.type_document_id
    LEFT JOIN version_document v ON v.id = d.version_document_id
   WHERE d.id = p_demande
$$;
REVOKE ALL ON FUNCTION fn_registre_demande(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_registre_demande(bigint) TO emine_app, emine_readonly;

-- 2. Dépôt enregistré (au nom du Secrétariat central pour la CPDM) ------------------------------
CREATE FUNCTION fn_registre_depot() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v_registre text;
BEGIN
  IF NEW.statut = 'deposee' AND (TG_OP = 'INSERT' OR OLD.statut = 'brouillon')
     AND NOT EXISTS (SELECT 1 FROM registre_entree r
                      WHERE r.demande_id = NEW.id AND r.nature = 'depot') THEN
    v_registre := fn_registre_demande(NEW.id);
    INSERT INTO registre_entree (registre, nature, demande_id, au_nom_de, enregistre_le)
    VALUES (v_registre, 'depot', NEW.id,
            CASE WHEN v_registre = 'CPDM' THEN 'Secrétariat central' END,
            COALESCE(NEW.date_depot, now()));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_demande_registre_depot AFTER INSERT OR UPDATE OF statut ON demande
  FOR EACH ROW EXECUTE FUNCTION fn_registre_depot();

-- 3. Document délivré enregistré, et copie portée à un autre registre ----------------------------
CREATE FUNCTION fn_registre_document() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v_registre text;
BEGIN
  IF NEW.demande_id IS NULL THEN
    RETURN NULL;
  END IF;
  v_registre := fn_registre_demande(NEW.demande_id);
  INSERT INTO registre_entree (registre, nature, demande_id, document_delivre_id, enregistre_le)
  VALUES (v_registre, 'acte', NEW.demande_id, NEW.id, NEW.delivre_le);
  INSERT INTO registre_entree (registre, nature, demande_id, document_delivre_id, enregistre_le)
  SELECT c.registre, 'copie', NEW.demande_id, NEW.id, NEW.delivre_le
    FROM registre_copie c
   WHERE c.type_document_id = NEW.type_document_id AND c.registre <> v_registre;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_document_delivre_registre AFTER INSERT ON document_delivre
  FOR EACH ROW EXECUTE FUNCTION fn_registre_document();

-- 4. Reprise : dépôts et documents existants, dans l'ordre de leur date -------------------------
INSERT INTO registre_entree (registre, nature, demande_id, au_nom_de, enregistre_le)
SELECT fn_registre_demande(d.id), 'depot', d.id,
       CASE WHEN fn_registre_demande(d.id) = 'CPDM' THEN 'Secrétariat central' END, d.date_depot
  FROM demande d
 WHERE d.date_depot IS NOT NULL AND d.statut <> 'brouillon'
 ORDER BY d.date_depot, d.id;
INSERT INTO registre_entree (registre, nature, demande_id, document_delivre_id, enregistre_le)
SELECT x.registre, x.nature, x.demande_id, x.id, x.delivre_le
  FROM (SELECT fn_registre_demande(dd.demande_id) AS registre, 'acte' AS nature, dd.demande_id,
               dd.id, dd.delivre_le
          FROM document_delivre dd WHERE dd.demande_id IS NOT NULL
        UNION ALL
        SELECT c.registre, 'copie', dd.demande_id, dd.id, dd.delivre_le
          FROM document_delivre dd JOIN registre_copie c ON c.type_document_id = dd.type_document_id
         WHERE dd.demande_id IS NOT NULL AND c.registre <> fn_registre_demande(dd.demande_id)) x
 ORDER BY x.delivre_le, x.id, x.nature;

-- 5. Recevabilité en français --------------------------------------------------------------------
ALTER TABLE demande ADD COLUMN francais_verifie_le timestamptz;
COMMENT ON COLUMN demande.francais_verifie_le IS
  'Recevabilité : l''agent du guichet atteste que le dossier est rédigé en français (V58)';
