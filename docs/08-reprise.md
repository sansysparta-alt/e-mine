# Reprise — 05/12/2026

## État

- **Lot 7 (catalogue réel du Ministère, décret D/2014/012) : codé de bout en bout.** Reste la **recette du porteur**, dont A2 (#154, circuits du décret) et A3 (#155, délais internes, registres, récépissé). Bilan : `docs/03` §10, « Lot 7 — Bilan de clôture » ; règles du décret ↔ écran ↔ test : `docs/10-regles-du-decret.md`.
- **Fusionnées** : tout jusqu'à #164 (dernières : #162 actes publiés V63, #163 date d'effet des fiches V64, #164 libellé des fiches retirées). `main` : migrations **V1 à V64**, continues.
- **Dernière PR** : **#165** (`docs/c3c-bilan-decret`, base `main`, documentation seule) : fusion automatique par GitHub quand la CI est verte. La PR de clôture (`docs/fin-sprint-lot7`, ce fichier) suit la même règle.

## Après la fusion, sur le poste

1. `git switch main && git pull --ff-only`.
2. `pnpm api:client` : `openapi.json` modifié (fiches programmées, libellé du document des demandes).
3. Redémarrer `pnpm dev` : code Java modifié et migrations **V55 à V64** (appliquées au démarrage de l'API).
4. `pnpm db:seed` : `db/seed/02-organisations.sql` modifié depuis le 02/12.
5. Après la fusion d'US-01.8 : `pnpm infra:keycloak:reset` (construit l'authentificateur, recrée Keycloak et réimporte le realm : comptes inscrits sur le poste, mots de passe changés et sessions effacés ; personas de démo inchangés). Les agents Guichet, Directeur national, Ministre et Secrétaire général saisissent ensuite un code lu dans Mailpit (http://localhost:8025) ; `DOUBLE_AUTH_ACTIVE=false` dans `.env`, puis une nouvelle réinitialisation, la coupe pour tous.

Pas de `pnpm install` ; Keycloak réinitialisé seulement à l'étape 5 ; variable `DOUBLE_AUTH_ACTIVE` facultative dans `.env` (absente = `true`).

## Non fait, et pourquoi

- Les propositions hors V1 de `docs/03` §10 (notifications au Directeur, au Responsable fiscal et au signataire ; séparation des tâches sur les remboursements ; petites améliorations des notifications d'agents) : sur accord du porteur.
- Annulation d'une version de fiche programmée : on propose une version qui la remplace (`docs/02` §6, 05/12/2026).
- L7-Q13 (documents réservés aux personnes morales) : liste provisoire, en attente de la confirmation du responsable du cahier des charges.

## Points ouverts

- **Recette A2 et A3** par le porteur ; décisions de `docs/03` §10 (hors V1).
- **Dette technique** : `@Validated` sur la classe de sept contrôleurs (administration, registres, instances du circuit, titre présidentiel, écarts, paiement, reçu) : un paramètre invalide y donne 500 au lieu de 400 ; à retirer comme dans `ActesPublicsController`.
- **Référence du texte** d'un délai légal : obligatoire dans la décision L7-Q7, non contrôlée (seule la source des jours fériés l'est).
- **Durées de validité** du PR, du CM et de l'AR « à confirmer » (pages 11 à 56 du décret manquantes) ; délai interne de la CPDM : valeur provisoire.
- **Format réel du relevé** et **convention TrésorPay** à obtenir de la banque et du Trésor ; `RELEVE_EXEMPLE_ACTIF=false` en recette et production.
- **Textes juridiques provisoires** (conditions, confidentialité, mentions légales) à valider par le Service juridique ; durée de conservation des données à fixer.
- Emblème et canal d'assistance réels.
- Sur le poste chargé : `--maxWorkers=2` pour les tests de l'application ; les E2E y sont instables faute de mémoire, la CI fait foi.

## Sprint A à E : arrêt en cours de route (05/12/2026)

Arrêt à la demande du porteur (fenêtre de 5 h). **Rien d'inachevé n'est poussé.**

| Lot | État |
|---|---|
| A | **PR #167** (`fix/validated-controleurs`) ouverte, CI en cours. Terminée. |
| B | **PR #168** (`us-demo-parcours`) ouverte, `verifier:complet` vert, CI en cours. Terminée : parcours `docs/11`, `RELEVE_EXEMPLE_ACTIF=false`, `pnpm db:demo:reset` (base `emine_demo`). |
| C | **Inachevée, locale** : branche `us-01.8-double-authentification`, commit `116498f` (WIP, non poussé). SPI Keycloak `infra/keycloak/spi-code-email`, realm, compose, thème, tests du module et `RealmKeycloakTest` verts. |
| D | Pas commencé (base : C). |
| E | Pas commencé (base : D). |

**Reste du lot C, dans l'ordre** : 1) lint, types et Prettier de `tests/e2e` ; 2) docs : `docs/02` §6 (interrupteur par attribut de rôle réglé dans la console Keycloak, tracé par les événements d'administration ; remplacer la restriction du 24/11 par une note datée), `docs/03`, `docs/08`, `docs/09` ; 3) `docs/11` (étape « saisir le code ») : à ajouter après fusion de #168, ce fichier n'est pas sur `main` ; 4) `executant` : infra, `pnpm e2e`, captures de la page du code (`E2E_CAPTURES=1`), `relecteur-ecrans`, `relecteur-conformite` ; 5) commit final `feat(auth): double authentification par e-mail (US-01.8)` (sans `--amend`), push, PR. **Non testé** : le SPI dans un vrai Keycloak, la page, l'e-mail, les captures, les E2E.

**Périmètre demandé par le porteur** (« agents CPDM et signataires d'abord ») : Guichet (agents CPDM), Directeur national, Ministre et Secrétaire général (signataires) ; les autres profils internes (administrateur technique, Responsable fiscal, DNM…) viendront ensuite **sur son accord**, en passant leur attribut à `true`, sans code à modifier.

**Décisions du codeur à valider** : le Secrétaire général est inclus (visa du parapheur) ; ADMIN_TECH sans double authentification (point ouvert) ; nouvel envoi du code limité à 3 fois, toutes les 30 s (provisoire) ; « mot de passe oublié » connecte sans code (le second facteur est déjà l'e-mail).

**Lot D** : passe de cohérence de toute l'application sauf la connexion ; **liste des écarts soumise au porteur avant toute correction**. **Lot E** : captures et relecture de la charte pour le formulaire et la page de fiche du catalogue.

**Constats** : la ligne 2581 de `apps/app/messages/fr.json` (« Ce texte est provisoire… ») est `mentionsLegales.demonstration.texte`, écran `/mentions-legales` (application et site). La recette de la date d'effet est dans `docs/11` (PR #168).

**Ce qu'efface `pnpm infra:keycloak:reset`** : Keycloak tourne en `start-dev`, base embarquée **sans volume**. Recréer le conteneur réimporte le realm et perd tout ce qui a changé depuis l'import : comptes créés par inscription (investisseurs), mots de passe changés, sessions, événements et réglages faits dans la console. Les personas de démo reviennent avec `DEMO_PASSWORD`. La base e-mine n'est pas touchée (mêmes `keycloak_id`). Le simple `pnpm infra:up` recrée aussi Keycloak quand sa configuration change.

**À la reprise** : relancer `/sprint A, B, C, D, E` (reprendre à « Prochaine étape » de `.passation.md`, lot C), après `pnpm infra:up` si besoin ; ne fusionner #167 et #168 qu'après recette et CI verte.
