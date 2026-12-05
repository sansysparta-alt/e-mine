-- e-mine · V57 — Délais : jour de départ non compté, jours ouvrables et jours fériés, droits à
-- payer sous 15 jours ouvrables (lot 7, US-02.16, PR A3 ; décisions L7-Q7 et L7-Q10, docs/01 §3).
--
--   1. Compte des délais : le jour qui fait courir le délai ne compte pas (règle usuelle de
--      computation des délais). Un dépôt du 03/12/2026 avec 60 jours appelle une réponse d'ici le
--      01/02/2027, et il reste 60 jours le jour du départ (constat de recette : « 31/01/2027 » et
--      « il reste 59 jours »). Calcul corrigé pour tous les dossiers : ce n'est pas un changement
--      de règle, mais d'une erreur de compte.
--   2. Règle des délais (gouvernée, V27) : trois paramètres de plus, proposés par l'administrateur
--      et validés par le Ministre comme les autres : délai de paiement des droits (jours ouvrables),
--      rappel à l'usager avant l'échéance (jours ouvrables), calendrier des jours fériés. Une
--      nouvelle version porte les valeurs du décret (15 et 5 jours ouvrables) ; les demandes
--      déposées avant gardent leur règle (aucun délai de paiement).
--   3. Jours ouvrables : du lundi au vendredi, hors jours fériés du calendrier en vigueur. Les
--      jours fériés de démonstration n'ont pas de source : chacun est signalé « à confirmer ».
--   4. Droits non payés dans le délai : l'usager est rappelé, puis le dossier entre dans la file
--      du guichet unique (CPDM), qui décide du rejet motivé. Aucune décision automatique.

-- 1. Règle des délais : paramètres des droits et calendrier des jours fériés --------------------
ALTER TABLE version_regle_delai
  ADD COLUMN delai_droits_jours  smallint CHECK (delai_droits_jours BETWEEN 1 AND 90),
  ADD COLUMN rappel_droits_jours smallint CHECK (rappel_droits_jours BETWEEN 1 AND 30),
  ADD COLUMN jours_feries        jsonb NOT NULL DEFAULT '[]'::jsonb
                                   CHECK (jsonb_typeof(jours_feries) = 'array'),
  ADD CONSTRAINT ck_version_regle_delai_rappel
    CHECK (rappel_droits_jours IS NULL
           OR (delai_droits_jours IS NOT NULL AND rappel_droits_jours < delai_droits_jours));
COMMENT ON COLUMN version_regle_delai.delai_droits_jours IS
  'Délai de paiement des droits après la décision favorable (ou le décret), en jours ouvrables ; '
  'NULL : aucun délai (V57, décret D/2014/012, L7-Q10)';
COMMENT ON COLUMN version_regle_delai.rappel_droits_jours IS
  'Rappel à l''usager, en jours ouvrables avant l''échéance des droits (V57)';
COMMENT ON COLUMN version_regle_delai.jours_feries IS
  'Calendrier des jours fériés : [{date, libelle_fr, libelle_en, source}] ; sans source, la date '
  'est « à confirmer » (V57)';

-- Une version proposée ne se modifie pas : les nouveaux paramètres non plus.
CREATE OR REPLACE FUNCTION fn_version_regle_delai_fige() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF (NEW.version, NEW.depart, NEW.pause_complement, NEW.pause_droits, NEW.seuil_proche_pourcent,
      NEW.seuil_proche_min_jours, NEW.delai_droits_jours, NEW.rappel_droits_jours,
      NEW.jours_feries, NEW.motif, NEW.proposee_par, NEW.proposee_le)
     IS DISTINCT FROM
     (OLD.version, OLD.depart, OLD.pause_complement, OLD.pause_droits, OLD.seuil_proche_pourcent,
      OLD.seuil_proche_min_jours, OLD.delai_droits_jours, OLD.rappel_droits_jours,
      OLD.jours_feries, OLD.motif, OLD.proposee_par, OLD.proposee_le) THEN
    RAISE EXCEPTION 'Version % : une version proposée ne se modifie pas', OLD.version
      USING ERRCODE = 'P0001', HINT = 'DOC-009';
  END IF;
  IF OLD.statut <> 'a_valider' THEN
    RAISE EXCEPTION 'Version % : déjà décidée', OLD.version USING ERRCODE = 'P0001', HINT = 'DOC-009';
  END IF;
  RETURN NEW;
END $$;

