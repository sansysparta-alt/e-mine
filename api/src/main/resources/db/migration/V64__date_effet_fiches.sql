-- e-mine · V64 — Date d'effet d'une fiche du catalogue (US-02.15). Gouvernance : la fiche est
-- proposée par l'administrateur, validée par le Ministre, puis appliquée à sa date d'effet (comme
-- les workflows et la règle des délais, V27). Une version approuvée dont la date est à venir passe
-- à l'état « programmee » : la fiche en vigueur ne change pas jusqu'à ce jour-là ; une fonction
-- (tâche horaire de l'API) l'applique alors. Une seule date pour la fiche et pour ses tarifs.
-- Les demandes déjà déposées gardent la version de leur dépôt (inchangé).

ALTER TABLE version_document ADD COLUMN date_effet date;
COMMENT ON COLUMN version_document.date_effet IS
  'Jour d''entrée en vigueur de la fiche (heure de Conakry) : au plus tôt le jour de l''approbation';

-- Versions existantes : reprise sans trace (date de décision, ou de proposition si en attente).
ALTER TABLE version_document DISABLE TRIGGER USER;
UPDATE version_document
   SET date_effet = (COALESCE(decidee_le, proposee_le) AT TIME ZONE 'Africa/Conakry')::date;
ALTER TABLE version_document ENABLE TRIGGER USER;
ALTER TABLE version_document ALTER COLUMN date_effet SET NOT NULL;

ALTER TABLE version_document DROP CONSTRAINT version_document_statut_check;
ALTER TABLE version_document ADD CONSTRAINT version_document_statut_check
  CHECK (statut IN ('a_valider', 'programmee', 'publiee', 'remplacee', 'refusee', 'retiree'));

-- Contrôles : la date proposée est aujourd'hui ou plus tard ; l'approbation fixe la date retenue.
CREATE OR REPLACE FUNCTION fn_version_document_controle() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  p smallint;
  aujourdhui date := fn_aujourdhui_conakry();
  application boolean := COALESCE(current_setting('emine.application_fiches', true), '') = 'on';
  effet date;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT fn_a_permission('PARAMETRER') OR NEW.proposee_par IS DISTINCT FROM fn_current_user_id() THEN
      RAISE EXCEPTION 'Seul l''administrateur propose une version du catalogue'
        USING ERRCODE = 'P0001', HINT = 'PERM-001';
    END IF;
    IF NEW.statut <> 'a_valider' OR NEW.decidee_par IS NOT NULL OR NEW.decidee_le IS NOT NULL THEN
      RAISE EXCEPTION 'Une version proposée attend l''approbation du Ministre'
        USING ERRCODE = 'P0001', HINT = 'DOC-009';
    END IF;
    NEW.date_effet := COALESCE(NEW.date_effet, aujourdhui);
    IF NEW.date_effet < aujourdhui THEN
      RAISE EXCEPTION 'Date d''effet de la fiche : aujourd''hui ou plus tard'
        USING ERRCODE = 'P0001', HINT = 'VAL-001';
    END IF;
    -- Concurrence : les index uniques (une proposition ouverte, numéro) refusent le second insert.
    SELECT COALESCE(max(numero), 0) + 1 INTO NEW.numero
      FROM version_document WHERE type_document_id = NEW.type_document_id;
    NEW.proposee_le := now();
    SELECT profil_id INTO NEW.signataire_profil_id FROM titre_signataire WHERE libelle = NEW.signe_par;
    -- Avis : profils internes qui instruisent (hors guichet), sans doublon.
    FOREACH p IN ARRAY NEW.avis_profils LOOP
      IF NOT EXISTS (SELECT 1 FROM profil pr
                       JOIN profil_permission pp ON pp.profil_id = pr.id
                       JOIN permission pm ON pm.id = pp.permission_id
                      WHERE pr.id = p AND pr.est_interne AND pr.code <> 'GUICHET'
                        AND pm.code = 'INSTRUIRE') THEN
        RAISE EXCEPTION 'Profil % : ne rend pas d''avis technique', p
          USING ERRCODE = 'P0001', HINT = 'VAL-001';
      END IF;
    END LOOP;
    IF cardinality(NEW.avis_profils) <> (SELECT count(DISTINCT x) FROM unnest(NEW.avis_profils) x) THEN
      RAISE EXCEPTION 'Un profil ne rend qu''un avis' USING ERRCODE = 'P0001', HINT = 'VAL-001';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.type_document_id, NEW.numero, NEW.libelle_fr, NEW.libelle_en, NEW.pieces_cles,
      NEW.delai_jours, NEW.instruit_par, NEW.signe_par, NEW.signataire_profil_id, NEW.avis_profils,
      NEW.actif, NEW.motif, NEW.proposee_par, NEW.proposee_le)
     IS DISTINCT FROM
     (OLD.type_document_id, OLD.numero, OLD.libelle_fr, OLD.libelle_en, OLD.pieces_cles,
      OLD.delai_jours, OLD.instruit_par, OLD.signe_par, OLD.signataire_profil_id, OLD.avis_profils,
      OLD.actif, OLD.motif, OLD.proposee_par, OLD.proposee_le) THEN
    RAISE EXCEPTION 'Version % : une version proposée ne se modifie pas', OLD.id
      USING ERRCODE = 'P0001', HINT = 'DOC-009';
  END IF;
  IF NEW.statut = OLD.statut THEN
    RAISE EXCEPTION 'Version % : statut inchangé', OLD.id USING ERRCODE = 'P0001', HINT = 'DOC-009';
  END IF;
  -- Application d'une version programmée (fonction de la base, jour d'effet arrivé) : la version en
  -- vigueur est remplacée, la programmée devient la fiche en vigueur ; décision et date inchangées.
  IF application AND OLD.statut = 'publiee' AND NEW.statut = 'remplacee' THEN
    RETURN NEW;
  END IF;
  IF application AND OLD.statut = 'programmee' AND NEW.statut = 'publiee' THEN
    IF NEW.date_effet IS DISTINCT FROM OLD.date_effet OR NEW.decidee_par IS DISTINCT FROM OLD.decidee_par
       OR NEW.decidee_le IS DISTINCT FROM OLD.decidee_le THEN
      RAISE EXCEPTION 'Version % : décision et date d''effet inchangées', OLD.id
        USING ERRCODE = 'P0001', HINT = 'DOC-009';
    END IF;
    RETURN NEW;
  END IF;
  -- Remplacement d'une version publiée : seulement par la publication de la suivante (point 5).
  IF OLD.statut = 'publiee' AND NEW.statut = 'remplacee' AND pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;
  IF OLD.statut <> 'a_valider' THEN
    RAISE EXCEPTION 'Version % : déjà décidée', OLD.id USING ERRCODE = 'P0001', HINT = 'DOC-009';
  END IF;
  IF NEW.date_effet IS DISTINCT FROM OLD.date_effet AND NEW.statut <> 'publiee' THEN
    RAISE EXCEPTION 'Version % : une version proposée ne se modifie pas', OLD.id
      USING ERRCODE = 'P0001', HINT = 'DOC-009';
  END IF;
  IF NEW.statut IN ('publiee', 'refusee') THEN
    IF NOT fn_a_permission('VALIDER_CATALOGUE') THEN
      RAISE EXCEPTION 'Seul le Ministre approuve le catalogue' USING ERRCODE = 'P0001', HINT = 'PERM-001';
    END IF;
  ELSIF NEW.statut = 'retiree' THEN
    IF NOT fn_a_permission('PARAMETRER') THEN
      RAISE EXCEPTION 'Seul l''administrateur retire sa proposition'
        USING ERRCODE = 'P0001', HINT = 'PERM-001';
    END IF;
  ELSE
    RAISE EXCEPTION 'Version % : % -> % interdit', OLD.id, OLD.statut, NEW.statut
      USING ERRCODE = 'P0001', HINT = 'DOC-009';
  END IF;
  NEW.decidee_par := fn_current_user_id();
  NEW.decidee_le := now();
  IF NEW.statut = 'publiee' THEN
    -- Date retenue : celle proposée, au plus tôt aujourd'hui, jamais avant une version déjà
    -- programmée (l'ordre des approbations est celui des applications).
    SELECT greatest(OLD.date_effet, aujourdhui, max(v.date_effet)) INTO effet
      FROM version_document v
     WHERE v.type_document_id = NEW.type_document_id AND v.statut = 'programmee';
    NEW.date_effet := effet;
    IF effet > aujourdhui OR EXISTS (SELECT 1 FROM version_document v
                                      WHERE v.type_document_id = NEW.type_document_id
                                        AND v.statut = 'programmee') THEN
      -- Programmée : la fiche en vigueur reste en place jusqu'au jour d'effet.
      NEW.statut := 'programmee';
    ELSE
      -- Effet immédiat : la version publiée jusque-là est remplacée avant.
      UPDATE version_document SET statut = 'remplacee'
       WHERE type_document_id = NEW.type_document_id AND statut = 'publiee';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Barème proposé : une seule date d'effet pour la fiche et les tarifs ; référence = dernier barème
-- approuvé (en vigueur ou programmé).
CREATE OR REPLACE FUNCTION fn_version_document_tarifs() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  o objet_paiement;
  actuel bigint;
  approuve bigint;
  propose bigint;
  v version_document%ROWTYPE;
  change boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.frais_dossier_gnf, NEW.droits_gnf, NEW.attestation_gnf, NEW.tarifs_date_effet)
       IS DISTINCT FROM (OLD.frais_dossier_gnf, OLD.droits_gnf, OLD.attestation_gnf, OLD.tarifs_date_effet) THEN
      RAISE EXCEPTION 'Version % : une version proposée ne se modifie pas', OLD.id
        USING ERRCODE = 'P0001', HINT = 'DOC-009';
    END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO v FROM version_document
   WHERE type_document_id = NEW.type_document_id AND statut IN ('publiee', 'programmee')
   ORDER BY numero DESC LIMIT 1;
  FOREACH o IN ARRAY ARRAY['FRAIS_DOSSIER', 'DROITS', 'ATTESTATION']::objet_paiement[] LOOP
    actuel := fn_tarif_a_date(NEW.type_document_id, o, fn_aujourdhui_conakry());
    approuve := CASE o WHEN 'FRAIS_DOSSIER' THEN v.frais_dossier_gnf
                       WHEN 'DROITS' THEN v.droits_gnf ELSE v.attestation_gnf END;
    propose := CASE o WHEN 'FRAIS_DOSSIER' THEN NEW.frais_dossier_gnf
                      WHEN 'DROITS' THEN NEW.droits_gnf ELSE NEW.attestation_gnf END;
    IF (actuel IS NULL) <> (propose IS NULL) THEN
      RAISE EXCEPTION 'Objet % : les objets payés pour un document ne changent pas ici', o
        USING ERRCODE = 'P0001', HINT = 'VAL-001';
    END IF;
    change := change OR approuve IS DISTINCT FROM propose;
  END LOOP;
  -- Les montants changent à la date d'effet de la fiche (une seule date).
  NEW.tarifs_date_effet := CASE WHEN change THEN NEW.date_effet END;
  RETURN NEW;
