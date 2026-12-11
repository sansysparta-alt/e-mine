# Reprise — 10/12/2026

## État

- **Lot N1 (conformité aux documents du 30/11/2026) : codé, fusionné et recetté le 10/12/2026.** Migrations **V1 à V71** sur `main`. Dernières PR : #184 (US-07.9, alerte « virement déclaré à rapprocher », V71), #183 et #186 (corrections et finitions de la recette N1). Aucune PR ouverte.
- Bilan : `docs/03` §10 (« Lot N1 — Bilan ») ; règles du décret ↔ écran ↔ test : `docs/10` ; leçons : `docs/09` (L-47 à L-50 ajoutées).
- **Priorité des sources** (08/12/2026, provisoire) : décret et Code minier, puis cahier des charges (note du 30/11 et maquettes), puis décisions du projet.

## Sur le poste (après fusion)

1. `git switch main && git pull --ff-only`.
2. `pnpm api:client` (OpenAPI modifié : `/encaissements/virements-a-rapprocher`).
3. Redémarrer `pnpm dev` (code Java ; V71 appliquée au démarrage).

Ni `pnpm install`, ni `pnpm db:seed`, ni reset Keycloak, ni nouvelle variable `.env`. Les essais E2E ajoutent des paiements de démonstration à la base locale (les recettes du mois montent) : normal.

## Non fait, et pourquoi

- **Notification du demandeur à l'annulation de la référence du reste** : règle à trancher (lot N2).
- **Trace « 2 500 000 puis 500 000 GNF »** dans le détail d'un paiement : demande une migration (`ligne_releve` sous RLS agents), hors lot.
- **Statut du dossier « Frais à payer »** tant que le montant n'est pas complet : conservé (décision du 10/12/2026).
- **Délai légal de 30 jours** après quittance du droit fixe : pas affiché à part du délai cible (N4).
- **Vérification publique** : lit la fiche courante, pas celle du dépôt.
- **Paiement partiel inférieur au reste**, **complément de droits tardif** (15 jours ouvrables) : règles à trancher.
- **Secrétaire général** : deux lignes « Dossier au parapheur » (légitime) ; titre « Dossier présenté de nouveau » proposé.
- Finitions laissées : saut de mise en page de la répartition par document sur mobile ; « Aucun paiement reconnu » répété sur `/a-verifier` ; sous-texte lourd de « Autres dossiers en cours » ; cible tactile de « Enregistrer le brouillon » ; verbe « Consulter » du guichet.
- Alerte Dependabot glob 7.2.3 : fermée le 10/12/2026 (outil de développement seul, `@lhci/cli`). CodeQL non activé.

## Points ouverts

- **Recette** du lot 7 (A2 #154, A3 #155) ; guichet : « À cette étape depuis … le … » à voir sur une demande en cours ; texte du débit « Débit : retour ou frais bancaires » à valider ; la notification « virement déclaré » repasse « non lue » quand le compteur augmente (à valider).
- **À confirmer avec le Ministère** : tarif du PR (3 000 000 GNF, absent des documents du 30/11), point de départ des 45 jours.
- Questions Q1 à Q15 et ordre des lots N1-b, N2 à N7 : `docs/12-ecarts-note-30-11.md` (local) ; décisions du porteur : `docs/01` §3 ; L7-Q13 en attente du responsable.
- Référence du texte d'un délai légal : obligatoire, non contrôlée ; durées de validité PR, CM, AR à confirmer. Format réel du relevé et convention TrésorPay à obtenir ; textes juridiques provisoires à valider.
- Poste chargé : `--concurrency=1` et `VITEST_MAX_WORKERS=2` ; `pnpm e2e:fumee` se lance à part (L-39). Le job « Build et tests back » de la CI peut être annulé à 30 min (infrastructure) : relancer avec `gh run rerun --failed`.