-- Calendrier saisi : dates valides et distinctes, libellé français obligatoire, triés par date.
CREATE FUNCTION fn_normaliser_jours_feries(p_jours jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE AS
$$
DECLARE
  v jsonb;
BEGIN
  IF p_jours IS NULL OR jsonb_typeof(p_jours) <> 'array' OR jsonb_array_length(p_jours) > 200 THEN
    RAISE EXCEPTION 'Calendrier des jours fériés invalide' USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  BEGIN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
                      'date', to_char((e->>'date')::date, 'YYYY-MM-DD'),
                      'libelle_fr', btrim(e->>'libelle_fr'),
                      'libelle_en', NULLIF(btrim(COALESCE(e->>'libelle_en', '')), ''),
                      'source', NULLIF(btrim(COALESCE(e->>'source', '')), ''))
                    ORDER BY (e->>'date')::date), '[]'::jsonb)
      INTO v
      FROM jsonb_array_elements(p_jours) e;
  EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_text_representation THEN
    RAISE EXCEPTION 'Date de jour férié invalide' USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v) e
              WHERE e->>'date' IS NULL
                 OR char_length(COALESCE(e->>'libelle_fr', '')) NOT BETWEEN 2 AND 80
                 OR char_length(COALESCE(e->>'libelle_en', '')) > 80
                 OR char_length(COALESCE(e->>'source', '')) > 200)
     OR (SELECT count(DISTINCT e->>'date') <> count(*) FROM jsonb_array_elements(v) e) THEN
    RAISE EXCEPTION 'Calendrier des jours fériés invalide : date et libellé obligatoires, une '
                    'seule fois chaque date' USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  RETURN v;
END $$;

-- Proposition de l'administrateur : nouvelle signature (paramètres des droits et calendrier).
DROP FUNCTION fn_proposer_regle_delai(text, boolean, boolean, smallint, smallint, text, date);
CREATE FUNCTION fn_proposer_regle_delai(p_depart text, p_pause_complement boolean,
                                        p_pause_droits boolean, p_seuil_pourcent smallint,
                                        p_seuil_min_jours smallint, p_delai_droits smallint,
                                        p_rappel_droits smallint, p_jours_feries jsonb,
                                        p_motif text, p_date_effet date)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  d      version_regle_delai%ROWTYPE;
  v      integer;
  feries jsonb;
