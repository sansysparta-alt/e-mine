-- e-mine · V68 — Virement portant la référence initiale d'un paiement en attente de complément
-- (US-04.12, décision du porteur du 09/12/2026).
--
-- V67 et les migrations antérieures sont appliquées : elles ne se modifient plus (L-22) ; les
-- fonctions sont redéfinies ici. Jusqu'ici, le rapprochement (V30) classait « tardif » (« référence
-- expirée ou annulée ») un virement portant la référence INITIALE d'un paiement en
-- `complement_attendu`. Le demandeur qui vire le reste avec cette référence n'a pourtant rien fait
-- d'anormal. Désormais :
--   1. La ligne est qualifiée « complément probable » (nature `complement`) et reste dans
--      « À vérifier ». RIEN d'automatique : le Responsable fiscal la RATTACHE lui-même au paiement
--      initial (décision `rattache`, motif facultatif, auteur et date tracés sur la ligne, journal
--      d'audit), qui est alors soldé comme pour un complément reçu (RegleEcarts, ServiceEcarts).
--   2. Les décisions toujours possibles sur cette ligne sont celles d'un versement sans
--      contrepartie : proposer le remboursement ou classer (fn_decisions_ligne_releve, reprise de
--      RegleEcarts.pourLigne). Le rattachement s'y ajoute quand le versement couvre le reste.
--   3. Le récapitulatif du relevé (V67) annonce le rattachement quand une ligne le permet à
--      l'import ; aucun nouvel événement, aucune notification par ligne (pas de doublon).
-- Le complément échu (V67) n'est pas modifié : une ligne `complement` non décidée porte sur le
-- paiement, la variante `ligne` invite déjà à la décider avant tout rejet (l'écran « À vérifier »
-- ne propose pas le rejet seul tant que cette ligne attend, EcartRepository).
-- Concurrence : un paiement du reste ne peut plus naître pendant un rattachement ou un rejet du
-- paiement initial (section 5 : verrou sur le paiement initial). Demande rejetée : la somme déjà
-- proposée au remboursement (excédent d'un rattachement, par exemple) est déduite (section 6).

-- 1. Nature et décision de ligne -------------------------------------------------------------------
ALTER TABLE ligne_releve DROP CONSTRAINT ligne_releve_nature_check;
ALTER TABLE ligne_releve ADD CONSTRAINT ligne_releve_nature_check
  CHECK (nature IN ('conforme', 'inferieur', 'superieur', 'inconnue', 'doublon', 'tardif',
                    'retour', 'complement'));
COMMENT ON COLUMN ligne_releve.nature IS
  'Résultat du rapprochement : conforme, inférieur, supérieur, inconnue, doublon, tardif, retour,'
  ' complement (référence initiale d''un paiement en attente de complément, V68)';

COMMENT ON COLUMN ligne_releve.ecart_gnf IS
  'Écart en GNF. inférieur/supérieur : montant reçu moins montant attendu ; doublon, tardif :'
  ' montant reçu ; retour : moins le montant débité ; complement (V68) : montant reçu moins reste'
  ' attendu du paiement initial au rapprochement (0 : couvre exactement le reste ; positif :'
  ' excédent ; négatif : il manque encore)';

ALTER TABLE ligne_releve DROP CONSTRAINT ligne_releve_decision_check;
ALTER TABLE ligne_releve ADD CONSTRAINT ligne_releve_decision_check
  CHECK (decision IN ('valide', 'rejete', 'associe', 'classe', 'rembourse', 'complement',
                      'rattache'));

-- 2. Rapprochement : reprise de V30, un cas de plus avant « tardif » --------------------------------
-- ecart_gnf d'une ligne `complement` : versement moins reste attendu (0 : couvre exactement le
-- reste ; positif : excédent ; négatif : il manque encore).
CREATE OR REPLACE FUNCTION fn_rapprocher_releve(p_releve_id bigint)
RETURNS TABLE (rapprochees integer, ecarts integer, inconnues integer) LANGUAGE plpgsql AS
$$
DECLARE
  l     ligne_releve%ROWTYPE;
  p     paiement%ROWTYPE;
  v_ref text;
BEGIN
  rapprochees := 0; ecarts := 0; inconnues := 0;
  FOR l IN SELECT * FROM ligne_releve
            WHERE releve_id = p_releve_id AND statut = 'non_traitee'
            ORDER BY numero_ligne NULLS LAST, id
  LOOP
    v_ref := fn_reference_paiement_lue(l.libelle);
    p := NULL;
    IF v_ref IS NOT NULL THEN
      SELECT * INTO p FROM paiement WHERE reference = v_ref AND moyen = 'VIREMENT' FOR UPDATE;
    END IF;

    IF l.sens = 'D' THEN
      -- Retour bancaire ou frais : rien n'est changé, le Responsable fiscal décide.
      UPDATE ligne_releve SET statut = 'ecart', nature = 'retour', reference_lue = v_ref,
                              paiement_id = p.id, ecart_gnf = -l.montant_gnf
       WHERE id = l.id;
      ecarts := ecarts + 1;
    ELSIF p.id IS NULL THEN
      UPDATE ligne_releve SET statut = 'inconnue', nature = 'inconnue', reference_lue = v_ref
       WHERE id = l.id;
      inconnues := inconnues + 1;
    ELSIF p.statut IN ('initie', 'en_attente') AND p.montant_gnf = l.montant_gnf THEN
      IF p.statut = 'initie' THEN UPDATE paiement SET statut = 'en_attente' WHERE id = p.id; END IF;
      UPDATE paiement SET statut = 'paye', montant_recu_gnf = l.montant_gnf,
                          date_paiement = l.date_operation::timestamptz
       WHERE id = p.id;
      UPDATE ligne_releve SET statut = 'rapprochee', nature = 'conforme', reference_lue = v_ref,
                              paiement_id = p.id, ecart_gnf = 0
       WHERE id = l.id;
      rapprochees := rapprochees + 1;
    ELSIF p.statut IN ('initie', 'en_attente') THEN
      -- Montant différent : le paiement attend la décision du Responsable fiscal.
      IF p.statut = 'initie' THEN UPDATE paiement SET statut = 'en_attente' WHERE id = p.id; END IF;
      UPDATE paiement SET statut = 'a_verifier', montant_recu_gnf = l.montant_gnf WHERE id = p.id;
      UPDATE ligne_releve
         SET statut = 'ecart', reference_lue = v_ref, paiement_id = p.id,
             nature = CASE WHEN l.montant_gnf < p.montant_gnf THEN 'inferieur' ELSE 'superieur' END,
             ecart_gnf = l.montant_gnf - p.montant_gnf
       WHERE id = l.id;
      ecarts := ecarts + 1;
    ELSIF p.statut IN ('paye', 'a_verifier', 'remboursement_demande', 'rembourse') THEN
      -- Deuxième versement pour un paiement déjà reçu.
      UPDATE ligne_releve SET statut = 'ecart', nature = 'doublon', reference_lue = v_ref,
                              paiement_id = p.id, ecart_gnf = l.montant_gnf
       WHERE id = l.id;
      ecarts := ecarts + 1;
    ELSIF p.statut = 'complement_attendu' THEN
      -- V68 : référence initiale d'un paiement en attente de complément : complément probable.
      -- Le paiement ne change pas ; le Responsable fiscal décide (rattacher, rembourser, classer).
      UPDATE ligne_releve SET statut = 'ecart', nature = 'complement', reference_lue = v_ref,
                              paiement_id = p.id,
                              ecart_gnf = l.montant_gnf - (p.montant_gnf - p.montant_recu_gnf)
       WHERE id = l.id;
      ecarts := ecarts + 1;
    ELSE
      -- Référence expirée, annulée, refusée ou rejetée : versement tardif.
      UPDATE ligne_releve SET statut = 'ecart', nature = 'tardif', reference_lue = v_ref,
                              paiement_id = p.id, ecart_gnf = l.montant_gnf
       WHERE id = l.id;
      ecarts := ecarts + 1;
    END IF;
  END LOOP;
  RETURN NEXT;
END $$;

-- 3. Décisions toujours possibles sur une ligne (reprise de V67 + `complement`) ---------------------
-- Reprise de RegleEcarts.pourLigne(nature, false, false) : pour `complement`, le rattachement dépend
-- du reste attendu et n'y figure pas (il est ajouté par la règle quand il est possible).
CREATE OR REPLACE FUNCTION fn_decisions_ligne_releve(p_nature text) RETURNS text[]
LANGUAGE sql IMMUTABLE AS
$$
  SELECT CASE p_nature
           WHEN 'superieur'  THEN ARRAY['CLASSER']
           WHEN 'inferieur'  THEN ARRAY['CLASSER']
           WHEN 'inconnue'   THEN ARRAY['ASSOCIER', 'CLASSER']
           WHEN 'tardif'     THEN ARRAY['ASSOCIER', 'REMBOURSER', 'CLASSER']
           WHEN 'doublon'    THEN ARRAY['REMBOURSER', 'CLASSER']
           WHEN 'retour'     THEN ARRAY['CLASSER']
           WHEN 'complement' THEN ARRAY['REMBOURSER', 'CLASSER']
           ELSE '{}'::text[]
         END
$$;

-- 4. Récapitulatif d'un relevé importé : reprise de V67 ---------------------------------------------
-- Ajout : « rattacher » est annoncé si, à l'import, une ligne `complement` couvre le reste attendu
-- d'un paiement toujours en attente de complément (même condition que RegleEcarts.rattachable,
-- hors paiement du reste en cours, que le texte ne promet pas : « selon la ligne »). Variantes
-- `rattacher` (rattacher, rembourser, classer) et `rattacherAssocier` (avec associer).
CREATE OR REPLACE FUNCTION fn_notifier_releve_a_decider(p_releve bigint) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  r           releve_bancaire%ROWTYPE;
  v_nombre    integer;
  v_decisions text[];
  v_variante  text;
  v_mentions  jsonb;
