-- e-mine · V43 — Délais tenus par dossier (lot 7, performance : seuil de 800 ms sur 51 729 dossiers).
--
-- Avant : listes, retards, tri par échéance et indicateurs recalculaient le délai de chaque dossier
-- à chaque appel (fn_jours_traitement, fn_depart_delai, fn_jours_pause : une dizaine de requêtes
-- par dossier). Sur le volume de mesure, 13 s pour les retards d'un service, 151 s pour les
-- indicateurs de l'année.
--
-- Désormais, l'état du délai de chaque dossier est tenu dans delai_demande, recalculé par trigger
-- à chaque événement qui le change (changement de statut, paiement, complément). Le calcul reste
-- celui de V17/V27 : fn_calculer_delai n'appelle que ces fonctions, seule règle des délais
-- (RegleDelais côté Java). Ce qui varie avec le temps se déduit ensuite sans requête :
--   * délai qui court   : échéance (dernier jour du délai, heure de Conakry), fixe tant qu'aucun
--                         événement ne survient ; jours restants = échéance − aujourd'hui, au plus
--                         délai − 1 (un jour de traitement au moins, comme fn_jours_traitement) ;
--   * délai en pause    : jours de traitement figés (complément en cours, droits attendus) ;
--   * dossier délivré   : jours de traitement à la délivrance, figés.
-- Une demande garde ainsi la règle de son dépôt et les valeurs calculées à chaque événement.

-- 1. État du délai de chaque dossier. Écrit seulement par fn_calculer_delai (propriétaire).
CREATE TABLE delai_demande (
  demande_id     bigint PRIMARY KEY REFERENCES demande(id),
  depart         timestamptz,
  delivree_le    timestamptz,
  echeance       date,
  jours_figes    integer,
  motif_pause    text CHECK (motif_pause IN ('complement', 'droits')),
  seuil_proche   integer,
  calcule_le     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_delai_demande_depart CHECK (depart IS NOT NULL OR (echeance IS NULL AND jours_figes IS NULL)),
  CONSTRAINT ck_delai_demande_etat CHECK (echeance IS NULL OR jours_figes IS NULL)
);
COMMENT ON TABLE delai_demande IS
  'État du délai de chaque dossier (V43), tenu par trigger avec les fonctions de V17/V27';
COMMENT ON COLUMN delai_demande.depart IS 'Départ du délai (fn_depart_delai) ; NULL : pas commencé';
COMMENT ON COLUMN delai_demande.delivree_le IS 'Première délivrance (historique des statuts)';
COMMENT ON COLUMN delai_demande.echeance IS
  'Délai qui court : dernier jour du délai, heure de Conakry (pauses passées incluses)';
COMMENT ON COLUMN delai_demande.jours_figes IS
  'Pause en cours ou dossier délivré : jours de traitement figés (fn_jours_traitement)';
COMMENT ON COLUMN delai_demande.motif_pause IS 'fn_motif_pause au dernier événement';
COMMENT ON COLUMN delai_demande.seuil_proche IS 'fn_seuil_proche (règle du dépôt)';

CREATE INDEX ix_delai_demande_echeance ON delai_demande (echeance) WHERE echeance IS NOT NULL;
CREATE INDEX ix_delai_demande_delivree ON delai_demande (delivree_le) WHERE delivree_le IS NOT NULL;

-- Lecture sous la même règle que le paiement : agent interne, ou demandeur du dossier.
ALTER TABLE delai_demande ENABLE ROW LEVEL SECURITY;
CREATE POLICY delai_demande_acces ON delai_demande FOR SELECT TO emine_app
  USING (fn_est_interne()
         OR EXISTS (SELECT 1 FROM demande d
                     WHERE d.id = delai_demande.demande_id AND d.demandeur_id = fn_current_user_id()));
CREATE POLICY delai_demande_lecture ON delai_demande FOR SELECT TO emine_readonly USING (true);
REVOKE INSERT, UPDATE, DELETE ON delai_demande FROM emine_app;
GRANT SELECT ON delai_demande TO emine_app, emine_readonly;

