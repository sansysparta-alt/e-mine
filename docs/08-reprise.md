# Reprise — 29/11/2026

## PR à fusionner, dans cet ordre

1. **#127 `fix/6bis-site-connexion`** (base `main`) : site public (gabarit commun, 4 étapes, nombre de documents lu dans le catalogue, mentions légales) et connexion (« Chaque connexion est enregistrée », « Créer un compte » investisseur avec vérification de l'e-mail, fiche créée à la première connexion).
2. **#128 `fix/6bis-tableau-ministre`** (empilée sur #127, contient #127) : évolution des 12 derniers mois, délai moyen par document, export PDF du pilotage ; clôture du lot (ce fichier, `docs/03`, `CLAUDE.md`).

## Après la fusion, sur le poste

1. `pnpm install` : nouvelle dépendance Recharts.
2. `pnpm api:client` : OpenAPI modifiée (évolution mensuelle, export « rapport »).
3. `pnpm infra:keycloak:reset` : realm modifié (inscription ouverte, attribut téléphone, rôle par défaut Investisseur, téléphones des personas).
4. Redémarrer `pnpm dev` : code Java modifié (l'API ne se recharge pas seule).

5. `pnpm db:seed` : la base de développement n'a pas encore le persona Secrétaire général ajouté par #122 (`s.toure@e-mine.test`) ; sans lui, son test de fumée affiche « Votre compte n'est pas encore activé ».

Aucune migration, aucune variable nouvelle.

## État

- **Lot 6 bis** : terminé avec #127 et #128 (#118 à #123 déjà fusionnées). Bilan : `docs/03` §10.
- **Outillage** (plan du 29/11/2026) : étapes 1 à 3 faites (#124 à #126) ; 4 à faire : hook de début de session affichant l'état réel du dépôt (branche, PR ouvertes, dernière migration, copie sur `main`) ; 5 plus tard : worktrees limités aux stories indépendantes.
- **Lot 7** (catalogue réel du Ministère) : sur accord du porteur, après la recette du lot 6 bis. Il comprend maintenant **US-01.9** (organisation de l'investisseur) et l'intitulé « Directeur national des Mines » sur le PDF et la vérification publique.

## Non fait, et pourquoi

- Titre « Directeur national des Mines » dans le seed : reporté au lot 7. Il passe par une nouvelle version gouvernée des fiches (clé étrangère vers `titre_signataire`).
- Captures de la page d'inscription Keycloak : non prises, car le realm de développement n'a pas été réinitialisé (étape 3 ci-dessus). Test du realm et test d'intégration de l'API à la place.

## Points ouverts

- **Date d'effet propre des fiches du catalogue** : US-02.15 du lot 7.
- **Séparation des tâches** sur les remboursements (le Responsable fiscal propose, le Directeur valide) : à confirmer en recette.
- **Format réel du relevé** et **convention TrésorPay** à obtenir de la banque et du Trésor ; `RELEVE_EXEMPLE_ACTIF=false` en recette et production.
- « Directeur général » (AEX, ARF) : c'est le **Directeur national des Mines** (porteur, 29/11/2026), à appliquer au lot 7.
- Noms de DTO en double antérieurs au lot 5 (`ApprobationDto`, `MotifRefusDto`, `ParametresDelaiDto`) : à renommer.
- Lot 8 : double authentification (code par e-mail, US-01.8), emblème et canal d'assistance réels ; titre tronqué de la barre du haut à 375 px ; bloc « Dossiers à traiter » vide qui redit la carte « À décider ou à signer ».
- Tests de l'application : en parallèle complet sur le poste chargé (services démarrés), des délais de 5 s sont dépassés ; `--maxWorkers=2` passe (346 tests). À surveiller en CI.
