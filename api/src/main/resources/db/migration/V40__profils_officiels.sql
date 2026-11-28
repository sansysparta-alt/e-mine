-- Lot 6-bis, R10 : intitulés officiels et profils « Ministre » et « Secrétaire général » distincts.
-- Écart à D2 (16 profils) décidé par le porteur du projet le 28/11/2026 : 17 profils (docs/02 §6).

-- 1. Intitulés officiels.
UPDATE profil SET libelle = 'Directeur national des Mines' WHERE code = 'DIRECTEUR';
UPDATE profil SET libelle = 'Ministre' WHERE code = 'MINISTRE';

-- 2. Profil 17 : le Secrétaire général consulte tous les dossiers et prépare ceux du Ministre, sans
--    signer ni agir sur eux (la garde V39 le vérifie en base).
ALTER TABLE profil DROP CONSTRAINT profil_numero_check;
ALTER TABLE profil ADD CONSTRAINT profil_numero_check CHECK (numero BETWEEN 1 AND 17);
INSERT INTO profil (numero, code, libelle, est_interne)
VALUES (17, 'SECRETAIRE_GENERAL', 'Secrétaire général', true);

INSERT INTO permission (code, libelle) VALUES ('CONSULTER', 'Consulter tous les dossiers');
INSERT INTO profil_permission (profil_id, permission_id)
SELECT p.id, pm.id
  FROM profil p, permission pm
 WHERE p.code = 'SECRETAIRE_GENERAL' AND pm.code IN ('CONSULTER', 'VERIFIER', 'CADASTRE_LECTURE');