BEGIN
  SELECT * INTO r FROM releve_bancaire WHERE id = p_releve;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM notification x
                           WHERE x.modele = 'RELEVE_A_DECIDER'
                             AND x.contenu ->> 'releve_id' = p_releve::text) THEN
    RETURN 0;
  END IF;
  SELECT count(*) INTO v_nombre FROM ligne_releve l
   WHERE l.releve_id = p_releve AND fn_ligne_releve_recapitulee(l.statut, l.decision, l.nature);
  IF v_nombre = 0 THEN
    RETURN 0;
  END IF;
  SELECT COALESCE(array_agg(DISTINCT d), '{}') INTO v_decisions
    FROM ligne_releve l, unnest(fn_decisions_ligne_releve(l.nature)) AS d
   WHERE l.releve_id = p_releve AND fn_ligne_releve_recapitulee(l.statut, l.decision, l.nature);
  IF NOT EXISTS (
       SELECT 1 FROM ligne_releve l
        WHERE l.releve_id = p_releve
          AND fn_ligne_releve_recapitulee(l.statut, l.decision, l.nature)
          AND 'ASSOCIER' = ANY (fn_decisions_ligne_releve(l.nature))
          AND EXISTS (SELECT 1 FROM paiement v
                       WHERE v.moyen = 'VIREMENT' AND v.statut IN ('initie', 'en_attente')
                         AND v.montant_gnf = l.montant_gnf)) THEN
    v_decisions := array_remove(v_decisions, 'ASSOCIER');
  END IF;
  IF EXISTS (SELECT 1 FROM ligne_releve l JOIN paiement p ON p.id = l.paiement_id
              WHERE l.releve_id = p_releve AND l.nature = 'complement'
                AND fn_ligne_releve_recapitulee(l.statut, l.decision, l.nature)
                AND p.statut = 'complement_attendu'
                AND l.montant_gnf >= p.montant_gnf - p.montant_recu_gnf) THEN
    v_decisions := array_append(v_decisions, 'RATTACHER');
  END IF;
  IF EXISTS (SELECT 1 FROM ligne_releve l
              WHERE l.releve_id = p_releve AND l.nature IN ('inferieur', 'superieur')) THEN
    v_mentions := jsonb_build_array('montantsDifferents');
  END IF;
  v_variante := CASE
                  WHEN 'RATTACHER' = ANY (v_decisions) AND 'ASSOCIER' = ANY (v_decisions)
                    THEN 'rattacherAssocier'
                  WHEN 'RATTACHER' = ANY (v_decisions) THEN 'rattacher'
                  WHEN 'ASSOCIER' = ANY (v_decisions) AND 'REMBOURSER' = ANY (v_decisions) THEN NULL
                  WHEN 'ASSOCIER' = ANY (v_decisions) THEN 'associer'
                  WHEN 'REMBOURSER' = ANY (v_decisions) THEN 'rembourser'
                  ELSE 'classer'
                END;
  RETURN fn_notifier_abonnes(
           'RELEVE_A_DECIDER', NULL, NULL,
           jsonb_strip_nulls(jsonb_build_object(
             'releve_id', p_releve,
             'nombre', v_nombre,
             'banque', r.banque,
             'dateReleve', r.date_releve,
             'variante', v_variante,
             'mentions', v_mentions,
             'chemin', '/a-verifier')));
