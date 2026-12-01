-- e-mine · V48 — Intitulés de signataire retirés (lot 7, US-02.14 ; règle R10, décret D/2014/012).
--
-- « Directeur général » et « Directeur national » désignaient le Directeur national des Mines
-- (V44) : ils restent dans le référentiel pour les versions et documents passés, mais ne sont plus
-- proposés à l'administrateur et une nouvelle version de fiche ne peut plus les porter.

ALTER TABLE titre_signataire ADD COLUMN retire boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN titre_signataire.retire IS
  'Intitulé gardé pour l''historique, plus proposé pour une nouvelle version de fiche (V48)';
UPDATE titre_signataire SET retire = true
 WHERE libelle IN ('Directeur général', 'Directeur national');

-- Garde-fou en base : l'API ne propose déjà que les intitulés en vigueur. Le nom du trigger le fait
-- passer avant les autres (ordre alphabétique) : l'erreur dit la vraie cause.
CREATE FUNCTION fn_version_document_titre_en_vigueur() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM titre_signataire WHERE libelle = NEW.signe_par AND retire) THEN
    RAISE EXCEPTION 'Intitulé de signataire retiré : %', NEW.signe_par
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION fn_version_document_titre_en_vigueur() FROM PUBLIC;

CREATE TRIGGER trg_version_document_a_titre_en_vigueur
  BEFORE INSERT ON version_document
  FOR EACH ROW EXECUTE FUNCTION fn_version_document_titre_en_vigueur();
