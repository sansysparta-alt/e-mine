-- e-mine · V59 — Rappel des droits : montant de la version du dépôt (lot 7, US-02.16, PR A3).
--
-- Une demande garde les tarifs de son dépôt (gouvernance, V19) : le rappel à l'usager annonce les
-- droits de la version de la fiche du dépôt, et non le tarif en vigueur le jour du rappel. Repli sur
-- le tarif en vigueur pour une demande sans version (données antérieures à V19).

CREATE OR REPLACE FUNCTION fn_traiter_delais_droits() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
DECLARE
  a record;
  n integer := 0;
BEGIN
  FOR a IN
    SELECT d.id, d.demandeur_id, dd.droits_echeance,
           COALESCE(v.droits_gnf, fn_tarif_en_vigueur(d.type_document_id, 'DROITS')) AS droits_gnf
      FROM demande d JOIN delai_demande dd ON dd.demande_id = d.id
      LEFT JOIN version_document v ON v.id = d.version_document_id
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
                                              'montant_gnf', a.droits_gnf));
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
