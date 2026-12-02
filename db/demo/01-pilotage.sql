-- e-mine · démonstration — activité du pilotage (données FICTIVES, lot 6-ter).
-- Pour la présentation au Ministère : environ 120 demandes réparties sur les 12 derniers mois et
-- sur plusieurs types de documents, avec leur historique de statuts et leurs paiements datés, afin
-- que le tableau de bord du Ministre (évolution mensuelle, délais, répartition, encaissements) soit
-- parlant. Demandeuse fictive : Kadiatou Sylla (Sahel Ressources, persona du seed 1) ; le persona
-- principal des tests (Fodé Bangoura) n'est pas touché.
--
-- Écriture directe hors application (session_replication_role = replica : ni triggers ni journal
-- d'audit), dates dans le passé, numéros dans une plage réservée « 9xxxxx » qui ne croise jamais
-- les numéros donnés par la base (fn_next_numero part de 000001 chaque année). Chaque demande garde
-- la fiche, le délai et le signataire en vigueur, comme au dépôt (V18).
-- Hors du seed minimal (US-00.9 : le seed ne crée aucune demande ; tests et CI ne jouent pas ce
-- fichier). Idempotent : rien n'est fait si la plage 9xxxxx existe déjà. Lancé par : pnpm db:demo
-- (après pnpm db:seed), avant une présentation.

SET search_path = emine, public;

DO $$
DECLARE
  -- Documents de la démonstration et poids relatifs (les plus demandés d'abord).
  codes    text[] := ARRAY['ACT','ACP','AEA','PRE','COR','PRC','AGC','PME','AEX','ARF','CCC','EXC','CES'];
  poids    int[]  := ARRAY[  14,    10,   10,    8,    8,    6,    6,    6,    5,    5,    4,    4,    3];
  total    int;
  demandeuse bigint;
  orga     bigint;
  agent    bigint;
  n        int := 0;
  m        int;
  k        int;
  par_mois int;
  tirage   int;
  idx      int;
  td       record;
  ver      record;
  depot    timestamptz;
  t        timestamptz;
  duree    int;
  age      int;
  issue    text;
  dem_id   bigint;
  annee    int;
  frais    bigint;
  droits   bigint;
  seq_pay  int := 0;
  suite    text[];
  s        text;
  prec     text;
  pas      int;
BEGIN
  IF EXISTS (SELECT 1 FROM demande WHERE numero ~ '^DEM-[0-9]{4}-9[0-9]{5}$') THEN
    RAISE NOTICE 'Activité de démonstration déjà présente : rien à faire.';
    RETURN;
  END IF;
  SELECT u.id, u.organisation_id INTO demandeuse, orga
    FROM utilisateur u WHERE u.email = 'k.sylla@sahel-ressources.test';
  SELECT u.id INTO agent FROM utilisateur u WHERE u.email = 'a.camara@e-mine.test';
  IF demandeuse IS NULL THEN
    RAISE EXCEPTION 'Persona k.sylla absent : lancer d''abord le seed 1.';
  END IF;
  SELECT sum(x) INTO total FROM unnest(poids) AS x;

  PERFORM setseed(0.42);  -- même jeu de données à chaque base neuve
  SET LOCAL session_replication_role = replica;

  FOR m IN REVERSE 11..0 LOOP
    -- Activité croissante sur l'année, avec un creux saisonnier (hivernage, juillet-août).
    par_mois := 7 + (11 - m) / 2 + (random() * 4)::int
                - CASE WHEN extract(month FROM now() - make_interval(months => m)) IN (7, 8) THEN 3 ELSE 0 END;
    FOR k IN 1..par_mois LOOP
      -- Document tiré selon les poids.
      tirage := 1 + (random() * (total - 1))::int;
      idx := 1;
      WHILE tirage > poids[idx] LOOP
        tirage := tirage - poids[idx];
        idx := idx + 1;
      END LOOP;
      SELECT * INTO td FROM type_document WHERE code = codes[idx];
      -- Dossiers déposés avant le circuit du décret dans la plateforme (V50, US-02.13) : la
      -- dernière fiche sans avis d'instance ni parapheur, celle de leur dépôt (aucun avis
      -- d'instance n'est inventé) ; à défaut, la fiche en vigueur.
      SELECT * INTO ver FROM version_document
       WHERE type_document_id = td.id AND statut IN ('publiee', 'remplacee') AND actif
       ORDER BY (cardinality(avis_instances) = 0 AND NOT visa_secretaire_general) DESC,
                (statut = 'publiee') DESC, numero DESC
       LIMIT 1;
      CONTINUE WHEN ver.id IS NULL;

      depot := date_trunc('month', now() AT TIME ZONE 'Africa/Conakry') AT TIME ZONE 'Africa/Conakry'
               - make_interval(months => m)
               + make_interval(days => (random() * 27)::int, hours => 8 + (random() * 8)::int);
      CONTINUE WHEN depot > now() - interval '1 day';
      age := extract(day FROM now() - depot)::int;
      -- Durée de traitement : le plus souvent dans le délai du catalogue, parfois au-delà.
      duree := greatest(1, round(ver.delai_jours * (0.35 + random() * (CASE WHEN random() < 0.85 THEN 0.6 ELSE 0.9 END)))::int);
      issue := CASE
                 WHEN age > duree AND random() < 0.88 THEN 'delivree'
                 WHEN age > 3 AND random() < 0.5 THEN 'rejetee'
                 ELSE 'en_cours'
               END;

      n := n + 1;
      annee := extract(year FROM depot AT TIME ZONE 'Africa/Conakry')::int;
      INSERT INTO demande (numero, type_document_id, demandeur_id, organisation_id, statut,
                           date_depot, date_recevabilite, workflow_version, motif_rejet,
                           created_at, updated_at, declaration_honneur_le, version_document_id,
                           delai_jours, signataire_profil_id, regle_delai_version,
                           regle_remboursement_version)
      VALUES (format('DEM-%s-9%s', annee, lpad(n::text, 5, '0')), td.id, demandeuse, orga,
              'brouillon', depot, NULL, 1, NULL, depot - interval '2 hours', depot, depot,
              ver.id, ver.delai_jours, ver.signataire_profil_id, 1, 1)
      RETURNING id INTO dem_id;

      -- Frais de dossier payés le lendemain du dépôt (départ du délai, V27).
      frais := fn_tarif_en_vigueur(td.id, 'FRAIS_DOSSIER');
      IF frais IS NOT NULL THEN
        seq_pay := seq_pay + 1;
        INSERT INTO paiement (reference, demande_id, objet, moyen, montant_gnf, statut,
                              montant_recu_gnf, date_paiement, recu_numero, payeur_id,
                              created_at, updated_at)
        VALUES (format('PAY-%s-9%s', annee, lpad(seq_pay::text, 5, '0')), dem_id, 'FRAIS_DOSSIER',
                CASE WHEN random() < 0.7 THEN 'TRESORPAY' ELSE 'VIREMENT' END::moyen_paiement,
                frais, 'paye', frais, depot + interval '1 day',
                format('REC-%s-9%s', annee, lpad(seq_pay::text, 5, '0')), demandeuse,
                depot + interval '20 hours', depot + interval '1 day');
      END IF;

      -- Historique : les étapes du circuit, réparties sur la durée de traitement.
      suite := CASE issue
                 WHEN 'delivree' THEN ARRAY['deposee','recevable','en_instruction','avis_rendu','decision','droits_payes','delivree']
                 WHEN 'rejetee'  THEN ARRAY['deposee','recevable','en_instruction','rejetee']
                 ELSE (ARRAY['deposee','recevable','en_instruction','avis_rendu'])[1:2 + (random() * 2)::int]
               END;
      prec := 'brouillon';
      pas := 0;
      FOREACH s IN ARRAY suite LOOP
        t := CASE
               WHEN s = 'deposee' THEN depot
               WHEN s = 'delivree' THEN depot + make_interval(days => duree)
               WHEN issue = 'en_cours' THEN depot + make_interval(days => least(age - 1, 1 + pas * 2))
               ELSE depot + make_interval(days => greatest(1, duree * pas / array_length(suite, 1)))
             END;
        INSERT INTO historique_statut_demande (demande_id, ancien_statut, nouveau_statut, auteur_id, created_at)
        VALUES (dem_id, prec::statut_demande, s::statut_demande,
                CASE WHEN s = 'deposee' THEN demandeuse ELSE agent END, t);
        IF s = 'droits_payes' THEN
          droits := fn_tarif_en_vigueur(td.id, 'DROITS');
          IF droits IS NOT NULL THEN
            seq_pay := seq_pay + 1;
            INSERT INTO paiement (reference, demande_id, objet, moyen, montant_gnf, statut,
                                  montant_recu_gnf, date_paiement, recu_numero, payeur_id,
                                  created_at, updated_at)
            VALUES (format('PAY-%s-9%s', annee, lpad(seq_pay::text, 5, '0')), dem_id, 'DROITS',
                    'TRESORPAY', droits, 'paye', droits, t,
                    format('REC-%s-9%s', annee, lpad(seq_pay::text, 5, '0')), demandeuse, t, t);
          END IF;
        END IF;
        IF s = 'recevable' THEN
          UPDATE demande SET date_recevabilite = t WHERE id = dem_id;
        END IF;
        prec := s;
        pas := pas + 1;
      END LOOP;
      UPDATE demande
         SET statut = prec::statut_demande,
             motif_rejet = CASE WHEN prec = 'rejetee'
                                THEN 'Pièces non conformes au catalogue (donnée de démonstration).' END,
             updated_at = t
       WHERE id = dem_id;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'Activité de démonstration : % demandes, % paiements.', n, seq_pay;
END $$;

-- Documents sans frais de dossier mais avec un tarif d'attestation (attestations, extrait de
-- cadastre, agrément PME) : le délai part du paiement de l'attestation (fn_depart_delai). Paiement
-- ajouté le lendemain du dépôt aux demandes de démonstration qui n'en ont pas. Idempotent.
DO $$
DECLARE
  d        record;
  seq_pay  int;
  montant  bigint;
  annee    int;
