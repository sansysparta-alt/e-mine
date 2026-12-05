-- e-mine · V63 — Actes publiés (US-10.6, seconde moitié de C2 ; décision du porteur L7-Q9).
--
-- Le site public publie la NOTICE des actes signés : type, numéro, société titulaire, substance,
-- préfecture, date, avec un lien vers la vérification publique. Jamais le PDF signé, aucune donnée
-- personnelle du titulaire ou de l'investisseur.
--
-- Le périmètre se lit dans la base, pas dans le code :
--   * `type_acte_publie` : liste explicite des types publiés. Un type qui n'y figure pas n'est
--     jamais publié, même si le catalogue en crée de nouveaux (« publié » ne se déduit pas).
--     Publiés : les titres de la CPDM et les autorisations de la DNM, sauf les substances chimiques
--     (AUSC) et la carte de prospecteur (CP). Les explosifs (AEXP…) n'y sont pas : aucune
--     publication. Cartes, attestations, copies, extraits, cessions et agréments ne sont pas des
--     actes à publier.
--   * `fn_actes_publies` : seul chemin de lecture public. SECURITY DEFINER (la RLS de `demande`
--     cache tout à un visiteur), mais elle ne SAIT renvoyer que les champs de la notice : le type
--     de retour ne contient ni demandeur, ni NIF, RCCM, adresse, téléphone, e-mail, ni motif.
--     Une société titulaire est exigée : un acte sans organisation (personne physique, AEA
--     individuelle) n'est pas publié. Un document révoqué disparaît de la liste.

CREATE TABLE type_acte_publie (
  type_document_id smallint PRIMARY KEY REFERENCES type_document(id)
);
COMMENT ON TABLE type_acte_publie IS
  'Types de documents dont la notice est publiée sur le site public (V63, L7-Q9) : liste explicite';

INSERT INTO type_acte_publie (type_document_id)
SELECT id FROM type_document
 WHERE categorie IN ('TITRES_CPDM', 'AUTORISATIONS_DNM')
   AND sigle NOT IN ('AUSC', 'CP');

CREATE FUNCTION fn_actes_publies(p_sigle text, p_limite integer, p_decalage integer)
RETURNS TABLE (
  numero            text,
  sigle             text,
  libelle_fr        text,
  libelle_en        text,
  societe_titulaire text,
  substance_fr      text,
  substance_en      text,
  prefecture        text,
  date_acte         date,
  code_qr           text,
  total             bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = emine, pg_temp AS
$$
  WITH acte AS (
    SELECT d.numero,
           COALESCE(v.sigle, td.sigle)           AS sigle,
           COALESCE(v.libelle_fr, td.libelle_fr) AS libelle_fr,
           COALESCE(v.libelle_en, td.libelle_en) AS libelle_en,
           o.raison_sociale AS societe_titulaire,
           s.libelle_fr     AS substance_fr,
           s.libelle_en     AS substance_en,
           p.nom            AS prefecture,
           (d.delivre_le AT TIME ZONE 'Africa/Conakry')::date AS date_acte,
           d.code_qr,
           d.delivre_le
      FROM document_delivre d
      JOIN type_acte_publie tap ON tap.type_document_id = d.type_document_id
      JOIN type_document td ON td.id = d.type_document_id
      LEFT JOIN demande dm ON dm.id = d.demande_id
      -- Sigle et libellé de la fiche gardée par le dépôt (un document garde les termes de son dépôt).
      LEFT JOIN version_document v ON v.id = dm.version_document_id
      LEFT JOIN titre t ON t.id = COALESCE(d.titre_id, dm.titre_id)
      -- Société titulaire : celle du dépôt, sinon celle du titre repris. Aucune société : pas publié.
      JOIN organisation o ON o.id = COALESCE(dm.organisation_id, t.titulaire_id)
      LEFT JOIN substance s ON s.id = COALESCE(
             dm.substance_id,
             (SELECT ts.substance_id FROM titre_substance ts
               WHERE ts.titre_id = t.id ORDER BY ts.principale DESC, ts.substance_id LIMIT 1))
      LEFT JOIN prefecture p ON p.id = COALESCE(dm.prefecture_id, t.prefecture_id)
     WHERE d.statut = 'valide'
       AND o.deleted_at IS NULL
       AND (p_sigle IS NULL OR COALESCE(v.sigle, td.sigle) = p_sigle))
  SELECT a.numero, a.sigle, a.libelle_fr, a.libelle_en, a.societe_titulaire, a.substance_fr,
         a.substance_en, a.prefecture, a.date_acte, a.code_qr, count(*) OVER () AS total
    FROM acte a
   ORDER BY a.delivre_le DESC, a.numero DESC
   LIMIT p_limite OFFSET p_decalage
$$;
COMMENT ON FUNCTION fn_actes_publies(text, integer, integer) IS
  'Notices des actes publiés (V63, L7-Q9) : seuls champs publics, société titulaire exigée, révoqués exclus';