BEGIN
  IF NOT fn_a_permission('PARAMETRER') OR fn_current_user_id() IS NULL THEN
    RAISE EXCEPTION 'Seul l''administrateur propose une règle des délais'
      USING ERRCODE = 'P0001', HINT = 'PERM-001';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('version_regle_delai'));
  IF EXISTS (SELECT 1 FROM version_regle_delai WHERE statut = 'a_valider') THEN
    RAISE EXCEPTION 'Une proposition attend déjà la décision du Ministre'
      USING ERRCODE = 'P0001', HINT = 'DOC-008';
  END IF;
  IF p_date_effet IS NULL OR p_date_effet < fn_aujourdhui_conakry() THEN
    RAISE EXCEPTION 'La date d''effet est aujourd''hui ou plus tard' USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  IF p_rappel_droits IS NOT NULL AND (p_delai_droits IS NULL OR p_rappel_droits >= p_delai_droits) THEN
    RAISE EXCEPTION 'Le rappel précède l''échéance des droits' USING ERRCODE = 'P0001', HINT = 'VAL-001';
  END IF;
  feries := fn_normaliser_jours_feries(p_jours_feries);
  SELECT * INTO d FROM version_regle_delai
   WHERE statut = 'publiee' ORDER BY version DESC LIMIT 1;
  IF (d.depart, d.pause_complement, d.pause_droits, d.seuil_proche_pourcent, d.seuil_proche_min_jours,
      d.delai_droits_jours, d.rappel_droits_jours, d.jours_feries)
     IS NOT DISTINCT FROM (p_depart, p_pause_complement, p_pause_droits, p_seuil_pourcent,
                           p_seuil_min_jours, p_delai_droits, p_rappel_droits, feries) THEN
    RAISE EXCEPTION 'Règle des délais : aucune modification' USING ERRCODE = 'P0001', HINT = 'DOC-010';
  END IF;
  SELECT max(version) + 1 INTO v FROM version_regle_delai;
  INSERT INTO version_regle_delai (version, depart, pause_complement, pause_droits,
                                   seuil_proche_pourcent, seuil_proche_min_jours,
                                   delai_droits_jours, rappel_droits_jours, jours_feries,
                                   date_effet, motif, proposee_par)
  VALUES (v, p_depart, p_pause_complement, p_pause_droits, p_seuil_pourcent, p_seuil_min_jours,
          p_delai_droits, p_rappel_droits, feries, p_date_effet, btrim(p_motif),
          fn_current_user_id());
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION fn_proposer_regle_delai(text, boolean, boolean, smallint, smallint, smallint,
                                               smallint, jsonb, text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_proposer_regle_delai(text, boolean, boolean, smallint, smallint,
                                                  smallint, smallint, jsonb, text, date) TO emine_app;

-- Version portant le décret (15 et 5 jours ouvrables) et le calendrier de démonstration. Jours
-- fériés sans source : « à confirmer » (aucune date présentée comme officielle). Les fêtes
-- religieuses à date mobile (Aïd el-Fitr, Tabaski, Maouloud) ne sont pas inventées : elles
-- s'ajoutent par une proposition de l'administrateur, validée par le Ministre.
INSERT INTO version_regle_delai (version, statut, depart, pause_complement, pause_droits,
                                 seuil_proche_pourcent, seuil_proche_min_jours,
                                 delai_droits_jours, rappel_droits_jours, jours_feries,
                                 date_effet, motif, proposee_le, decidee_le)
SELECT (SELECT max(version) + 1 FROM version_regle_delai), 'publiee', r.depart, r.pause_complement,
       r.pause_droits, r.seuil_proche_pourcent, r.seuil_proche_min_jours, 15, 5,
       fn_normaliser_jours_feries(jsonb_build_array(
         jsonb_build_object('date', '2026-12-25', 'libelle_fr', 'Noël', 'libelle_en', 'Christmas Day'),
         jsonb_build_object('date', '2027-01-01', 'libelle_fr', 'Jour de l’An', 'libelle_en', 'New Year’s Day'),
         jsonb_build_object('date', '2027-03-29', 'libelle_fr', 'Lundi de Pâques', 'libelle_en', 'Easter Monday'),
         jsonb_build_object('date', '2027-05-01', 'libelle_fr', 'Fête du Travail', 'libelle_en', 'Labour Day'),
         jsonb_build_object('date', '2027-05-25', 'libelle_fr', 'Journée de l’Afrique', 'libelle_en', 'Africa Day'),
         jsonb_build_object('date', '2027-08-15', 'libelle_fr', 'Assomption', 'libelle_en', 'Assumption Day'),
         jsonb_build_object('date', '2027-10-02', 'libelle_fr', 'Fête de l’Indépendance', 'libelle_en', 'Independence Day'),
         jsonb_build_object('date', '2027-11-01', 'libelle_fr', 'Toussaint', 'libelle_en', 'All Saints’ Day'),
         jsonb_build_object('date', '2027-12-25', 'libelle_fr', 'Noël', 'libelle_en', 'Christmas Day'))),
       greatest(fn_aujourdhui_conakry(),
                (SELECT max(date_effet) FROM version_regle_delai WHERE statut = 'publiee')),
       'Décret D/2014/012 (décision L7-Q10) : droits à payer sous 15 jours ouvrables, rappel 5 jours '
       'ouvrables avant l’échéance ; calendrier des jours fériés de démonstration, à confirmer par '
       'le Ministère',
       now(), now()
  FROM version_regle_delai r
 WHERE r.statut = 'publiee'
 ORDER BY r.version DESC LIMIT 1;

-- Une proposition en attente reprend ces paramètres : sa validation ne les retire pas.
ALTER TABLE version_regle_delai DISABLE TRIGGER USER;
UPDATE version_regle_delai SET delai_droits_jours = 15, rappel_droits_jours = 5,
       jours_feries = (SELECT jours_feries FROM version_regle_delai
                        WHERE statut = 'publiee' ORDER BY version DESC LIMIT 1)
 WHERE statut = 'a_valider';
ALTER TABLE version_regle_delai ENABLE TRIGGER USER;

-- 2. Jours ouvrables -----------------------------------------------------------------------------
-- Jours fériés du calendrier en vigueur aujourd'hui (un calendrier est un fait, pas une règle du
-- dépôt : une date ajoutée vaut pour tous les dossiers dès le prochain calcul).
CREATE FUNCTION fn_jours_feries() RETURNS date[] LANGUAGE sql STABLE AS
$$
  SELECT COALESCE(array_agg((e->>'date')::date), '{}')
    FROM version_regle_delai r, jsonb_array_elements(r.jours_feries) e
   WHERE r.version = fn_regle_delai_version_en_vigueur()
$$;

-- Jour ouvrable : du lundi au vendredi, hors jour férié.
CREATE FUNCTION fn_est_ouvrable(p_jour date, p_feries date[] DEFAULT fn_jours_feries())
RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT extract(isodow FROM p_jour) < 6 AND NOT (p_jour = ANY (p_feries)) $$;

