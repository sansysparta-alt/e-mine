-- e-mine · V44 — Catalogue selon le décret D/2014/012 (lot 7, US-02.11 ; décisions L7 de docs/01 §3).
--
-- 1. La fiche versionnée reçoit quatre champs gouvernés : le sigle officiel affiché partout (PR,
--    PESI, AECP… ; le code technique à 3 lettres reste et n'est jamais renommé, L7-Q4), la catégorie
--    du catalogue (distincte du circuit de traitement, le workflow), le service qui tient le registre
--    (CPDM ou DNM) et la mention « valeurs provisoires » (pièces, délais et frais à confirmer par le
--    Ministère).
-- 2. Les titres de signataire du décret : « Président de la République » (décrets en Conseil des
--    ministres, signés hors plateforme ; le guichet unique, la CPDM, enregistre le décret à l'étape
--    de signature, L7-Q8) et « Directeur national des Mines » (R10 ; « Directeur général » n'existe
--    pas, il désignait le Directeur national des Mines).
-- 3. Le catalogue : 12 nouvelles fiches (PEI, PESI, CM, ARC, AECP, AECT, AUSC, AERM, carte de
--    prospecteur et 3 fiches d'explosifs civils ; la 4e, importation-transport-manutention-stockage,
--    complète la famille, L7-Q2) et une nouvelle version de chaque fiche existante (sigle, catégorie,
--    registre, signataire) ; COR reste dans « Autres services du Ministère » (L7-Q5). Le retrait de
--    PEX et de CAR (remplacées) vient avec la reprise des tests et des données de démonstration sur
--    les fiches du décret (B1c), par une version suivante motivée.
--
-- Textes français avec l'apostrophe typographique ’ (charte T3, recette du lot 6-ter).
-- Même circuit qu'une modification du catalogue (V18, V26) : nouvelles versions publiées, motif écrit,
-- journal d'audit. Faute d'utilisateur connecté dans une migration, les contrôles de droits sont
-- suspendus le temps de l'écriture. Pièces, délais et frais des nouvelles fiches : valeurs provisoires,
-- signalées comme telles, à confirmer par le Ministère. Les circuits du décret (avis du Comité
-- technique, de la Commission nationale, Service juridique, décret) viennent avec US-02.12 : d'ici là,
-- les titres de la CPDM suivent le circuit « Titres miniers » et les autorisations de la DNM celui de
-- l'exploitation artisanale.

-- 1. Champs de la fiche ------------------------------------------------------------------------
ALTER TABLE version_document
  ADD COLUMN sigle               text,
  ADD COLUMN categorie           text,
  ADD COLUMN service_registre    text,
  ADD COLUMN valeurs_provisoires boolean NOT NULL DEFAULT false;
ALTER TABLE type_document
  ADD COLUMN sigle               text,
  ADD COLUMN categorie           text,
  ADD COLUMN service_registre    text,
  ADD COLUMN valeurs_provisoires boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN version_document.sigle IS
  'Sigle officiel affiché (PR, PESI, AECP…) ; le code technique à 3 lettres ne change jamais (V44)';
COMMENT ON COLUMN version_document.categorie IS
  'Catégorie du catalogue : TITRES_CPDM, AUTORISATIONS_DNM, EXPLOSIFS, AUTRES (V44)';
COMMENT ON COLUMN version_document.service_registre IS 'Service qui tient le registre : CPDM ou DNM (V44)';
COMMENT ON COLUMN version_document.valeurs_provisoires IS
  'Pièces, délai et frais provisoires, à confirmer par le Ministère (V44)';

-- Reprise des versions existantes (champs nouveaux seulement), puis contraintes.
ALTER TABLE version_document DISABLE TRIGGER USER;
UPDATE version_document v
   SET sigle = td.code,
       categorie = CASE WHEN td.code IN ('PEX', 'PRE') THEN 'TITRES_CPDM'
                        WHEN td.code IN ('CAR', 'PRC', 'AEA') THEN 'AUTORISATIONS_DNM'
                        ELSE 'AUTRES' END,
       service_registre = CASE WHEN td.code IN ('PEX', 'PRE', 'CES') THEN 'CPDM' ELSE 'DNM' END
  FROM type_document td
 WHERE td.id = v.type_document_id;
ALTER TABLE version_document ENABLE TRIGGER USER;
UPDATE type_document td
   SET sigle = v.sigle, categorie = v.categorie, service_registre = v.service_registre
  FROM version_document v
 WHERE v.type_document_id = td.id AND v.statut = 'publiee';

ALTER TABLE version_document
  ALTER COLUMN sigle SET NOT NULL,
  ALTER COLUMN categorie SET NOT NULL,
  ALTER COLUMN service_registre SET NOT NULL,
  ADD CONSTRAINT version_document_sigle_check CHECK (sigle ~ '^[A-Z]{2,5}(-[A-Z]{1,4})?$'),
  ADD CONSTRAINT version_document_categorie_check
    CHECK (categorie IN ('TITRES_CPDM', 'AUTORISATIONS_DNM', 'EXPLOSIFS', 'AUTRES')),
  ADD CONSTRAINT version_document_service_registre_check CHECK (service_registre IN ('CPDM', 'DNM'));
ALTER TABLE type_document
  ALTER COLUMN sigle SET NOT NULL,
  ALTER COLUMN categorie SET NOT NULL,
  ALTER COLUMN service_registre SET NOT NULL,
  ADD CONSTRAINT type_document_sigle_check CHECK (sigle ~ '^[A-Z]{2,5}(-[A-Z]{1,4})?$'),
  ADD CONSTRAINT type_document_categorie_check
    CHECK (categorie IN ('TITRES_CPDM', 'AUTORISATIONS_DNM', 'EXPLOSIFS', 'AUTRES')),
  ADD CONSTRAINT type_document_service_registre_check CHECK (service_registre IN ('CPDM', 'DNM'));
-- Un sigle désigne un seul document en vigueur ou retiré (jamais deux fiches sous le même sigle).
CREATE UNIQUE INDEX type_document_sigle_key ON type_document (sigle);

-- 2. Une version proposée ne se modifie pas, nouveaux champs compris ; la publication les recopie.
CREATE OR REPLACE FUNCTION fn_version_document_figee() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF (NEW.sigle, NEW.categorie, NEW.service_registre, NEW.valeurs_provisoires)
     IS DISTINCT FROM (OLD.sigle, OLD.categorie, OLD.service_registre, OLD.valeurs_provisoires) THEN
    RAISE EXCEPTION 'Version % : une version proposée ne se modifie pas', OLD.id
      USING ERRCODE = 'P0001', HINT = 'DOC-009';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_version_document_fige_v44 BEFORE UPDATE ON version_document
  FOR EACH ROW EXECUTE FUNCTION fn_version_document_figee();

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
         valeurs_provisoires = NEW.valeurs_provisoires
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

-- 3. Titres de signataire du décret ---------------------------------------------------------------
INSERT INTO titre_signataire (libelle, profil_id, ordre, libelle_en)
SELECT 'Président de la République', p.id, 5, 'President of the Republic'
  FROM profil p WHERE p.code = 'GUICHET';
INSERT INTO titre_signataire (libelle, profil_id, ordre, libelle_en)
SELECT 'Directeur national des Mines', p.id, 6, 'National Director of Mines'
  FROM profil p WHERE p.code = 'DIRECTEUR';

-- 4. Catalogue ------------------------------------------------------------------------------------
ALTER TABLE version_document DISABLE TRIGGER trg_version_document_controle;
ALTER TABLE version_document DISABLE TRIGGER trg_version_document_tarifs;
ALTER TABLE version_document DISABLE TRIGGER trg_version_document_publier_tarifs;

-- 4a. Nouvelles fiches : document, version 1 publiée, avis, barème provisoire.
CREATE TEMPORARY TABLE v44_nouvelles (
  code text, sigle text, libelle_fr text, libelle_en text, categorie text, registre text,
  workflow text, signe_par text, instruit_par text, instruit_par_en text, delai smallint,
  frais bigint, droits bigint, titre boolean, renouvelable boolean, avis text[], pieces text,
  pieces_en text
) ON COMMIT DROP;
INSERT INTO v44_nouvelles VALUES
  ('PEI', 'PEI', 'Permis d’exploitation industrielle', 'Industrial mining licence',
   'TITRES_CPDM', 'CPDM', 'TITRES', 'Président de la République', 'Guichet unique (CPDM)',
   'One-stop shop (CPDM)', 60, 5000000, 15000000, true, true, '{DNM,INSPECTEUR}',
   'Étude de faisabilité, Étude d’impact environnemental et social, Plan de restauration, Statuts de la société',
   'Feasibility study, Environmental and social impact assessment, Restoration plan, Company articles of association'),
  ('PSI', 'PESI', 'Permis d’exploitation semi-industrielle', 'Semi-industrial mining licence',
   'TITRES_CPDM', 'CPDM', 'TITRES', 'Président de la République', 'Guichet unique (CPDM)',
   'One-stop shop (CPDM)', 60, 4000000, 10000000, true, true, '{DNM,INSPECTEUR}',
   'Étude de faisabilité, Étude d’impact environnemental et social, Statuts de la société, Extrait du registre du commerce',
   'Feasibility study, Environmental and social impact assessment, Company articles of association, Trade register extract'),
  ('CMI', 'CM', 'Concession minière', 'Mining concession',
   'TITRES_CPDM', 'CPDM', 'TITRES', 'Président de la République', 'Guichet unique (CPDM)',
   'One-stop shop (CPDM)', 60, 6000000, 25000000, true, true, '{DNM,INSPECTEUR}',
   'Étude de faisabilité, Étude d’impact environnemental et social, Plan de restauration, Capacités techniques et financières',
   'Feasibility study, Environmental and social impact assessment, Restoration plan, Technical and financial capacity'),
  ('ARC', 'ARC', 'Autorisation de recherche de carrières', 'Quarry exploration authorisation',
   'AUTORISATIONS_DNM', 'DNM', 'ARTISANAL', 'Directeur national des Mines',
   'Direction nationale des Mines', 'National Directorate of Mines', 30, 1500000, 2000000, true,
   false, '{DNM}', 'Programme de travaux, Carte de la zone, Pièce d’identité ou statuts',
   'Work programme, Map of the area, Identity document or articles of association'),
  ('ACP', 'AECP', 'Autorisation d’exploitation de carrières permanentes',
   'Permanent quarry operating authorisation', 'AUTORISATIONS_DNM', 'DNM', 'ARTISANAL', 'Ministre',
   'Direction nationale des Mines', 'National Directorate of Mines', 30, 2500000, 5000000, true,
   true, '{DNM}', 'Plan de carrière, Accord foncier, Étude d’impact environnemental',
   'Quarry plan, Land agreement, Environmental impact assessment'),
  ('ACT', 'AECT', 'Autorisation d’exploitation de carrières temporaires',
   'Temporary quarry operating authorisation', 'AUTORISATIONS_DNM', 'DNM', 'ARTISANAL',
   'Directeur national des Mines', 'Direction nationale des Mines', 'National Directorate of Mines',
   20, 1500000, 3000000, true, false, '{DNM}', 'Plan de carrière, Accord foncier, Durée des travaux',
   'Quarry plan, Land agreement, Duration of the works'),
  ('AUS', 'AUSC', 'Autorisation d’utilisation de substances chimiques',
   'Chemical substances authorisation', 'AUTORISATIONS_DNM', 'DNM', 'ARTISANAL',
   'Directeur national des Mines', 'Direction nationale des Mines', 'National Directorate of Mines',
   30, 1000000, 2000000, false, true, '{DNM}',
   'Liste des substances, Plan de stockage et de transport, Plan de traitement des rejets',
   'List of substances, Storage and transport plan, Waste treatment plan'),
  ('ARM', 'AERM', 'Autorisation d’exploitation des rejets, haldes, terrils et résidus',
   'Authorisation to work tailings, dumps and residues', 'AUTORISATIONS_DNM', 'DNM', 'ARTISANAL',
   'Directeur national des Mines', 'Direction nationale des Mines', 'National Directorate of Mines',
   30, 1500000, 3000000, false, false, '{DNM}',
   'Localisation des rejets, Méthode de traitement, Étude d’impact environnemental',
   'Location of the residues, Processing method, Environmental impact assessment'),
  ('CPR', 'CP', 'Carte de prospecteur', 'Prospector card',
   'AUTORISATIONS_DNM', 'DNM', 'ARTISANAL', 'Directeur national des Mines',
   'Direction nationale des Mines', 'National Directorate of Mines', 10, 200000, NULL, false,
   true, '{}', 'Pièce d’identité, Photo d’identité, Zone de prospection',
   'Identity document, Identity photo, Prospecting area'),
  ('EXI', 'AEXP', 'Autorisation d’importation, de transport, de manutention et de stockage d’explosifs',
   'Authorisation to import, transport, handle and store explosives', 'EXPLOSIFS', 'DNM',
   'ARTISANAL', 'Ministre', 'Direction nationale des Mines', 'National Directorate of Mines', 30,
   2000000, 4000000, false, true, '{DNM}',
   'Quantités et types d’explosifs, Plan du dépôt de stockage, Agrément du transporteur',
   'Quantities and types of explosives, Storage depot plan, Carrier approval'),
  ('EXA', 'AEXP-A', 'Autorisation d’achat d’explosifs', 'Authorisation to purchase explosives',
   'EXPLOSIFS', 'DNM', 'ARTISANAL', 'Directeur national des Mines', 'Direction nationale des Mines',
   'National Directorate of Mines', 15, 500000, 1000000, false, false, '{DNM}',
   'Quantités et types d’explosifs, Autorisation de stockage, Usage prévu',
   'Quantities and types of explosives, Storage authorisation, Intended use'),
  ('EXD', 'AEXP-D', 'Autorisation de construction d’un dépôt de stockage d’explosifs',
   'Authorisation to build an explosives storage depot', 'EXPLOSIFS', 'DNM', 'ARTISANAL',
   'Directeur national des Mines', 'Direction nationale des Mines', 'National Directorate of Mines',
   30, 1000000, 2000000, false, false, '{DNM}',
   'Plan du dépôt, Étude de sécurité, Accord foncier',
   'Depot plan, Safety study, Land agreement'),
  ('EXB', 'AEXP-B', 'Carte de boutefeu', 'Blaster card',
   'EXPLOSIFS', 'DNM', 'ARTISANAL', 'Directeur national des Mines', 'Direction nationale des Mines',
   'National Directorate of Mines', 15, 200000, NULL, false, true, '{}',
   'Pièce d’identité, Attestation de formation au tir, Photo d’identité',
   'Identity document, Blasting training certificate, Identity photo');

INSERT INTO type_document (code, libelle_fr, libelle_en, workflow_id, delai_jours, renouvelable,
                           genere_titre, pieces_cles, instruit_par, signe_par, actif,
                           signataire_profil_id, pieces_cles_en, instruit_par_en, sigle, categorie,
                           service_registre, valeurs_provisoires)
SELECT n.code, n.libelle_fr, n.libelle_en, w.id, n.delai, n.renouvelable, n.titre, n.pieces,
       n.instruit_par, n.signe_par, true, ts.profil_id, n.pieces_en, n.instruit_par_en, n.sigle,
       n.categorie, n.registre, true
  FROM v44_nouvelles n
  JOIN workflow w ON w.code = n.workflow
  JOIN titre_signataire ts ON ts.libelle = n.signe_par;

INSERT INTO version_document (type_document_id, numero, statut, libelle_fr, libelle_en, pieces_cles,
                              delai_jours, instruit_par, signe_par, signataire_profil_id,
                              avis_profils, actif, motif, proposee_le, decidee_le,
                              frais_dossier_gnf, droits_gnf, attestation_gnf, tarifs_date_effet,
                              pieces_cles_en, instruit_par_en, sigle, categorie, service_registre,
                              valeurs_provisoires)
SELECT td.id, 1, 'publiee', n.libelle_fr, n.libelle_en, n.pieces, n.delai, n.instruit_par,
       n.signe_par, td.signataire_profil_id,
       COALESCE((SELECT array_agg(p.id ORDER BY a.ordre)
                   FROM unnest(n.avis) WITH ORDINALITY AS a(code, ordre)
                   JOIN profil p ON p.code = a.code), '{}'),
       true,
       'Catalogue selon le décret D/2014/012 (décisions L7 du 30/11/2026) : nouvel acte. '
         || 'Pièces, délai et frais provisoires, à confirmer par le Ministère.',
       now(), now(), n.frais, n.droits, NULL, NULL, n.pieces_en, n.instruit_par_en, n.sigle,
       n.categorie, n.registre, true
  FROM v44_nouvelles n JOIN type_document td ON td.code = n.code;

INSERT INTO type_document_avis (type_document_id, profil_id, ordre)
SELECT td.id, p.id, a.ordre::smallint
  FROM v44_nouvelles n
  JOIN type_document td ON td.code = n.code
  CROSS JOIN LATERAL unnest(n.avis) WITH ORDINALITY AS a(code, ordre)
  JOIN profil p ON p.code = a.code;

INSERT INTO tarif (type_document_id, objet, montant_gnf, date_effet, version, valide_par)
SELECT td.id, o.objet::objet_paiement, o.montant, fn_aujourdhui_conakry(), 1,
       'Catalogue du décret D/2014/012 (V44), montant provisoire'
  FROM v44_nouvelles n
  JOIN type_document td ON td.code = n.code
  CROSS JOIN LATERAL (VALUES ('FRAIS_DOSSIER', n.frais), ('DROITS', n.droits)) AS o(objet, montant)
 WHERE o.montant IS NOT NULL;

-- 4b. Fiches existantes : une nouvelle version publiée de chacune (sigle, catégorie, registre,
--     signataire, retraits), le reste repris de la version en vigueur.
CREATE TEMPORARY TABLE v44_existantes (
  code text, sigle text, libelle_fr text, libelle_en text, categorie text, registre text,
  signe_par text, instruit_par text, instruit_par_en text, delai smallint, actif boolean,
  provisoire boolean, motif text
) ON COMMIT DROP;
INSERT INTO v44_existantes VALUES
  ('PRE', 'PR', NULL, NULL, 'TITRES_CPDM', 'CPDM', 'Ministre', 'Guichet unique (CPDM)',
   'One-stop shop (CPDM)', 30, true, true,
   'Décret D/2014/012 : sigle PR, instruit et enregistré par la CPDM, attribué dans les 30 jours.'),
  ('PRC', 'AR', 'Autorisation de reconnaissance', 'Reconnaissance authorisation',
   'AUTORISATIONS_DNM', 'DNM', 'Ministre', 'Direction nationale des Mines',
   'National Directorate of Mines', NULL, true, true,
   'Décret D/2014/012 : autorisation de reconnaissance (AR), enregistrée par la DNM, copie à la CPDM.'),
  ('AEA', 'AEA', NULL, NULL, 'AUTORISATIONS_DNM', 'DNM', 'Directeur national des Mines',
   'Direction nationale des Mines', 'National Directorate of Mines', NULL, true, true,
   'Décret D/2014/012 : autorisation instruite et enregistrée par la DNM.'),
  ('PEX', 'PEX', NULL, NULL, 'TITRES_CPDM', 'CPDM', NULL, NULL, NULL, NULL, NULL, false,
   'Décret D/2014/012 : sigle et catégorie du catalogue. Remplacé par PEI, PESI et CM : retrait '
     || 'par une version suivante (US-02.11, B1c).'),
  ('CAR', 'CAR', NULL, NULL, 'AUTORISATIONS_DNM', 'DNM', 'Directeur national des Mines', NULL, NULL,
   NULL, NULL, false,
   'Décret D/2014/012 : sigle, catégorie et intitulé du signataire. Remplacée par AECP et AECT : '
     || 'retrait par une version suivante (US-02.11, B1c).');
-- Autres services du Ministère : catégorie et intitulé officiel du Directeur national des Mines.
INSERT INTO v44_existantes
SELECT td.code, td.code, NULL, NULL, 'AUTRES', CASE WHEN td.code = 'CES' THEN 'CPDM' ELSE 'DNM' END,
       CASE WHEN v.signe_par IN ('Directeur national', 'Directeur général')
            THEN 'Directeur national des Mines' END,
       NULL, NULL, NULL, NULL, false,
       'Décret D/2014/012 : autre service du Ministère ; intitulé officiel du signataire (R10).'
  FROM type_document td
  JOIN version_document v ON v.type_document_id = td.id AND v.statut = 'publiee'
 WHERE td.code IN ('CES', 'AGC', 'COR', 'AEX', 'ARF', 'CCC', 'EXC', 'PME', 'KIM', 'CEX');

CREATE TEMPORARY TABLE v44_versions ON COMMIT DROP AS
SELECT v.*, e.sigle AS n_sigle, e.libelle_fr AS n_libelle_fr, e.libelle_en AS n_libelle_en,
       e.categorie AS n_categorie, e.registre AS n_registre, e.signe_par AS n_signe_par,
       e.instruit_par AS n_instruit_par, e.instruit_par_en AS n_instruit_par_en, e.delai AS n_delai,
       e.actif AS n_actif, e.provisoire AS n_provisoire, e.motif AS n_motif,
       (SELECT max(x.numero) FROM version_document x WHERE x.type_document_id = v.type_document_id)
         + 1 AS nouveau_numero
  FROM version_document v
  JOIN type_document td ON td.id = v.type_document_id
  JOIN v44_existantes e ON e.code = td.code
 WHERE v.statut = 'publiee';

UPDATE version_document v SET statut = 'remplacee' FROM v44_versions r WHERE v.id = r.id;

INSERT INTO version_document (type_document_id, numero, statut, libelle_fr, libelle_en, pieces_cles,
                              delai_jours, instruit_par, signe_par, signataire_profil_id,
                              avis_profils, actif, motif, proposee_le, decidee_le,
                              frais_dossier_gnf, droits_gnf, attestation_gnf, tarifs_date_effet,
                              pieces_cles_en, instruit_par_en, sigle, categorie, service_registre,
                              valeurs_provisoires)
SELECT r.type_document_id, r.nouveau_numero, 'publiee',
       replace(COALESCE(r.n_libelle_fr, r.libelle_fr), '''', '’'),
       COALESCE(r.n_libelle_en, r.libelle_en), replace(r.pieces_cles, '''', '’'),
       COALESCE(r.n_delai, r.delai_jours),
       replace(COALESCE(r.n_instruit_par, r.instruit_par), '''', '’'),
       COALESCE(r.n_signe_par, r.signe_par),
       COALESCE((SELECT ts.profil_id FROM titre_signataire ts WHERE ts.libelle = r.n_signe_par),
                r.signataire_profil_id),
       r.avis_profils, r.actif AND COALESCE(r.n_actif, true), r.n_motif, now(), now(), r.frais_dossier_gnf,
       r.droits_gnf, r.attestation_gnf, NULL, r.pieces_cles_en,
       COALESCE(r.n_instruit_par_en, r.instruit_par_en), r.n_sigle, r.n_categorie, r.n_registre,
       r.n_provisoire
  FROM v44_versions r;

-- La fiche en vigueur suit la version publiée (comme fn_version_document_publier).
UPDATE type_document td
   SET libelle_fr = v.libelle_fr, libelle_en = v.libelle_en, pieces_cles = v.pieces_cles,
       delai_jours = v.delai_jours,
       instruit_par = v.instruit_par, instruit_par_en = v.instruit_par_en, signe_par = v.signe_par,
       signataire_profil_id = v.signataire_profil_id, actif = v.actif, sigle = v.sigle,
       categorie = v.categorie, service_registre = v.service_registre,
       valeurs_provisoires = v.valeurs_provisoires
  FROM version_document v, v44_versions r
 WHERE v.type_document_id = r.type_document_id AND v.numero = r.nouveau_numero
   AND td.id = v.type_document_id;

UPDATE workflow w
   SET delai_min_jours = s.mini, delai_max_jours = s.maxi
  FROM (SELECT workflow_id, min(delai_jours) AS mini, max(delai_jours) AS maxi
          FROM type_document WHERE actif AND deleted_at IS NULL GROUP BY workflow_id) s
 WHERE s.workflow_id = w.id
   AND (w.delai_min_jours, w.delai_max_jours) IS DISTINCT FROM (s.mini, s.maxi);

ALTER TABLE version_document ENABLE TRIGGER trg_version_document_controle;
ALTER TABLE version_document ENABLE TRIGGER trg_version_document_tarifs;
ALTER TABLE version_document ENABLE TRIGGER trg_version_document_publier_tarifs;

-- 5. Intitulé officiel : « Directeur national » et « Directeur général » désignent le Directeur
--    national des Mines (R10, décret). Les agents prennent le titre officiel ; un document délivré
--    sous un ancien titre reste annulable par son signataire (V35 compare les intitulés officiels).
CREATE FUNCTION fn_titre_officiel(p_titre text) RETURNS text LANGUAGE sql IMMUTABLE AS
$$
  SELECT CASE WHEN p_titre IN ('Directeur national', 'Directeur général')
              THEN 'Directeur national des Mines' ELSE p_titre END
$$;

CREATE OR REPLACE FUNCTION fn_est_signataire_document(p_utilisateur bigint, p_demande bigint)
RETURNS boolean LANGUAGE sql STABLE AS
$$
  SELECT EXISTS (
    SELECT 1
      FROM utilisateur u
      JOIN demande d ON d.id = p_demande AND d.signataire_profil_id = u.profil_id
      LEFT JOIN version_document v ON v.id = d.version_document_id
     WHERE u.id = p_utilisateur
       AND (u.titre IS NULL OR v.signe_par IS NULL
            OR fn_titre_officiel(u.titre) = fn_titre_officiel(v.signe_par)))
$$;

UPDATE utilisateur SET titre = 'Directeur national des Mines'
 WHERE titre IN ('Directeur national', 'Directeur général');