-- 2. Calcul d'un dossier, avec les seules fonctions de V17/V27. SECURITY DEFINER : un événement
--    déclenché par l'usager (paiement, réponse à un complément) recalcule aussi ce qu'il ne lit pas.
CREATE FUNCTION fn_calculer_delai(p_demande bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  r          version_regle_delai;
  v_delai    integer;
  v_depart   timestamptz;
  v_delivree timestamptz;
  v_ouverte  boolean := false;
  v_echeance date;
  v_figes    integer;
BEGIN
  SELECT d.delai_jours INTO v_delai FROM demande d WHERE d.id = p_demande;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  r := fn_regle_delai(p_demande);
  v_depart := fn_depart_delai(p_demande);
  SELECT min(h.created_at) INTO v_delivree
    FROM historique_statut_demande h
   WHERE h.demande_id = p_demande AND h.nouveau_statut = 'delivree';

  IF v_depart IS NOT NULL THEN
    -- Pause ouverte, comme fn_jours_pause la compte : complément sans réponse ni clôture, ou
    -- décision qui reste le dernier statut (droits attendus).
    v_ouverte :=
      (r.pause_complement AND EXISTS (SELECT 1 FROM complement c
                                        WHERE c.demande_id = p_demande
                                          AND c.repondu_le IS NULL AND c.clos_le IS NULL))
      OR (r.pause_droits AND (SELECT h.nouveau_statut FROM historique_statut_demande h
                                WHERE h.demande_id = p_demande
                                ORDER BY h.id DESC LIMIT 1) = 'decision');
    IF v_delivree IS NOT NULL OR v_ouverte THEN
      -- Pendant une pause, fn_jours_traitement ne varie plus ; après la délivrance non plus.
      v_figes := fn_jours_traitement(p_demande, COALESCE(v_delivree, now()));
    ELSE
      -- Le délai court : jours de traitement à la date J = J − départ + 1 − pauses passées.
      v_echeance := (v_depart AT TIME ZONE 'Africa/Conakry')::date + v_delai - 1
                    + fn_jours_pause(p_demande, v_depart, now());
    END IF;
  END IF;

  INSERT INTO delai_demande AS dd (demande_id, depart, delivree_le, echeance, jours_figes,
                                   motif_pause, seuil_proche, calcule_le)
  VALUES (p_demande, v_depart, v_delivree, v_echeance, v_figes,
          fn_motif_pause(p_demande), fn_seuil_proche(p_demande), now())
  ON CONFLICT (demande_id) DO UPDATE
     SET depart = EXCLUDED.depart, delivree_le = EXCLUDED.delivree_le,
         echeance = EXCLUDED.echeance, jours_figes = EXCLUDED.jours_figes,
         motif_pause = EXCLUDED.motif_pause, seuil_proche = EXCLUDED.seuil_proche,
         calcule_le = EXCLUDED.calcule_le;
END $$;
REVOKE ALL ON FUNCTION fn_calculer_delai(bigint) FROM PUBLIC;

-- 3. Recalcul de tous les dossiers : reprise ci-dessous, et scripts écrits hors application
--    (db/demo, mesures) qui posent session_replication_role = replica (triggers coupés).
CREATE FUNCTION fn_recalculer_delais() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  n integer := 0;
  v bigint;
BEGIN
  FOR v IN SELECT id FROM demande ORDER BY id LOOP
    PERFORM fn_calculer_delai(v);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION fn_recalculer_delais() FROM PUBLIC;

-- 4. Événements qui changent le délai. Ni la règle du dépôt ni le délai de la fiche ne changent
--    ensuite (V18, V27) : ces événements suffisent. Seul écart voulu avec un calcul à la volée :
--    le départ d'un document sans frais au barème (départ au dépôt) est fixé au dernier événement,
--    même si un tarif de frais entre en vigueur plus tard (la demande garde les règles du dépôt).
-- SECURITY DEFINER : l'application n'appelle pas fn_calculer_delai elle-même ; seul ce trigger le
-- fait (une fonction de trigger ne s'appelle pas directement).
CREATE FUNCTION fn_delai_evenement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
BEGIN
  IF TG_TABLE_NAME = 'demande' THEN
    PERFORM fn_calculer_delai(NEW.id);
  ELSIF NEW.demande_id IS NOT NULL THEN
    PERFORM fn_calculer_delai(NEW.demande_id);
  END IF;
  RETURN NULL;
END $$;

-- L'historique ne se corrige pas dans l'application ; une correction en base (reprise, test
-- antidaté) recalcule quand même le délai.
CREATE TRIGGER trg_historique_statut_demande_delai
  AFTER INSERT OR UPDATE OF created_at, nouveau_statut ON historique_statut_demande
  FOR EACH ROW EXECUTE FUNCTION fn_delai_evenement();
CREATE TRIGGER trg_paiement_delai AFTER INSERT OR UPDATE OF statut, date_paiement, objet ON paiement
  FOR EACH ROW EXECUTE FUNCTION fn_delai_evenement();
CREATE TRIGGER trg_complement_delai
  AFTER INSERT OR UPDATE OF demande_le, repondu_le, clos_le ON complement
  FOR EACH ROW EXECUTE FUNCTION fn_delai_evenement();
CREATE TRIGGER trg_demande_delai AFTER UPDATE OF date_depot, delai_jours ON demande
  FOR EACH ROW EXECUTE FUNCTION fn_delai_evenement();

-- 5. Reprise des dossiers existants.
SELECT fn_recalculer_delais();

-- 6. « Traités par moi aujourd'hui » (tableau de bord, filtre de la liste) : les changements de
--    statut d'un auteur depuis une date, sans parcourir l'historique de chaque dossier.
CREATE INDEX ix_historique_auteur ON historique_statut_demande (auteur_id, created_at);