END $$;

-- La publication des montants et de la fiche vaut aussi pour une version programmée devenue
-- applicable.
DROP TRIGGER trg_version_document_publier ON version_document;
CREATE TRIGGER trg_version_document_publier AFTER UPDATE OF statut ON version_document
  FOR EACH ROW WHEN (NEW.statut = 'publiee' AND OLD.statut IN ('a_valider', 'programmee'))
  EXECUTE FUNCTION fn_version_document_publier();
DROP TRIGGER trg_version_document_publier_tarifs ON version_document;
CREATE TRIGGER trg_version_document_publier_tarifs AFTER UPDATE OF statut ON version_document
  FOR EACH ROW WHEN (NEW.statut = 'publiee' AND OLD.statut IN ('a_valider', 'programmee'))
  EXECUTE FUNCTION fn_version_document_publier_tarifs();

-- Application des versions programmées dont le jour d'effet est arrivé (tâche horaire de l'API,
-- idempotente). Rend le nombre de fiches appliquées.
CREATE FUNCTION fn_appliquer_fiches_programmees() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  v record;
  n integer := 0;
BEGIN
  FOR v IN SELECT id, type_document_id FROM version_document
            WHERE statut = 'programmee' AND date_effet <= fn_aujourdhui_conakry()
            ORDER BY date_effet, numero
            FOR UPDATE
  LOOP
    PERFORM set_config('emine.application_fiches', 'on', true);
    UPDATE version_document SET statut = 'remplacee'
     WHERE type_document_id = v.type_document_id AND statut = 'publiee';
    UPDATE version_document SET statut = 'publiee' WHERE id = v.id;
    n := n + 1;
  END LOOP;
  PERFORM set_config('emine.application_fiches', 'off', true);
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fn_appliquer_fiches_programmees() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_appliquer_fiches_programmees() TO emine_app;
