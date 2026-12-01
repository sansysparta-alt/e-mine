-- e-mine · V47 — Durée de validité du document délivré (lot 7, US-02.14 ; décisions V1-12 et
-- L7-Q6 de docs/01 §3).
--
-- La fiche versionnée porte la durée de validité, en mois, du document qu'elle fait délivrer :
-- gouvernée comme le reste de la fiche (proposée, validée par le Ministre, figée au dépôt avec la
-- version de la demande). Vide = « à confirmer » : le document n'a pas de date de fin tant que le
-- Ministère ne l'a pas fixée. Valeurs initiales (L7-Q6) : PEI 15 ans, PESI 5 ans, celle du titre ;
-- PR, CM et AR à confirmer (pages 11 à 56 du décret manquantes) ; 6 mois pour les autres.
--
-- Le document délivré porte sa date de fin (valide_jusqu_au, heure de Conakry), calculée par l'API
-- à la délivrance (RegleValidite, même règle pour le PDF) ; la vérification publique affiche
-- « expiré » après cette date.

ALTER TABLE version_document
  ADD COLUMN duree_validite_mois smallint CHECK (duree_validite_mois BETWEEN 1 AND 600);
ALTER TABLE type_document
  ADD COLUMN duree_validite_mois smallint CHECK (duree_validite_mois BETWEEN 1 AND 600);
COMMENT ON COLUMN version_document.duree_validite_mois IS
  'Durée de validité du document délivré, en mois ; vide : à confirmer par le Ministère (V47)';

-- Valeurs initiales sur toutes les versions (champ nouveau, encadré comme V22 et V41).
ALTER TABLE version_document DISABLE TRIGGER USER;
UPDATE version_document v
   SET duree_validite_mois = CASE td.code
                               WHEN 'PEI' THEN 180
                               WHEN 'PSI' THEN 60
                               WHEN 'PRE' THEN NULL
                               WHEN 'CMI' THEN NULL
                               WHEN 'PRC' THEN NULL
                               ELSE 6
                             END
  FROM type_document td
 WHERE td.id = v.type_document_id;
ALTER TABLE version_document ENABLE TRIGGER USER;
UPDATE type_document td
   SET duree_validite_mois = v.duree_validite_mois
  FROM version_document v
 WHERE v.type_document_id = td.id AND v.statut = 'publiee';

-- Une version proposée ne se modifie pas, durée comprise ; la publication la recopie.
CREATE OR REPLACE FUNCTION fn_version_document_figee() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF (NEW.sigle, NEW.categorie, NEW.service_registre, NEW.valeurs_provisoires,
      NEW.duree_validite_mois)
     IS DISTINCT FROM (OLD.sigle, OLD.categorie, OLD.service_registre, OLD.valeurs_provisoires,
                       OLD.duree_validite_mois) THEN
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
         duree_validite_mois = NEW.duree_validite_mois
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

-- Date de fin du document délivré (dernier jour de validité, heure de Conakry).
ALTER TABLE document_delivre ADD COLUMN valide_jusqu_au date;
COMMENT ON COLUMN document_delivre.valide_jusqu_au IS
  'Dernier jour de validité (heure de Conakry), selon la fiche du dépôt ; vide : durée à confirmer (V47)';

-- Reprise des documents déjà délivrés : même règle que RegleValidite (délivrance + durée - 1 jour).
ALTER TABLE document_delivre DISABLE TRIGGER USER;
UPDATE document_delivre dd
   SET valide_jusqu_au = ((dd.delivre_le AT TIME ZONE 'Africa/Conakry')::date
                          + make_interval(months => v.duree_validite_mois))::date - 1
  FROM demande d
  JOIN version_document v ON v.id = d.version_document_id
 WHERE d.id = dd.demande_id AND v.duree_validite_mois IS NOT NULL;
ALTER TABLE document_delivre ENABLE TRIGGER USER;
