-- Lot 7 · US-02.11 — Numéro des documents délivrés par sigle officiel (décision L7-Q4).
--
-- Un nouveau document reçoit <SIGLE>-AAAA-NNNN (PESI-2026-0001, AEXP-A-2026-0001) au lieu du code
-- technique à 3 lettres (PSI-2026-0001). Le sigle est celui de la version de la fiche gardée par la
-- demande au dépôt (une demande garde les versions de son dépôt) ; à défaut (titre repris de
-- l'existant, sans demande), celui de la fiche en vigueur. Les documents déjà délivrés gardent leur
-- numéro.
--
-- Le compteur est tenu par préfixe (fn_next_numero) : deux fiches qui ont porté le même préfixe
-- (code d'une fiche, sigle d'une autre) partagent le même compteur, si bien qu'un numéro reste
-- unique. Les préfixes des numéros de demande, de paiement, de reçu et de remboursement sont
-- réservés : un sigle qui les reprendrait ferait sauter des numéros dans ces séries.

-- Une seule règle, pour l'API (qui tire le numéro avant de produire le PDF) et pour le trigger.
CREATE FUNCTION fn_prochain_numero_document(p_type_document smallint, p_demande bigint)
RETURNS text LANGUAGE sql VOLATILE AS
$$
  SELECT fn_next_numero(
           COALESCE(
             (SELECT v.sigle FROM demande d JOIN version_document v ON v.id = d.version_document_id
               WHERE d.id = p_demande),
             (SELECT sigle FROM type_document WHERE id = p_type_document)),
           4)
$$;
REVOKE ALL ON FUNCTION fn_prochain_numero_document(smallint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fn_prochain_numero_document(smallint, bigint) TO emine_app;

CREATE OR REPLACE FUNCTION fn_document_delivre_numero() RETURNS trigger LANGUAGE plpgsql AS
$$
BEGIN
  IF NEW.numero IS NULL THEN
    NEW.numero := fn_prochain_numero_document(NEW.type_document_id, NEW.demande_id);
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE document_delivre DROP CONSTRAINT ck_document_delivre_numero;
-- Ancien format (code à 3 lettres) ou sigle officiel (2 à 5 majuscules, suffixe -A à -ABCD).
ALTER TABLE document_delivre
  ADD CONSTRAINT ck_document_delivre_numero
  CHECK (numero ~ '^[A-Z]{2,5}(-[A-Z]{1,4})?-[0-9]{4}-[0-9]{4,}$');

ALTER TABLE version_document
  ADD CONSTRAINT version_document_sigle_reserve_check
  CHECK (sigle NOT IN ('DEM', 'PAY', 'REC', 'RMB'));
ALTER TABLE type_document
  ADD CONSTRAINT type_document_sigle_reserve_check
  CHECK (sigle NOT IN ('DEM', 'PAY', 'REC', 'RMB'));
