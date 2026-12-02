---
name: fin-de-sprint
description: Clôture d'un sprint ou d'un lot e-mine (contrôles finaux, docs/08 et CLAUDE.md à jour, copie de travail sur main, étapes de reprise du poste, compte rendu avec parcours de recette court). À charger à la fin de chaque sprint, ou quand le porteur demande un compte rendu ou un point de reprise.
---

# Fin de sprint e-mine

## 1. Contrôles finaux

1. CI de chaque PR du sprint : `gh pr checks <n>` (par le sous-agent `executant`) ; corriger tout échec sur sa branche.
2. Dernière branche de la pile : `pnpm e2e:fumee` si les services tournent (sinon l'E2E de la CI fait foi).
3. Contrôler qu'aucune PR n'a d'ordre de fusion ambigu (base de chaque PR empilée).

## 2. État du projet à jour (une PR `docs/…` ou dans la dernière PR)

1. **`docs/08-reprise.md`** : réécrit entièrement (jamais complété à la suite), une page au plus :
   - PR à fusionner, **dans l'ordre**, avec leur base ;
   - **après la fusion, sur le poste** : seulement les étapes nécessaires, déduites du diff du sprint :

     | Le sprint a modifié | Étape |
     |---|---|
     | `pnpm-lock.yaml` | `pnpm install` |
     | `packages/api-client/openapi.json` | `pnpm api:client` |
     | une migration `V<n>__` | redémarrer `pnpm dev` (migrations appliquées par l'API) |
     | `infra/keycloak/realm-emine.json` | `pnpm infra:keycloak:reset` |
     | `db/seed/` | `pnpm db:seed` |
     | `.env.example` | reporter les nouvelles variables dans `.env` |
     | code Java | redémarrer `pnpm dev` (l'API ne se recharge pas seule) |

   - non fait et pourquoi ; points ouverts (questions au porteur, décisions en attente).
2. **`CLAUDE.md`**, section « État du projet » : une ligne « Dernier sprint » (nom, PR, renvoi au bilan de `docs/03`).
3. **`docs/03`** : bilan du lot (stories, PR, migrations, état des PR).
4. **`docs/09-lecons-recette.md`** : chaque remarque de la recette précédente est classée ; une famille nouvelle a sa ligne et sa protection.

## 3. Compte rendu (un seul message, court)

Chaque PR a déjà son compte rendu en trois lignes (modèle `.github/pull_request_template.md`) ; celui du sprint les rassemble, sans détail technique (renvoi au corps des PR et à `docs/03`).

- **Fait et prouvé** : critère d'acceptation ↔ test qui le prouve ↔ PR.
- **Non fait** ou partiel, et pourquoi.
- **Décisions prises seul** (renvoi au journal `docs/02` §6).
- **Écarts signalés par `relecteur-conformite`** (non bloquants, « non vérifiable », valeurs « provisoire »).
- **Questions en attente** du porteur.
- **Parcours de recette** : **un seul parcours enchaîné d'une dizaine d'étapes au plus**, chaque étape = compte · action · ce qu'on doit voir. Pas de tableau par story ni de cas limites (les tests automatiques les prouvent).
- **Ordre de fusion** des PR, puis les étapes « après la fusion » de `docs/08`.

## 4. Rendre la main

1. Dernière commande : `git switch main && git pull --ff-only` : la copie de travail est sur `main` à jour (le porteur lance `pnpm dev` depuis ce dossier). Si une branche avec migration a été sortie, vérifier `flyway_schema_history`.
2. Réécrire `.passation.md` : « Aucun sprint en cours » + PR à fusionner dans l'ordre + renvoi à `docs/08`.
3. Terminer par : « Fusionne les PR dans cet ordre, fais les étapes de `docs/08`, puis tape `/clear` avant le sprint suivant. »
