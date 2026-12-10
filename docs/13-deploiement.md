# Déploiement de test sur un serveur

Objectif : mettre e-mine en ligne pour une **recette à distance**, avec des **données fictives** (règle D7 : aucune vraie donnée). Cible : un VPS Linux (Ubuntu 24.04, 8 Go de RAM, 2 vCPU, 80 Go) avec Docker. Fichier : `compose.prod.yaml`.

Étapes du plan : 1) cible, 2) images, 3) compose, 4) configuration (jour 1, ce document) ; 5) reverse proxy et HTTPS, 6) initialisation, 7) CI, 8) exploitation (suite).

## Ce que contient le déploiement

| Service | Rôle | Port (127.0.0.1) |
|---|---|---|
| `postgres` | base `emine` (migrations Flyway au démarrage de l'API) | — |
| `keycloak-db`, `keycloak` | comptes et connexion (realm `infra/keycloak`) | 8081 |
| `minio` | pièces et documents signés (S3) | 9001 (console) |
| `mailpit` | e-mails et SMS simulés (D5) | 8025 |
| `tresorpay` | simulateur de paiement (D5) | 8090 |
| `api` | API Spring Boot | 8080 |
| `web` | site public | 3000 |
| `app` | application de gestion (BFF) | 3001 |

Tous les ports sont liés à `127.0.0.1` : rien n'est joignable de l'extérieur tant que le reverse proxy (étape 5) n'est pas posé. Mailpit et la console MinIO se consultent par **tunnel SSH**.

## Préparer les images (poste de développement ou CI)

L'API ne se construit pas dans `docker build` : la génération jOOQ utilise Testcontainers. Le JAR est donc produit avant, **avec Docker démarré et `pnpm infra:down`** :

```bash
pnpm api:package                # JAR de l'API et du simulateur TrésorPay
pnpm infra:keycloak:spi         # fournisseur « code par e-mail » de Keycloak
docker compose -f compose.prod.yaml --env-file .env build
```

Les images web et app se construisent entièrement dans Docker (sortie Next.js « standalone », variable `NEXT_STANDALONE=1` posée par leur Dockerfile).

## Sur le serveur

1. Installer Docker et Docker Compose ; créer un utilisateur sans droits root ; accès par **clé SSH** seulement.
2. Cloner le dépôt (public) ou copier les images construites.
3. Créer `.env` à partir de `.env.example` et remplacer **toutes** les valeurs `changeme-…` par des secrets longs et aléatoires. Renseigner aussi les adresses publiques : `APP_URL`, `PUBLIC_WEB_URL`, `OIDC_ISSUER` (`https://<auth>/realms/emine`), `KEYCLOAK_PUBLIC_URL`, `TRESORPAY_PUBLIC_URL`. Ce fichier ne sort jamais du serveur.
4. Générer le certificat de signature de démonstration (auto-signé, sans valeur légale) dans `SIGNATURE_DIR`, avec le `keytool` du JDK (voir `scripts/certificat-signature.mjs` pour les paramètres).
5. Démarrer : `docker compose -f compose.prod.yaml --env-file .env up -d --wait`.

## Reste à faire avant d'ouvrir le test (étapes 5 et 6)

- **Reverse proxy HTTPS** (domaine requis) vers 3000, 3001, 8080 (seulement `/api`), 8081 et 8090.
- **Realm Keycloak** : `infra/keycloak/realm-emine.json` contient encore les adresses `http://localhost:3001` (redirections, origines web). Elles doivent prendre l'adresse publique de l'application avant le premier import.
- **Comptes** : `pnpm db:seed` crée les personas de démonstration ; à lancer sur le serveur seulement pour un test à données fictives, et à retirer ensuite.
- Sauvegardes (`postgres-data`, `minio-data`, `keycloak-db-data`) et supervision : étape 8.
- Images épinglées par empreinte pour les services tiers ; les bases `node:26-slim` et `eclipse-temurin:25-jre` le sont par étiquette (à épingler en CI).

## Règles

- Dépôt public : aucun secret, certificat ni mot de passe réel dans Git ; `.env` et `*.p12` restent exclus.
- Données fictives uniquement ; IBAN `GN00 0000 …`, e-mails en `.test`.
- Le serveur n'est modifié qu'avec l'accord du porteur ; les identifiants du serveur ne passent pas par une conversation.
