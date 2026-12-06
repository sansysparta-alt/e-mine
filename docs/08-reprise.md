# Reprise — 06/12/2026

## État

- **Lot 7 (catalogue réel du Ministère) codé**, recette du porteur en cours (A2 #154, A3 #155). Sprint suivant (A à E, 05-06/12/2026) : double authentification, finitions, charte du catalogue.
- **Fusionnées** : #167, #168 (sur `main`), #170, #171. `main` : migrations V1 à V64, aucune nouvelle migration dans ce sprint.
- **À fusionner, dans cet ordre** :
  1. **#169** `us-01.8-double-authentification` → `main` (double authentification par code e-mail, US-01.8) ;
  2. **#172** `tech/charte-catalogue` → base `us-01.8-double-authentification` (charte du catalogue : export CSV/PDF, date d'effet JJ/MM/AAAA, textes saisis marqués (FR), pagination mobile). Après la fusion de #169, GitHub reciblera #172 sur `main` ; sinon, la reciblage se fait dans la PR.

## Après la fusion, sur le poste

1. `git switch main && git pull --ff-only`.
2. `pnpm infra:keycloak:reset` : `realm-emine.json` modifié (Guichet, Directeur national, Ministre et Secrétaire général saisissent un code lu dans Mailpit, http://localhost:8025).
3. Reporter dans `.env` la variable `DOUBLE_AUTH_ACTIVE` (facultative : `false` + reset Keycloak désactive la double authentification).
4. Redémarrer `pnpm dev` (code Java modifié).

Ni `pnpm install`, ni `pnpm api:client`, ni `pnpm db:seed`, ni migration.

## Non fait, et pourquoi

- **Lot 2** (socle dupliqué) : après la recette.
- **Écarts 38 et 39** : demandent une évolution de l'API, hors périmètre.
- **Tentatives et plafond** de paiement : à exposer par l'API.
- **Constats hors lot** : motifs de démonstration, phrase du Directeur, codes seuls CAR/PEX.
- **Finitions mineures** : motifs et pièces saisis sans champ anglais, marqués (FR) en anglais ; libellé long du filtre « Retirés du catalogue ».
- Propositions hors V1 de `docs/03` §10 ; L7-Q13 (documents des personnes morales) en attente du responsable du cahier des charges.

## Points ouverts

- **Recette A2 et A3**, puis recette du sprint (parcours ci-dessous).
- **Référence du texte** d'un délai légal : obligatoire, non contrôlée.
- **Durées de validité** du PR, du CM et de l'AR à confirmer ; délai interne de la CPDM provisoire.
- **Format réel du relevé** et **convention TrésorPay** à obtenir ; `RELEVE_EXEMPLE_ACTIF=false` par défaut.
- **Textes juridiques provisoires** à valider ; durée de conservation à fixer.
- Poste chargé : `--maxWorkers=2` pour les tests de l'application ; `pnpm e2e:fumee` se lance à part (L-39).