END $$;
REVOKE ALL ON FUNCTION fn_notifier_releve_a_decider(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_notifier_releve_a_decider(bigint) TO emine_app;

-- 5. Paiement du reste : cohérence contrôlée SOUS VERROU (reprise de V37) ----------------------------
-- Le paiement initial est lu FOR UPDATE : un rattachement (V68) ou un rejet en cours sur lui est
-- attendu, puis son état validé (payé ou rejeté : refus PAY-019). Sans ce verrou, un paiement du
-- reste créé pendant le rattachement échappait à son annulation (double encaissement possible).
CREATE OR REPLACE FUNCTION fn_paiement_complement() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  initial paiement%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.complement_de IS DISTINCT FROM OLD.complement_de THEN
      RAISE EXCEPTION 'Le lien d''un complément est figé' USING ERRCODE = 'P0001', HINT = 'PAY-019';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.complement_de IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO initial FROM paiement WHERE id = NEW.complement_de FOR UPDATE;
  IF initial.id IS NULL OR initial.complement_de IS NOT NULL
     OR initial.statut <> 'complement_attendu'
     OR NEW.demande_id <> initial.demande_id OR NEW.objet <> initial.objet
     OR NEW.montant_gnf <> initial.montant_gnf - initial.montant_recu_gnf THEN
    RAISE EXCEPTION 'Aucun complément de ce montant n''est attendu pour ce paiement'
      USING ERRCODE = 'P0001', HINT = 'PAY-019';
  END IF;
  RETURN NEW;
END $$;

-- 6. Demande rejetée : remboursement des frais proposé (reprise de V32) ------------------------------
-- La somme déjà proposée, validée ou rendue sur le paiement (hors remboursement refusé) est déduite,
-- comme pour une proposition faite à la main (R7, ServiceRemboursements.proposer) : un excédent
-- déjà proposé (rattachement d'un complément, validation au montant supérieur) ne l'est jamais deux
-- fois. Rien n'est proposé s'il ne reste rien.
CREATE OR REPLACE FUNCTION fn_demande_rejetee_remboursement() RETURNS trigger LANGUAGE plpgsql AS
$$
DECLARE
  p        paiement%ROWTYPE;
  v_engage bigint;
  v_reste  bigint;
BEGIN
  IF NOT COALESCE((SELECT r.rembourser_si_rejet FROM version_regle_remboursement r
                    WHERE r.version = NEW.regle_remboursement_version), false) THEN
    RETURN NULL;
  END IF;
  FOR p IN SELECT * FROM paiement
            WHERE demande_id = NEW.id AND statut = 'paye'
              AND objet IN ('FRAIS_DOSSIER', 'ATTESTATION')
            FOR UPDATE
  LOOP
    SELECT COALESCE(sum(r.montant_gnf), 0) INTO v_engage
      FROM remboursement r WHERE r.paiement_id = p.id AND r.statut <> 'refuse';
    v_reste := COALESCE(p.montant_recu_gnf, p.montant_gnf) - v_engage;
    CONTINUE WHEN v_reste <= 0;
    INSERT INTO remboursement (paiement_id, motif, montant_gnf, demande_par, explication)
    VALUES (p.id, 'rejet_demande', v_reste,
            COALESCE(fn_current_user_id(), p.payeur_id, NEW.demandeur_id),
            'Demande rejetée : remboursement des frais prévu par la règle de son dépôt');
    UPDATE paiement SET statut = 'remboursement_demande' WHERE id = p.id;
  END LOOP;
  RETURN NULL;
END $$;
