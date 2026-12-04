-- e-mine · V61 — Organisation déclarée par l'investisseur, vérifiée par la CPDM
-- (lot 7, US-01.9, PR B1 ; décisions du porteur du 29/11/2026 et L7-Q11, docs/01 §3).
--
--   1. Organisation : capital social, état de vérification (à vérifier, vérifiée, refusée avec
--      motif). Seule la CPDM (guichet unique) décide ; toute modification des données par le
--      déclarant remet l'organisation « à vérifier » (aucune validation automatique).
--   2. Dirigeants (nom, fonction) et actionnaires (nom, nationalité, part en %), ceux-ci
--      obligatoires pour un permis d'exploitation semi-industrielle (capital 100 % guinéen, L7-Q11).
--   3. Pièces de l'organisation : statuts, extrait RCCM, répartition du capital (PDF, JPG, PNG, 10 Mo).
--   4. Une demande garde l'organisation de son dépôt (instantané `organisation_depot`).
--   Les organisations de démonstration, déjà utilisées avant cette PR, sont marquées vérifiées.
--   Les modifications sont tracées (journal d'audit).

-- 1. Organisation ---------------------------------------------------------------------------------
ALTER TABLE organisation
  ADD COLUMN capital_social bigint CHECK (capital_social IS NULL OR capital_social >= 0),
  ADD COLUMN statut_verification text NOT NULL DEFAULT 'a_verifier'
    CHECK (statut_verification IN ('a_verifier', 'verifiee', 'refusee')),
  ADD COLUMN verifiee_par bigint REFERENCES utilisateur(id),
  ADD COLUMN verifiee_le timestamptz,
  ADD COLUMN motif_refus text
    CHECK (motif_refus IS NULL OR char_length(btrim(motif_refus)) BETWEEN 10 AND 2000),
  ADD COLUMN declaree_par bigint REFERENCES utilisateur(id);
COMMENT ON COLUMN organisation.capital_social IS 'Capital social en GNF entiers (V61)';
COMMENT ON COLUMN organisation.statut_verification IS
  'Vérifiée par la CPDM avant d''être utilisée dans un dépôt ; aucune validation automatique (V61)';

-- Organisations existantes (démonstration) : déjà utilisées, marquées vérifiées sans auteur.
ALTER TABLE organisation DISABLE TRIGGER USER;
UPDATE organisation SET statut_verification = 'verifiee', verifiee_le = now();
ALTER TABLE organisation ENABLE TRIGGER USER;

ALTER TABLE organisation
  ADD CONSTRAINT ck_organisation_verification CHECK (
    (statut_verification = 'a_verifier') = (verifiee_le IS NULL)
    AND (statut_verification = 'refusee') = (motif_refus IS NOT NULL));

-- Garde : la décision de vérification revient à la CPDM ; le déclarant ne modifie que son
-- organisation, et toute modification de ses données la remet « à vérifier ».
CREATE FUNCTION fn_organisation_garde() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  v_cpdm boolean := EXISTS (SELECT 1 FROM utilisateur u JOIN profil p ON p.id = u.profil_id
                             WHERE u.id = fn_current_user_id() AND p.code = 'GUICHET');
BEGIN
  IF (NEW.statut_verification, NEW.verifiee_par, NEW.verifiee_le, NEW.motif_refus)
     IS DISTINCT FROM (OLD.statut_verification, OLD.verifiee_par, OLD.verifiee_le, OLD.motif_refus) THEN
    IF NEW.statut_verification = 'a_verifier' THEN
      -- Remise à vérifier (modification des données) : par le déclarant ou la CPDM.
      NEW.verifiee_par := NULL; NEW.verifiee_le := NULL; NEW.motif_refus := NULL;
    ELSIF NOT v_cpdm THEN
      RAISE EXCEPTION 'Seule la CPDM vérifie une organisation' USING ERRCODE = '42501';
    ELSE
      NEW.verifiee_par := fn_current_user_id();
      NEW.verifiee_le := now();
    END IF;
  ELSIF (NEW.raison_sociale, NEW.nif, NEW.rccm, NEW.type_org, NEW.adresse, NEW.prefecture_id,
         NEW.telephone, NEW.email, NEW.capital_social)
        IS DISTINCT FROM (OLD.raison_sociale, OLD.nif, OLD.rccm, OLD.type_org, OLD.adresse,
                          OLD.prefecture_id, OLD.telephone, OLD.email, OLD.capital_social)
        AND OLD.statut_verification <> 'a_verifier' AND NOT v_cpdm THEN
    NEW.statut_verification := 'a_verifier';
    NEW.verifiee_par := NULL; NEW.verifiee_le := NULL; NEW.motif_refus := NULL;
  END IF;
  IF NOT fn_est_interne() AND NOT EXISTS (SELECT 1 FROM utilisateur u
                                           WHERE u.id = fn_current_user_id()
                                             AND u.organisation_id = OLD.id) THEN
    RAISE EXCEPTION 'Cette organisation n''est pas la vôtre' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_organisation_garde BEFORE UPDATE ON organisation
  FOR EACH ROW EXECUTE FUNCTION fn_organisation_garde();
-- Les modifications sont déjà tracées par le trigger d'audit de la table (V1).

-- Une organisation nouvelle est toujours « à vérifier », quoi que demande l'insertion.
CREATE FUNCTION fn_organisation_nouvelle() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  NEW.statut_verification := 'a_verifier';
  NEW.verifiee_par := NULL; NEW.verifiee_le := NULL; NEW.motif_refus := NULL;
  NEW.declaree_par := COALESCE(NEW.declaree_par, fn_current_user_id());
  RETURN NEW;
END $$;
CREATE TRIGGER trg_organisation_nouvelle BEFORE INSERT ON organisation
  FOR EACH ROW EXECUTE FUNCTION fn_organisation_nouvelle();

-- 2. Dirigeants et actionnaires -------------------------------------------------------------------
CREATE TABLE organisation_dirigeant (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organisation_id bigint NOT NULL REFERENCES organisation(id),
  nom             text NOT NULL CHECK (char_length(btrim(nom)) BETWEEN 2 AND 120),
  fonction        text NOT NULL CHECK (char_length(btrim(fonction)) BETWEEN 2 AND 120),
  created_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);
CREATE INDEX ix_organisation_dirigeant ON organisation_dirigeant (organisation_id) WHERE deleted_at IS NULL;

-- Nationalité : code pays ISO 3166-1 alpha-2 ; GN = guinéenne (capital 100 % guinéen, L7-Q11).
CREATE TABLE organisation_actionnaire (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organisation_id bigint NOT NULL REFERENCES organisation(id),
  nom             text NOT NULL CHECK (char_length(btrim(nom)) BETWEEN 2 AND 120),
  nationalite     char(2) NOT NULL CHECK (nationalite ~ '^[A-Z]{2}$'),
  part_pourcent   numeric(5,2) NOT NULL CHECK (part_pourcent > 0 AND part_pourcent <= 100),
  created_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);
CREATE INDEX ix_organisation_actionnaire ON organisation_actionnaire (organisation_id) WHERE deleted_at IS NULL;

-- 3. Pièces de l'organisation ---------------------------------------------------------------------
CREATE TABLE organisation_piece (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organisation_id  bigint NOT NULL REFERENCES organisation(id),
  type_piece       text NOT NULL CHECK (type_piece IN ('statuts', 'extrait_rccm', 'repartition_capital')),
  nom_fichier      text NOT NULL,
  mime_type        text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  taille_octets    bigint NOT NULL CHECK (taille_octets BETWEEN 1 AND 10485760),
  empreinte_sha256 char(64) NOT NULL CHECK (empreinte_sha256 ~ '^[0-9a-f]{64}$'),
  stockage_cle     text NOT NULL UNIQUE,
  depose_par       bigint NOT NULL REFERENCES utilisateur(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz
);
CREATE INDEX ix_organisation_piece ON organisation_piece (organisation_id) WHERE deleted_at IS NULL;

-- Ces trois tables : agents internes, ou membres de l'organisation (utilisateur rattaché).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['organisation_dirigeant', 'organisation_actionnaire', 'organisation_piece'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY %I ON %I FOR ALL TO emine_app
      USING (fn_est_interne() OR organisation_id = (SELECT u.organisation_id FROM utilisateur u
                                                     WHERE u.id = fn_current_user_id()))
      WITH CHECK (fn_est_interne() OR organisation_id = (SELECT u.organisation_id FROM utilisateur u
                                                          WHERE u.id = fn_current_user_id()))$p$,
      t || '_acces', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT TO emine_readonly USING (true)', t || '_lecture', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION fn_audit()',
      'trg_' || t || '_audit', t);
  END LOOP;
END $$;
GRANT SELECT ON organisation_dirigeant, organisation_actionnaire, organisation_piece TO emine_readonly;

-- 4. Organisation du dépôt ------------------------------------------------------------------------
ALTER TABLE demande ADD COLUMN organisation_depot jsonb;
COMMENT ON COLUMN demande.organisation_depot IS
  'Organisation telle que déclarée au dépôt (raison sociale, NIF, RCCM, siège, capital, dirigeants, actionnaires) : une demande garde l''organisation de son dépôt (V61)';
