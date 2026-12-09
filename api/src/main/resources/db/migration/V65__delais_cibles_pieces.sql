-- e-mine · V65 — Délais cibles et pièces à joindre du catalogue (lot N1, US-02.11 ; décision du
-- porteur du projet du 08/12/2026). Valeurs provisoires, à confirmer par le Ministère.
--
-- Même circuit qu'une modification du catalogue (V18, V26, V50) : une nouvelle version publiée et
-- motivée de chaque fiche concernée ; les versions précédentes restent, une demande déjà déposée
-- garde la fiche de son dépôt (délai et pièces). Aucune pièce n'est retirée : les pièces nouvelles
-- s'ajoutent à la suite, deux pièces de l'autorisation de recherche de carrières changent de nom.
-- La virgule sépare les pièces : aucun libellé n'en contient. Faute d'utilisateur connecté dans une
-- migration, les contrôles de droits sont suspendus le temps de l'écriture ; barèmes repris tels
-- quels. Aucun délai interne n'est fixé par migration (V60) : rien à reprendre.

CREATE TEMPORARY TABLE v65_changements (
  code text PRIMARY KEY, delai smallint, ajout_fr text, ajout_en text, motif text NOT NULL
) ON COMMIT DROP;
INSERT INTO v65_changements VALUES
  ('PRE', 45, NULL, NULL, 'délai cible porté à 45 jours'),
  ('ACT', 30, NULL, NULL, 'délai cible porté à 30 jours'),
  ('EXD', 20, NULL, NULL, 'délai cible ramené à 20 jours'),
  ('EXB', 10, NULL, NULL, 'délai cible ramené à 10 jours'),
  ('PSI', NULL, E'Plan de restauration, Preuve de capital 100 % guinéen',
   'Restoration plan, Proof of 100% Guinean capital', 'pièces à joindre complétées'),
  ('CMI', NULL, 'Projet de convention minière', 'Draft mining agreement',
   'pièces à joindre complétées'),
  ('AUS', NULL, 'Fiches de sécurité', 'Safety data sheets', 'pièces à joindre complétées'),
  ('ARM', NULL, 'Étude des résidus, Plan de gestion environnementale',
   'Residue study, Environmental management plan', 'pièces à joindre complétées'),
  ('CPR', NULL, 'Justificatif d’activité de prospection', 'Proof of prospecting activity',
   'pièces à joindre complétées'),
  ('ARC', NULL, 'Accord foncier', 'Land agreement',
   'pièces à joindre complétées ; « Programme de travaux » devient « Plan de recherche » et '
     || '« Carte de la zone » devient « Périmètre de la zone »'),
  ('EXA', NULL, 'Fournisseur', 'Supplier', 'pièces à joindre complétées');

ALTER TABLE version_document DISABLE TRIGGER trg_version_document_controle;
ALTER TABLE version_document DISABLE TRIGGER trg_version_document_tarifs;
ALTER TABLE version_document DISABLE TRIGGER trg_version_document_publier_tarifs;

CREATE TEMPORARY TABLE v65_versions ON COMMIT DROP AS
SELECT v.*, td.code, c.delai AS n_delai, c.ajout_fr, c.ajout_en, c.motif AS n_motif,
       (SELECT max(x.numero) FROM version_document x WHERE x.type_document_id = v.type_document_id)
         + 1 AS nouveau_numero
  FROM version_document v
  JOIN type_document td ON td.id = v.type_document_id
  JOIN v65_changements c ON c.code = td.code
 WHERE v.statut = 'publiee';

-- Autorisation de recherche de carrières : deux pièces renommées, à la même place.
UPDATE v65_versions
   SET pieces_cles = replace(replace(pieces_cles, 'Programme de travaux', 'Plan de recherche'),
                             'Carte de la zone', 'Périmètre de la zone'),
       pieces_cles_en = replace(replace(pieces_cles_en, 'Work programme', 'Exploration plan'),
                                'Map of the area', 'Perimeter of the area')
 WHERE code = 'ARC';

UPDATE version_document v SET statut = 'remplacee' FROM v65_versions r WHERE v.id = r.id;

INSERT INTO version_document (type_document_id, numero, statut, libelle_fr, libelle_en, pieces_cles,
                              delai_jours, instruit_par, signe_par, signataire_profil_id,
                              avis_profils, actif, motif, proposee_le, decidee_le,
                              frais_dossier_gnf, droits_gnf, attestation_gnf, tarifs_date_effet,
                              pieces_cles_en, instruit_par_en, sigle, categorie, service_registre,
                              valeurs_provisoires, duree_validite_mois, avis_instances, date_effet)
SELECT type_document_id, nouveau_numero, 'publiee', libelle_fr, libelle_en,
       concat_ws(', ', pieces_cles, ajout_fr), COALESCE(n_delai, delai_jours), instruit_par,
       signe_par, signataire_profil_id, avis_profils, actif,
       'Mise à jour du catalogue du 08/12/2026 : ' || n_motif
         || '. Valeurs provisoires, à confirmer par le Ministère.',
       now(), now(), frais_dossier_gnf, droits_gnf, attestation_gnf, NULL,
       -- Sans traduction jusque-là, la fiche garde le repli sur le français.
       pieces_cles_en || COALESCE(', ' || ajout_en, ''), instruit_par_en, sigle, categorie,
       service_registre, true, duree_validite_mois, avis_instances, fn_aujourdhui_conakry()
  FROM v65_versions;

ALTER TABLE version_document ENABLE TRIGGER trg_version_document_controle;
ALTER TABLE version_document ENABLE TRIGGER trg_version_document_tarifs;
ALTER TABLE version_document ENABLE TRIGGER trg_version_document_publier_tarifs;

-- La fiche en vigueur suit la version publiée (comme fn_version_document_publier).
UPDATE type_document td
   SET delai_jours = v.delai_jours, pieces_cles = v.pieces_cles,
       pieces_cles_en = v.pieces_cles_en, valeurs_provisoires = v.valeurs_provisoires
  FROM version_document v, v65_versions r
 WHERE v.type_document_id = r.type_document_id AND v.numero = r.nouveau_numero
   AND td.id = v.type_document_id;

UPDATE workflow w
   SET delai_min_jours = s.mini, delai_max_jours = s.maxi
  FROM (SELECT workflow_id, min(delai_jours) AS mini, max(delai_jours) AS maxi
          FROM type_document WHERE actif AND deleted_at IS NULL GROUP BY workflow_id) s
 WHERE s.workflow_id = w.id
   AND (w.delai_min_jours, w.delai_max_jours) IS DISTINCT FROM (s.mini, s.maxi);
