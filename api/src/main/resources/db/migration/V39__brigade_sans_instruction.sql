-- Lot 6-bis, P1.1 : la Brigade anti-fraude n'agit jamais sur un dossier.
-- Elle vérifie les documents et les signale à leur signataire (US-06.8) ; elle n'instruit pas.
-- 1. Retrait du droit INSTRUIRE hérité du schéma fourni (V1).
DELETE FROM profil_permission pp
 USING profil p, permission pm
 WHERE pp.profil_id = p.id AND pp.permission_id = pm.id
   AND p.code = 'BRIGADE' AND pm.code = 'INSTRUIRE';

-- 2. Droit explicite « signaler » (remplace la reconnaissance par le code du profil dans l'écran).
INSERT INTO permission (code, libelle) VALUES ('SIGNALER', 'Signaler un document à son signataire');
INSERT INTO profil_permission (profil_id, permission_id)
SELECT p.id, pm.id FROM profil p, permission pm
 WHERE p.code = 'BRIGADE' AND pm.code = 'SIGNALER';

-- 3. Garde en base : un agent interne ne modifie un dossier (statut, pièces, compléments, avis,
--    passages, document délivré) que s'il en a le droit. Les traitements sans utilisateur
--    (confirmation TrésorPay, tâches planifiées, migrations) et les usagers (RLS) ne sont pas visés.
CREATE FUNCTION fn_peut_agir_sur_dossier() RETURNS boolean LANGUAGE sql STABLE AS
$$
  SELECT fn_current_user_id() IS NULL
      -- Profil lu en base (et non le drapeau de session) : un usager externe reste soumis à la RLS.
      OR NOT EXISTS (SELECT 1 FROM utilisateur u JOIN profil p ON p.id = u.profil_id
                      WHERE u.id = fn_current_user_id() AND p.est_interne)
      OR fn_a_permission('INSTRUIRE')
      OR fn_a_permission('SIGNER')
      OR fn_a_permission('ENCAISSER')
      OR fn_a_permission('VALIDER_REMBOURSEMENT')
$$;

CREATE FUNCTION fn_garde_action_dossier() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF NOT fn_peut_agir_sur_dossier() THEN
    RAISE EXCEPTION 'Votre profil consulte les dossiers mais n''agit pas sur eux (%)', TG_TABLE_NAME
      USING ERRCODE = '42501', HINT = 'PERM-001';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER trg_demande_garde_action BEFORE UPDATE ON demande
  FOR EACH ROW EXECUTE FUNCTION fn_garde_action_dossier();
CREATE TRIGGER trg_complement_garde_action BEFORE INSERT OR UPDATE ON complement
  FOR EACH ROW EXECUTE FUNCTION fn_garde_action_dossier();
CREATE TRIGGER trg_avis_decision_garde_action BEFORE INSERT OR UPDATE ON avis_decision
  FOR EACH ROW EXECUTE FUNCTION fn_garde_action_dossier();
CREATE TRIGGER trg_passage_dossier_garde_action BEFORE INSERT OR UPDATE ON passage_dossier
  FOR EACH ROW EXECUTE FUNCTION fn_garde_action_dossier();
CREATE TRIGGER trg_document_delivre_garde_action BEFORE INSERT OR UPDATE ON document_delivre
  FOR EACH ROW EXECUTE FUNCTION fn_garde_action_dossier();
