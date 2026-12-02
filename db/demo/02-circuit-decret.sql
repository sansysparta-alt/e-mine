-- e-mine · démonstration — circuit du décret D/2014/012 (données FICTIVES, lot 7, US-02.13).
-- Deux dossiers de Kadiatou Sylla (Sahel Ressources, persona du seed 1) arrivés à l'étape des avis
-- des instances consultées, sur la fiche en vigueur (V50) :
--   · un permis de recherche (PR) : avis du Comité technique des titres et du Service juridique à
--     enregistrer par le guichet unique (CPDM), puis parapheur du Secrétaire général, puis décision
--     du Ministre ;
--   · une autorisation d'exploitation de carrières temporaires (AECT) : avis du Comité technique à
--     enregistrer par la Direction nationale des Mines, puis décision du Directeur national des
--     Mines (pas de parapheur).
-- Écrits avec les triggers actifs (numéros, fiche du dépôt, transitions) ; les avis techniques
-- requis sont inscrits comme rendus, favorables. Aucun avis d'instance n'est inventé : l'agent les
-- enregistre dans l'application, avec la copie de l'avis signé.
-- Hors du seed minimal (tests et CI ne jouent pas ce fichier). Idempotent : rien n'est fait si ces
-- dossiers existent déjà. Lancé par : pnpm db:demo (après pnpm db:seed).

SET search_path = emine, public;

DO $$
DECLARE
  demandeuse bigint;
  v_code     text;
  dem_id     bigint;
  pay_ref    text;
  frais      bigint;
BEGIN
  SELECT u.id INTO demandeuse FROM utilisateur u WHERE u.email = 'k.sylla@sahel-ressources.test';
  IF demandeuse IS NULL THEN
    RAISE EXCEPTION 'Persona k.sylla absent : lancer d''abord le seed 1.';
  END IF;
  FOREACH v_code IN ARRAY ARRAY['PRE', 'ACT'] LOOP
    IF EXISTS (SELECT 1 FROM demande d JOIN type_document td ON td.id = d.type_document_id
                WHERE d.demandeur_id = demandeuse AND td.code = v_code
                  AND d.statut IN ('recevable', 'avis_rendu')
                  AND cardinality(fn_instances_requises(d.id)) > 0) THEN
      RAISE NOTICE 'Dossier % de démonstration déjà présent : rien à faire.', v_code;
      CONTINUE;
    END IF;
    INSERT INTO demande (type_document_id, demandeur_id, statut)
    SELECT td.id, demandeuse, 'deposee' FROM type_document td WHERE td.code = v_code
    RETURNING id INTO dem_id;

    -- Frais de dossier payés (départ du délai).
    frais := fn_tarif_en_vigueur((SELECT type_document_id FROM demande WHERE id = dem_id),
                                 'FRAIS_DOSSIER');
    IF frais IS NOT NULL THEN
      INSERT INTO paiement (demande_id, objet, moyen, montant_gnf)
      VALUES (dem_id, 'FRAIS_DOSSIER', 'TRESORPAY', frais) RETURNING reference INTO pay_ref;
      UPDATE paiement SET statut = 'en_attente' WHERE reference = pay_ref;
      UPDATE paiement SET statut = 'paye' WHERE reference = pay_ref;
    END IF;

    UPDATE demande SET statut = 'recevable' WHERE id = dem_id;
    -- Avis techniques requis par la fiche du dépôt (US-05.3), rendus favorables.
    IF cardinality(fn_avis_requis(dem_id)) > 0 THEN
      UPDATE demande SET statut = 'en_instruction' WHERE id = dem_id;
      INSERT INTO avis_decision (demande_id, auteur_id, nature, sens, motif)
      SELECT dem_id,
             (SELECT u.id FROM utilisateur u WHERE u.profil_id = r.profil_id ORDER BY u.id LIMIT 1),
             'avis', 'favorable', 'Avis favorable : dossier technique conforme (démonstration).'
        FROM unnest(fn_avis_requis(dem_id)) AS r(profil_id);
      UPDATE demande SET statut = 'avis_rendu' WHERE id = dem_id;
    END IF;
    RAISE NOTICE 'Dossier % de démonstration créé (demande %).', v_code, dem_id;
  END LOOP;
END $$;
