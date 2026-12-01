-- e-mine · V46 — Retrait de PEX et CAR du catalogue (lot 7, US-02.11, décision L7-Q5).
-- Le décret D/2014/012 remplace le permis d'exploitation (PEX) par le permis d'exploitation
-- industrielle (PEI), semi-industrielle (PESI) et la concession minière (CM), et l'autorisation de
-- carrière (CAR) par les autorisations de carrières permanentes (AECP) et temporaires (AECT).
--
-- Même circuit qu'un retrait du catalogue (V18, V26) : une nouvelle version publiée de chaque fiche,
-- identique sauf « disponible à la demande », avec son motif ; rien n'est supprimé. Les demandes
-- déjà déposées vont à leur terme avec la fiche de leur dépôt ; les documents délivrés restent
-- valables et vérifiables.

ALTER TABLE version_document DISABLE TRIGGER trg_version_document_controle;
ALTER TABLE version_document DISABLE TRIGGER trg_version_document_tarifs;
ALTER TABLE version_document DISABLE TRIGGER trg_version_document_publier_tarifs;

CREATE TEMPORARY TABLE v46_retraits ON COMMIT DROP AS
SELECT v.*, td.code,
       (SELECT max(x.numero) FROM version_document x WHERE x.type_document_id = v.type_document_id)
         + 1 AS nouveau_numero
  FROM version_document v
  JOIN type_document td ON td.id = v.type_document_id
 WHERE td.code IN ('PEX', 'CAR') AND v.statut = 'publiee' AND v.actif;

UPDATE version_document v SET statut = 'remplacee' FROM v46_retraits r WHERE v.id = r.id;

INSERT INTO version_document (type_document_id, numero, statut, libelle_fr, libelle_en, pieces_cles,
                              delai_jours, instruit_par, signe_par, signataire_profil_id,
                              avis_profils, actif, motif, proposee_le, decidee_le,
                              frais_dossier_gnf, droits_gnf, attestation_gnf, tarifs_date_effet,
                              pieces_cles_en, instruit_par_en, sigle, categorie, service_registre,
                              valeurs_provisoires)
SELECT type_document_id, nouveau_numero, 'publiee', libelle_fr, libelle_en, pieces_cles,
       delai_jours, instruit_par, signe_par, signataire_profil_id, avis_profils, false,
       CASE code
         WHEN 'PEX' THEN 'Décret D/2014/012 : remplacé par le permis d’exploitation industrielle '
                         || '(PEI), semi-industrielle (PESI) et la concession minière (CM). '
                         || 'Les demandes déposées vont à leur terme.'
         ELSE 'Décret D/2014/012 : remplacée par les autorisations d’exploitation de carrières '
              || 'permanentes (AECP) et temporaires (AECT). Les demandes déposées vont à leur terme.'
       END,
       now(), now(), frais_dossier_gnf, droits_gnf, attestation_gnf, NULL, pieces_cles_en,
       instruit_par_en, sigle, categorie, service_registre, valeurs_provisoires
  FROM v46_retraits;

UPDATE type_document td SET actif = false FROM v46_retraits r WHERE td.id = r.type_document_id;
UPDATE workflow w
   SET delai_min_jours = s.mini, delai_max_jours = s.maxi
  FROM (SELECT workflow_id, min(delai_jours) AS mini, max(delai_jours) AS maxi
          FROM type_document WHERE actif AND deleted_at IS NULL GROUP BY workflow_id) s
 WHERE s.workflow_id = w.id
   AND (w.delai_min_jours, w.delai_max_jours) IS DISTINCT FROM (s.mini, s.maxi);

ALTER TABLE version_document ENABLE TRIGGER trg_version_document_controle;
ALTER TABLE version_document ENABLE TRIGGER trg_version_document_tarifs;
ALTER TABLE version_document ENABLE TRIGGER trg_version_document_publier_tarifs;