BEGIN
  SELECT coalesce(max(substring(reference FROM '-9([0-9]{5})$')::int), 0) INTO seq_pay
    FROM paiement WHERE reference ~ '^PAY-[0-9]{4}-9[0-9]{5}$';
  SET LOCAL session_replication_role = replica;
  FOR d IN
    SELECT de.id, de.type_document_id, de.date_depot, de.demandeur_id
      FROM demande de
     WHERE de.numero ~ '^DEM-[0-9]{4}-9[0-9]{5}$'
       AND fn_tarif_en_vigueur(de.type_document_id, 'FRAIS_DOSSIER') IS NULL
       AND fn_tarif_en_vigueur(de.type_document_id, 'ATTESTATION') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM paiement p WHERE p.demande_id = de.id)
     ORDER BY de.id
  LOOP
    seq_pay := seq_pay + 1;
    montant := fn_tarif_en_vigueur(d.type_document_id, 'ATTESTATION');
    annee := extract(year FROM d.date_depot AT TIME ZONE 'Africa/Conakry')::int;
    INSERT INTO paiement (reference, demande_id, objet, moyen, montant_gnf, statut,
                          montant_recu_gnf, date_paiement, recu_numero, payeur_id,
                          created_at, updated_at)
    VALUES (format('PAY-%s-9%s', annee, lpad(seq_pay::text, 5, '0')), d.id, 'ATTESTATION',
            'TRESORPAY', montant, 'paye', montant, d.date_depot + interval '1 day',
            format('REC-%s-9%s', annee, lpad(seq_pay::text, 5, '0')), d.demandeur_id,
            d.date_depot + interval '20 hours', d.date_depot + interval '1 day');
  END LOOP;
END $$;

-- État du délai de chaque dossier (V43) : écrit ci-dessus sans triggers, il est recalculé ici avec
-- les fonctions de la règle des délais.
SELECT fn_recalculer_delais();