-- Date du N-ième jour ouvrable après p_depuis (p_depuis non compté).
CREATE FUNCTION fn_ajouter_jours_ouvrables(p_depuis date, p_jours integer) RETURNS date
LANGUAGE plpgsql STABLE AS
$$
DECLARE
  f date[] := fn_jours_feries();
  d date := p_depuis;
  n integer := 0;
BEGIN
  IF p_depuis IS NULL OR p_jours IS NULL THEN
    RETURN NULL;
  END IF;
  WHILE n < p_jours LOOP
    d := d + 1;
    IF fn_est_ouvrable(d, f) THEN
      n := n + 1;
    END IF;
  END LOOP;
  RETURN d;
END $$;

-- Jours ouvrables de ]p_de, p_a] (négatif si p_a précède p_de).
CREATE FUNCTION fn_jours_ouvrables_entre(p_de date, p_a date) RETURNS integer
LANGUAGE sql STABLE AS
$$
  SELECT CASE WHEN p_de IS NULL OR p_a IS NULL THEN NULL
              WHEN p_a >= p_de THEN
                (SELECT count(*)::integer FROM generate_series(p_de + 1, p_a, interval '1 day') j
                  WHERE fn_est_ouvrable(j::date, f.f))
              ELSE
                -(SELECT count(*)::integer FROM generate_series(p_a + 1, p_de, interval '1 day') j
                   WHERE fn_est_ouvrable(j::date, f.f))
         END
    FROM (SELECT fn_jours_feries() AS f) f
$$;
GRANT EXECUTE ON FUNCTION fn_jours_feries(), fn_est_ouvrable(date, date[]),
  fn_ajouter_jours_ouvrables(date, integer), fn_jours_ouvrables_entre(date, date)
  TO emine_app, emine_readonly;

-- 3. Compte des délais : jour de départ non compté ------------------------------------------------
-- Jours écoulés sur le délai à un instant (ou à la délivrance, si elle est antérieure), pauses
-- déduites ; 0 le jour du départ. NULL si le délai n'a pas commencé à cet instant.
CREATE OR REPLACE FUNCTION fn_jours_traitement(p_demande bigint, p_jusqua timestamptz) RETURNS integer
LANGUAGE plpgsql STABLE AS
$$
DECLARE
  v_depart timestamptz := fn_depart_delai(p_demande);
  v_fin    timestamptz;
BEGIN
  IF v_depart IS NULL OR v_depart > p_jusqua THEN
    RETURN NULL;
  END IF;
  SELECT least(p_jusqua, COALESCE(min(h.created_at), p_jusqua)) INTO v_fin
    FROM historique_statut_demande h
   WHERE h.demande_id = p_demande AND h.nouveau_statut = 'delivree';
  RETURN greatest(0, fn_jours_conakry(v_depart, v_fin) - fn_jours_pause(p_demande, v_depart, v_fin));
END $$;

-- 4. État du délai : échéance corrigée, et échéance des droits ----------------------------------
ALTER TABLE delai_demande
  ADD COLUMN droits_depuis   timestamptz,
  ADD COLUMN droits_rappel   date,
  ADD COLUMN droits_echeance date;
COMMENT ON COLUMN delai_demande.echeance IS
  'Délai qui court : dernier jour du délai, heure de Conakry, jour de départ non compté (V57)';
COMMENT ON COLUMN delai_demande.droits_depuis IS
  'Droits attendus depuis : décision favorable, ou décret enregistré pour un titre par décret (V57)';
COMMENT ON COLUMN delai_demande.droits_rappel IS
  'Jour du rappel à l''usager (jours ouvrables avant l''échéance, règle du dépôt) (V57)';
COMMENT ON COLUMN delai_demande.droits_echeance IS
  'Dernier jour pour payer les droits (jours ouvrables, règle du dépôt) ; NULL : aucun délai (V57)';

