-- e-mine · V50 — Avis des instances consultées et parapheur du Secrétaire général dans la fiche
-- (lot 7, US-02.13 et partie « avis » de B2 ; décision L7-Q8 de docs/01 §3, réponses du porteur
-- du 02/12/2026).
--
-- 1. Les instances consultées n'ont pas de compte sur la plateforme : Comité technique des titres
--    (avis conforme : défavorable, il n'ouvre que le rejet motivé), Commission nationale des Mines,
--    Service juridique. Leur avis est enregistré par un agent du service instructeur (V51).
-- 2. La fiche versionnée liste les instances dont l'avis est requis (avis_instances) : gouvernée
--    comme le reste de la fiche (proposée par l'administrateur, validée par le Ministre, figée au
--    dépôt avec la version de la demande). Jamais codée en dur (même esprit que D4).
-- 3. Le parapheur du Secrétaire général (visa_secretaire_general) suit le signataire : il est requis
--    pour tout document signé par le Ministre ou le Président de la République (référentiel des
--    intitulés de signataire), jamais pour le Directeur national des Mines. La version le recopie à
--    sa création : une demande garde la règle de son dépôt.
-- 4. Valeurs initiales, par une nouvelle version publiée et motivée des fiches concernées (comme
--    V44 et V46) : Comité technique sur toutes les fiches du décret (Titres miniers CPDM,
--    Autorisations DNM, Explosifs civils) ; Commission nationale pour PEI, PESI, CM et AECP ;
--    Service juridique pour tous les documents signés par le Ministre et pour PEI, PESI et CM. Les
--    demandes déjà déposées vont à leur terme avec la fiche de leur dépôt.

-- 1. Référentiel des instances consultées ---------------------------------------------------------
CREATE TABLE instance_avis (
  id         smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code       text NOT NULL UNIQUE CHECK (code ~ '^[A-Z_]+$'),
  libelle_fr text NOT NULL,
  libelle_en text NOT NULL,
  conforme   boolean NOT NULL DEFAULT false,
  ordre      smallint NOT NULL UNIQUE
);
COMMENT ON TABLE instance_avis IS
  'Instances consultées sans compte (Comité technique, Commission nationale, Service juridique) ; '
  'leur avis est enregistré par le service instructeur (V50, L7-Q8)';
COMMENT ON COLUMN instance_avis.conforme IS
  'Avis conforme : défavorable, il n''ouvre que le rejet motivé (Comité technique des titres)';

INSERT INTO instance_avis (code, libelle_fr, libelle_en, conforme, ordre) VALUES
  ('COMITE_TECHNIQUE', 'Comité technique des titres', 'Technical Committee on Mining Titles', true, 1),
  ('COMMISSION_NATIONALE', 'Commission nationale des Mines', 'National Mining Commission', false, 2),
  ('SERVICE_JURIDIQUE', 'Service juridique', 'Legal Department', false, 3);

CREATE TRIGGER trg_instance_avis_audit AFTER INSERT OR UPDATE ON instance_avis
  FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE TRIGGER trg_instance_avis_nodelete BEFORE DELETE ON instance_avis
  FOR EACH ROW EXECUTE FUNCTION fn_interdire_modification();
GRANT SELECT ON instance_avis TO emine_readonly;

-- 2. Champs de la fiche ---------------------------------------------------------------------------
ALTER TABLE version_document
  ADD COLUMN avis_instances          smallint[] NOT NULL DEFAULT '{}',
  ADD COLUMN visa_secretaire_general boolean NOT NULL DEFAULT false;
ALTER TABLE type_document
  ADD COLUMN avis_instances          smallint[] NOT NULL DEFAULT '{}',
  ADD COLUMN visa_secretaire_general boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN version_document.avis_instances IS
  'Instances consultées dont l''avis est requis avant la décision, dans l''ordre (instance_avis, V50)';
COMMENT ON COLUMN version_document.visa_secretaire_general IS
  'Parapheur du Secrétaire général avant la décision : recopié de l''intitulé du signataire (V50)';

ALTER TABLE titre_signataire ADD COLUMN visa_secretaire_general boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN titre_signataire.visa_secretaire_general IS
  'Les documents de ce signataire passent par le parapheur du Secrétaire général (V50, L7-Q8)';
UPDATE titre_signataire SET visa_secretaire_general = true
 WHERE libelle IN ('Ministre', 'Président de la République');

-- Une nouvelle version : instances connues, sans doublon ; parapheur selon le signataire.
CREATE FUNCTION fn_version_document_instances() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF EXISTS (SELECT 1 FROM unnest(NEW.avis_instances) AS a(id)
              WHERE NOT EXISTS (SELECT 1 FROM instance_avis i WHERE i.id = a.id)) THEN
    RAISE EXCEPTION 'Instance consultée inconnue' USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  IF cardinality(NEW.avis_instances)
     <> (SELECT count(DISTINCT x) FROM unnest(NEW.avis_instances) x) THEN
    RAISE EXCEPTION 'Une instance ne rend qu''un avis' USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  NEW.visa_secretaire_general := COALESCE(
    (SELECT ts.visa_secretaire_general FROM titre_signataire ts
      WHERE ts.libelle = fn_titre_officiel(NEW.signe_par)), false);
  RETURN NEW;
END $$;
CREATE TRIGGER trg_version_document_instances BEFORE INSERT ON version_document
  FOR EACH ROW EXECUTE FUNCTION fn_version_document_instances();

-- Une version proposée ne se modifie pas, nouveaux champs compris ; la publication les recopie.
CREATE OR REPLACE FUNCTION fn_version_document_figee() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF (NEW.sigle, NEW.categorie, NEW.service_registre, NEW.valeurs_provisoires,
      NEW.duree_validite_mois, NEW.avis_instances, NEW.visa_secretaire_general)
     IS DISTINCT FROM (OLD.sigle, OLD.categorie, OLD.service_registre, OLD.valeurs_provisoires,
                       OLD.duree_validite_mois, OLD.avis_instances, OLD.visa_secretaire_general) THEN
    RAISE EXCEPTION 'Version % : une version proposée ne se modifie pas', OLD.id
      USING ERRCODE = 'P0001', HINT = 'DOC-009';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION fn_version_document_publier() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
BEGIN
  UPDATE type_document
     SET libelle_fr = NEW.libelle_fr, libelle_en = NEW.libelle_en, pieces_cles = NEW.pieces_cles,
         delai_jours = NEW.delai_jours, instruit_par = NEW.instruit_par, signe_par = NEW.signe_par,
         signataire_profil_id = NEW.signataire_profil_id, actif = NEW.actif,
         pieces_cles_en = NEW.pieces_cles_en, instruit_par_en = NEW.instruit_par_en,
         sigle = NEW.sigle, categorie = NEW.categorie, service_registre = NEW.service_registre,
         valeurs_provisoires = NEW.valeurs_provisoires,
         duree_validite_mois = NEW.duree_validite_mois,
         avis_instances = NEW.avis_instances,
         visa_secretaire_general = NEW.visa_secretaire_general
   WHERE id = NEW.type_document_id;

  DELETE FROM type_document_avis
   WHERE type_document_id = NEW.type_document_id AND NOT (profil_id = ANY (NEW.avis_profils));
  INSERT INTO type_document_avis (type_document_id, profil_id, ordre)
  SELECT NEW.type_document_id, a.profil_id, a.ordre::smallint
    FROM unnest(NEW.avis_profils) WITH ORDINALITY AS a(profil_id, ordre)
  ON CONFLICT (type_document_id, profil_id) DO UPDATE SET ordre = EXCLUDED.ordre
   WHERE type_document_avis.ordre IS DISTINCT FROM EXCLUDED.ordre;

  UPDATE workflow w
     SET delai_min_jours = s.mini, delai_max_jours = s.maxi
    FROM (SELECT workflow_id, min(delai_jours) AS mini, max(delai_jours) AS maxi
            FROM type_document WHERE actif AND deleted_at IS NULL GROUP BY workflow_id) s
   WHERE s.workflow_id = w.id
     AND w.id = (SELECT workflow_id FROM type_document WHERE id = NEW.type_document_id)
     AND (w.delai_min_jours, w.delai_max_jours) IS DISTINCT FROM (s.mini, s.maxi);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION fn_version_document_publier() FROM PUBLIC;

-- Reprise des versions existantes (champ nouveau, encadrée comme V41 et V47) : le parapheur suit
-- l'intitulé du signataire de chaque version. Les demandes déjà déposées gardent leur version, mais
-- aucune n'exige d'avis d'instance : seules les nouvelles versions ci-dessous en demandent.
ALTER TABLE version_document DISABLE TRIGGER USER;
UPDATE version_document v
   SET visa_secretaire_general = ts.visa_secretaire_general
  FROM titre_signataire ts
 WHERE ts.libelle = fn_titre_officiel(v.signe_par) AND ts.visa_secretaire_general;
ALTER TABLE version_document ENABLE TRIGGER USER;

-- 3. Valeurs initiales : une nouvelle version publiée et motivée des fiches concernées --------------
ALTER TABLE version_document DISABLE TRIGGER trg_version_document_controle;
ALTER TABLE version_document DISABLE TRIGGER trg_version_document_tarifs;
ALTER TABLE version_document DISABLE TRIGGER trg_version_document_publier_tarifs;

CREATE TEMPORARY TABLE v50_versions ON COMMIT DROP AS
SELECT v.*, td.code,
       (SELECT max(x.numero) FROM version_document x WHERE x.type_document_id = v.type_document_id)
         + 1 AS nouveau_numero,
       ARRAY(SELECT i.id FROM instance_avis i
              WHERE (i.code = 'COMITE_TECHNIQUE' AND v.categorie <> 'AUTRES')
                 OR (i.code = 'COMMISSION_NATIONALE' AND td.code IN ('PEI', 'PSI', 'CMI', 'ACP'))
                 OR (i.code = 'SERVICE_JURIDIQUE'
                     AND (fn_titre_officiel(v.signe_par) = 'Ministre'
                          OR td.code IN ('PEI', 'PSI', 'CMI')))
              ORDER BY i.ordre)::smallint[] AS n_instances
  FROM version_document v
  JOIN type_document td ON td.id = v.type_document_id
 WHERE v.statut = 'publiee' AND v.actif AND td.deleted_at IS NULL;
DELETE FROM v50_versions WHERE cardinality(n_instances) = 0;

UPDATE version_document v SET statut = 'remplacee' FROM v50_versions r WHERE v.id = r.id;

INSERT INTO version_document (type_document_id, numero, statut, libelle_fr, libelle_en, pieces_cles,
                              delai_jours, instruit_par, signe_par, signataire_profil_id,
                              avis_profils, actif, motif, proposee_le, decidee_le,
                              frais_dossier_gnf, droits_gnf, attestation_gnf, tarifs_date_effet,
                              pieces_cles_en, instruit_par_en, sigle, categorie, service_registre,
                              valeurs_provisoires, duree_validite_mois, avis_instances)
SELECT r.type_document_id, r.nouveau_numero, 'publiee', r.libelle_fr, r.libelle_en, r.pieces_cles,
       r.delai_jours, r.instruit_par, r.signe_par, r.signataire_profil_id, r.avis_profils, true,
       'Décret D/2014/012 (décision L7-Q8) : avis requis de '
         || (SELECT string_agg(i.libelle_fr, ', ' ORDER BY i.ordre)
               FROM instance_avis i WHERE i.id = ANY (r.n_instances))
         || ', enregistrés par le service instructeur avec leur copie'
         || CASE WHEN r.visa_secretaire_general
                 THEN ' ; parapheur du Secrétaire général avant la décision' ELSE '' END
         || '.',
       now(), now(), r.frais_dossier_gnf, r.droits_gnf, r.attestation_gnf, NULL, r.pieces_cles_en,
       r.instruit_par_en, r.sigle, r.categorie, r.service_registre, r.valeurs_provisoires,
       r.duree_validite_mois, r.n_instances
  FROM v50_versions r;

ALTER TABLE version_document ENABLE TRIGGER trg_version_document_controle;
ALTER TABLE version_document ENABLE TRIGGER trg_version_document_tarifs;
ALTER TABLE version_document ENABLE TRIGGER trg_version_document_publier_tarifs;

-- La fiche en vigueur suit la version publiée (comme fn_version_document_publier).
UPDATE type_document td
   SET avis_instances = v.avis_instances, visa_secretaire_general = v.visa_secretaire_general
  FROM version_document v
 WHERE v.type_document_id = td.id AND v.statut = 'publiee'
   AND (td.avis_instances, td.visa_secretaire_general)
       IS DISTINCT FROM (v.avis_instances, v.visa_secretaire_general);