CREATE OR REPLACE FUNCTION fn_calculer_delai(p_demande bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  r          version_regle_delai;
  v_delai    integer;
  v_statut   statut_demande;
  v_depart   timestamptz;
  v_delivree timestamptz;
  v_ouverte  boolean := false;
  v_echeance date;
  v_figes    integer;
  v_droits   timestamptz;
  v_decret   timestamptz;
  v_jour     date;
  v_d_ech    date;
  v_d_rappel date;
BEGIN
  SELECT d.delai_jours, d.statut INTO v_delai, v_statut FROM demande d WHERE d.id = p_demande;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  r := fn_regle_delai(p_demande);
  v_depart := fn_depart_delai(p_demande);
  SELECT min(h.created_at) INTO v_delivree
    FROM historique_statut_demande h
   WHERE h.demande_id = p_demande AND h.nouveau_statut = 'delivree';

  IF v_depart IS NOT NULL THEN
    v_ouverte :=
      (r.pause_complement AND EXISTS (SELECT 1 FROM complement c
                                        WHERE c.demande_id = p_demande
                                          AND c.repondu_le IS NULL AND c.clos_le IS NULL))
      OR (r.pause_droits AND (SELECT h.nouveau_statut FROM historique_statut_demande h
                                WHERE h.demande_id = p_demande
                                ORDER BY h.id DESC LIMIT 1) = 'decision');
    IF v_delivree IS NOT NULL OR v_ouverte THEN
      v_figes := fn_jours_traitement(p_demande, COALESCE(v_delivree, now()));
    ELSE
      -- Le délai court : jours écoulés à la date J = J − départ − pauses passées.
      v_echeance := (v_depart AT TIME ZONE 'Africa/Conakry')::date + v_delai
                    + fn_jours_pause(p_demande, v_depart, now());
    END IF;
  END IF;

  -- Droits attendus (décision favorable, droits au barème) : échéance en jours ouvrables, selon la
  -- règle du dépôt. Titre par décret : à compter de l'enregistrement du décret.
  IF v_statut = 'decision' AND r.delai_droits_jours IS NOT NULL THEN
    SELECT max(h.created_at) INTO v_droits
      FROM historique_statut_demande h
     WHERE h.demande_id = p_demande AND h.nouveau_statut = 'decision';
    IF fn_decret_requis(p_demande) THEN
      v_decret := (fn_acte_presidentiel(p_demande, 'decret')).enregistre_le;
      v_droits := CASE WHEN v_decret IS NULL THEN NULL ELSE greatest(v_droits, v_decret) END;
    END IF;
    IF v_droits IS NOT NULL THEN
      v_jour := (v_droits AT TIME ZONE 'Africa/Conakry')::date;
      v_d_ech := fn_ajouter_jours_ouvrables(v_jour, r.delai_droits_jours);
      IF r.rappel_droits_jours IS NOT NULL THEN
        v_d_rappel := fn_ajouter_jours_ouvrables(v_jour, r.delai_droits_jours - r.rappel_droits_jours);
      END IF;
    END IF;
  END IF;

  INSERT INTO delai_demande AS dd (demande_id, depart, delivree_le, echeance, jours_figes,
                                   motif_pause, seuil_proche, droits_depuis, droits_rappel,
                                   droits_echeance, calcule_le)
  VALUES (p_demande, v_depart, v_delivree, v_echeance, v_figes,
          fn_motif_pause(p_demande), fn_seuil_proche(p_demande), v_droits, v_d_rappel, v_d_ech,
          now())
  ON CONFLICT (demande_id) DO UPDATE
     SET depart = EXCLUDED.depart, delivree_le = EXCLUDED.delivree_le,
         echeance = EXCLUDED.echeance, jours_figes = EXCLUDED.jours_figes,
         motif_pause = EXCLUDED.motif_pause, seuil_proche = EXCLUDED.seuil_proche,
         droits_depuis = EXCLUDED.droits_depuis, droits_rappel = EXCLUDED.droits_rappel,
         droits_echeance = EXCLUDED.droits_echeance, calcule_le = EXCLUDED.calcule_le;
END $$;
REVOKE ALL ON FUNCTION fn_calculer_delai(bigint) FROM PUBLIC;

-- Le décret enregistré fait courir le délai des droits d'un titre par décret.
CREATE TRIGGER trg_acte_presidentiel_delai AFTER INSERT ON acte_presidentiel
  FOR EACH ROW EXECUTE FUNCTION fn_delai_evenement();

-- 5. Droits non payés dans le délai -------------------------------------------------------------
-- Dossier signalé « Délai de paiement dépassé » : droits attendus, échéance passée, aucun paiement
-- des droits en cours (paiement en ligne en attente, virement déclaré à vérifier) ni payé.
CREATE FUNCTION fn_paiement_droits_depasse(p_demande bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  SELECT COALESCE(d.statut = 'decision' AND dd.droits_echeance < fn_aujourdhui_conakry()
                  AND NOT EXISTS (SELECT 1 FROM paiement p
                                   WHERE p.demande_id = d.id AND p.objet = 'DROITS'
                                     AND p.statut IN ('en_attente', 'a_verifier', 'paye')), false)
    FROM demande d JOIN delai_demande dd ON dd.demande_id = d.id
   WHERE d.id = p_demande
$$;
REVOKE ALL ON FUNCTION fn_paiement_droits_depasse(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_paiement_droits_depasse(bigint) TO emine_app, emine_readonly;

-- Le rejet d'un dossier dont les droits sont attendus n'est possible qu'après l'échéance, par un
-- agent du guichet unique (CPDM) : jamais par la plateforme seule, jamais avant le délai.
CREATE FUNCTION fn_demande_rejet_droits() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF OLD.statut = 'decision' AND NEW.statut = 'rejetee' THEN
    IF NOT fn_paiement_droits_depasse(NEW.id) THEN
      RAISE EXCEPTION 'Demande % : le délai de paiement des droits n''est pas dépassé', NEW.id
        USING ERRCODE = 'P0001', HINT = 'DEM-020';
    END IF;
    IF fn_current_user_id() IS NULL
       OR NOT fn_a_permission('INSTRUIRE')
       OR NOT EXISTS (SELECT 1 FROM utilisateur u JOIN service_instructeur s ON s.profil_id = u.profil_id
                       WHERE u.id = fn_current_user_id() AND s.code = 'CPDM') THEN
      RAISE EXCEPTION 'Demande % : rejet prononcé par le guichet unique (CPDM)', NEW.id
        USING ERRCODE = 'P0001', HINT = 'PERM-001';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_demande_rejet_droits BEFORE UPDATE OF statut ON demande
  FOR EACH ROW EXECUTE FUNCTION fn_demande_rejet_droits();

-- 6. Notifications : rappel à l'usager, file du guichet unique (US-07.8) --------------------------
INSERT INTO notification_evenement (modele, libelle_fr, libelle_en, sms, email, interne,
                                    destinataire, ordre)
SELECT 'RAPPEL_PAIEMENT_DROITS', 'Rappel : droits à payer avant l’échéance',
       'Reminder: duties due before the deadline', true, true, true, 'demandeur', e.ordre + 1
  FROM notification_evenement e WHERE e.modele = 'DECISION_DROITS';
INSERT INTO notification_evenement (modele, libelle_fr, libelle_en, sms, email, interne,
                                    destinataire, ordre) VALUES
  ('DELAI_PAIEMENT_DEPASSE', 'Délai de paiement des droits dépassé',
   'Duties payment deadline passed', false, true, true, 'agent', 1012);

-- Ordre du circuit sur l'écran des canaux (figé par trigger, V54) : reprise ponctuelle.
ALTER TABLE notification_evenement DISABLE TRIGGER USER;
UPDATE notification_evenement e SET ordre = v.ordre
  FROM (VALUES ('DOCUMENT_A_SIGNER', 1013), ('NOTICE_A_DELIVRER', 1014),
               ('REMBOURSEMENT_VALIDE', 1015), ('REMBOURSEMENT_REFUSE', 1016))
       AS v(modele, ordre)
 WHERE e.modele = v.modele;
ALTER TABLE notification_evenement ENABLE TRIGGER USER;

INSERT INTO file_a_traiter (groupe, permission, modele, ordre) VALUES
  ('paiement-depasse', 'INSTRUIRE', 'DELAI_PAIEMENT_DEPASSE', 11);

-- Files du dossier (V56) : une branche de plus, le guichet unique pour les droits non payés.
CREATE OR REPLACE FUNCTION fn_files_demande(p_demande bigint)
RETURNS TABLE (groupe text, profil_id smallint, modele text, contenu jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  WITH d AS (
    SELECT d.id, d.statut, d.signataire_profil_id, v.service_registre,
           fn_avis_instances_manquants(d.id) > 0 AS instance_manquante,
           fn_visa_requis(d.id) AS visa_requis,
           fn_dernier_visa(d.id) AS dernier_visa,
           COALESCE(fn_attend_decision(d.id), false) AS attend_decision,
           fn_decret_requis(d.id) AS decret_requis,
           (fn_acte_presidentiel(d.id, 'conseil_ministres')).adopte AS conseil_adopte,
           (fn_acte_presidentiel(d.id, 'decret')).id IS NOT NULL AS decret_enregistre,
           fn_decret_a_regulariser(d.id) AS a_regulariser,
           EXISTS (SELECT 1 FROM paiement p
                    WHERE p.demande_id = d.id AND p.objet IN ('FRAIS_DOSSIER', 'ATTESTATION')
                      AND p.statut = 'paye') AS frais_payes,
           (SELECT jsonb_build_object('variante', 'rejet', 'instance_fr', i.libelle_fr,
                                      'instance_en', i.libelle_en)
              FROM avis_instance a JOIN instance_avis i ON i.id = a.instance_id
             WHERE a.demande_id = d.id AND i.conforme AND NOT a.favorable
             ORDER BY i.ordre LIMIT 1) AS rejet_seul
      FROM demande d LEFT JOIN version_document v ON v.id = d.version_document_id
     WHERE d.id = p_demande
  ),
  e AS (
    -- Décision attendue, avis des instances enregistrés et, s'il est requis, visa transmis.
    SELECT d.*, d.attend_decision AND NOT d.instance_manquante
                AND (NOT d.visa_requis OR d.dernier_visa = 'transmise') AS pret_decision
      FROM d
  )
  -- Guichet : recevabilité à prononcer (frais payés).
  SELECT 'a-examiner', p.id, NULL::text, NULL::jsonb
    FROM e, profil p
   WHERE e.statut = 'deposee' AND e.frais_payes AND p.est_interne
     AND fn_profil_a_permission(p.id, 'INSTRUIRE') AND NOT fn_profil_rend_des_avis(p.id)
  UNION ALL
  -- Profils désignés par la fiche du dépôt pour un avis technique encore attendu.
  SELECT 'avis-a-rendre', r.profil_id, NULL, NULL
    FROM e, unnest(fn_avis_requis(e.id)) AS r(profil_id)
   WHERE e.statut = 'en_instruction'
     AND NOT EXISTS (SELECT 1 FROM avis_decision a
                      WHERE a.demande_id = e.id AND a.nature = 'avis' AND a.profil_id = r.profil_id)
  UNION ALL
  -- Service instructeur : avis des instances à enregistrer, ou dossier renvoyé par le SG (fiche
  -- avec ou sans instance consultée).
  SELECT 'avis-instances', s.profil_id,
         CASE WHEN e.dernier_visa = 'renvoyee' THEN 'DOSSIER_RENVOYE' END,
         CASE WHEN e.dernier_visa = 'renvoyee' THEN
           jsonb_build_object('motif', (SELECT x.motif FROM visa_secretaire_general x
                                         WHERE x.demande_id = e.id ORDER BY x.id DESC LIMIT 1))
         END
    FROM e JOIN service_instructeur s ON s.code = e.service_registre
   WHERE e.statut IN ('recevable', 'en_instruction', 'avis_rendu')
     AND ((e.dernier_visa IS DISTINCT FROM 'transmise' AND e.instance_manquante)
          OR (e.statut IN ('recevable', 'avis_rendu') AND e.dernier_visa = 'renvoyee'))
  UNION ALL
  -- Profil de l'agent qui a demandé un complément resté sans réponse dans le délai.
  (SELECT DISTINCT ON (u.profil_id) 'sans-reponse', u.profil_id, NULL,
          jsonb_build_object('dateLimite', c.date_limite)
     FROM e JOIN complement c ON c.demande_id = e.id JOIN utilisateur u ON u.id = c.demande_par
    WHERE e.statut = 'complement_requis' AND c.repondu_le IS NULL AND c.clos_le IS NULL
      AND c.date_limite < now()
    ORDER BY u.profil_id, c.date_limite)
  UNION ALL
  -- Secrétaire général : dossier au parapheur.
  SELECT 'au-parapheur', p.id, NULL, NULL
    FROM e, profil p
   WHERE fn_au_parapheur(e.id) AND p.est_interne AND fn_profil_a_permission(p.id, 'VISER')
  UNION ALL
  -- Signataire du catalogue : décision attendue (hors titres attribués par décret).
  SELECT 'a-decider', e.signataire_profil_id,
         CASE WHEN e.visa_requis THEN 'DOSSIER_TRANSMIS' END,
         e.rejet_seul
    FROM e
   WHERE e.signataire_profil_id IS NOT NULL AND e.pret_decision AND NOT e.decret_requis
  UNION ALL
  -- Titre attribué par décret : le service qui porte le signataire (CPDM) enregistre la
  -- délibération du Conseil des ministres (seul le rejet motivé après un avis conforme
  -- défavorable)…
  SELECT 'conseil-ministres', e.signataire_profil_id, NULL, e.rejet_seul
    FROM e
   WHERE e.signataire_profil_id IS NOT NULL AND e.pret_decision AND e.decret_requis
     AND e.conseil_adopte IS NULL
  UNION ALL
  -- … puis le décret ; projet non adopté : seul le rejet motivé reste possible.
  SELECT 'decret', e.signataire_profil_id, NULL,
         CASE WHEN NOT e.conseil_adopte THEN jsonb_build_object('variante', 'rejet') END
    FROM e
   WHERE e.signataire_profil_id IS NOT NULL AND e.decret_requis
     AND ((e.pret_decision AND e.conseil_adopte IS NOT NULL) OR e.a_regulariser)
  UNION ALL
  -- Signataire du catalogue : document à signer et délivrer (hors titres attribués par décret).
  SELECT 'a-signer', e.signataire_profil_id, NULL, NULL
    FROM e
   WHERE e.signataire_profil_id IS NOT NULL AND e.statut = 'droits_payes' AND NOT e.decret_requis
  UNION ALL
  -- Titre attribué par décret : notice d'enregistrement à établir et délivrer.
  SELECT 'notice', e.signataire_profil_id, NULL, NULL
    FROM e
   WHERE e.signataire_profil_id IS NOT NULL AND e.statut = 'droits_payes' AND e.decret_requis
     AND e.decret_enregistre
  UNION ALL
  -- Guichet unique (CPDM) : droits non payés dans le délai ; il décide du rejet motivé (L7-Q10).
  SELECT 'paiement-depasse', s.profil_id, NULL,
         jsonb_build_object('dateLimite', to_char(dd.droits_echeance, 'YYYY-MM-DD'))
    FROM e JOIN service_instructeur s ON s.code = 'CPDM'
    JOIN delai_demande dd ON dd.demande_id = e.id
   WHERE fn_paiement_droits_depasse(e.id)
$$;
REVOKE ALL ON FUNCTION fn_files_demande(bigint) FROM PUBLIC;

-- Tâche horaire (Java, comme les compléments) : rappel à l'usager le jour prévu, une fois par
-- période d'attente des droits ; puis, l'échéance passée, entrée du dossier dans la file du guichet
-- unique (le temps fait entrer dans une file). Idempotente. Retourne le nombre de rappels.
CREATE FUNCTION fn_traiter_delais_droits() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  a record;
  n integer := 0;
BEGIN
  FOR a IN
    SELECT d.id, d.demandeur_id, d.type_document_id, dd.droits_echeance
      FROM demande d JOIN delai_demande dd ON dd.demande_id = d.id
     WHERE d.statut = 'decision' AND dd.droits_rappel <= fn_aujourdhui_conakry()
       AND dd.droits_echeance >= fn_aujourdhui_conakry()
       AND NOT EXISTS (SELECT 1 FROM paiement p
                        WHERE p.demande_id = d.id AND p.objet = 'DROITS'
                          AND p.statut IN ('en_attente', 'a_verifier', 'paye'))
       AND NOT EXISTS (SELECT 1 FROM notification n
                        WHERE n.demande_id = d.id AND n.modele = 'RAPPEL_PAIEMENT_DROITS'
                          AND n.created_at >= dd.droits_depuis)
     ORDER BY d.id
  LOOP
    PERFORM fn_notifier(a.demandeur_id, 'RAPPEL_PAIEMENT_DROITS', a.id, NULL,
                        fn_contenu_demande(a.id)
                        || jsonb_build_object('dateLimite', to_char(a.droits_echeance, 'YYYY-MM-DD'),
                                              'montant_gnf',
                                              fn_tarif_en_vigueur(a.type_document_id, 'DROITS')));
    n := n + 1;
  END LOOP;
  PERFORM fn_actualiser_files(x.id)
     FROM (SELECT d.id FROM demande d JOIN delai_demande dd ON dd.demande_id = d.id
            WHERE d.statut = 'decision' AND dd.droits_echeance < fn_aujourdhui_conakry()
              AND NOT EXISTS (SELECT 1 FROM demande_file df
                               WHERE df.demande_id = d.id AND df.groupe = 'paiement-depasse'
                                 AND df.sortie_le IS NULL)) x;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fn_traiter_delais_droits() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_traiter_delais_droits() TO emine_app;

-- 7. Reprise : délais recalculés (jour de départ non compté, échéance des droits), files à jour
--    sans notification (dossiers déjà visibles dans « À traiter »).
SELECT fn_recalculer_delais();
UPDATE demande_file df SET sortie_le = now()
 WHERE df.sortie_le IS NULL
   AND NOT EXISTS (SELECT 1 FROM fn_files_demande(df.demande_id) m
                    WHERE m.groupe = df.groupe AND m.profil_id = df.profil_id);
INSERT INTO demande_file (demande_id, groupe, profil_id)
SELECT d.id, f.groupe, f.profil_id
  FROM demande d, fn_files_demande(d.id) f
 WHERE d.statut NOT IN ('brouillon', 'delivree', 'archivee', 'rejetee')
ON CONFLICT DO NOTHING;
