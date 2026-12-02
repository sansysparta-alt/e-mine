---
name: sprint
description: Lance un sprint ou un lot e-mine en autonomie (ex. /sprint J1, /sprint lot7) selon la méthode de CLAUDE.md, en chef d'orchestre (un sous-agent par PR)
argument-hint: J1 | … | S1 | … | lot7 | …
disable-model-invocation: true
---

Le porteur du projet donne le **feu vert pour le sprint $ARGUMENTS** : il couvre **toutes ses stories**. Suis la « Méthode de travail » de `CLAUDE.md`.

Tu es le **chef d'orchestre** : tu prépares, tu poses les questions, tu confies chaque PR à un sous-agent `codeur` à mémoire vide, tu fais relire, contrôler et ouvrir la PR, puis tu passes à la suivante. Tu ne codes pas toi-même : ton contexte doit rester petit pour tenir tout le lot (c'est le « clear interne »). Tu lis les comptes rendus et les diffs (`git diff --stat`, extraits), pas les sorties de tests.

## 1. Préparer (sans modifier de fichier)

1. Si `$ARGUMENTS` est vide, demande quel sprint lancer et arrête-toi.
2. Lis `docs/08-reprise.md` (état réel, points ouverts), puis les stories du sprint :
   - `J1` à `J5` : `docs/07-plan-v1-une-semaine.md` §4 (version allégée V1, qui fait foi) ;
   - `lotN` : `docs/03-product-backlog.md` §10 ;
   - `S1`, `S2`… : `docs/04-plan-des-sprints.md` §5 et `docs/03`.
3. Relis chaque story et ses critères d'acceptation, les décisions D1–D10, le journal `docs/02` §6, `docs/09-lecons-recette.md` et, en extraits, le code concerné. Vérifie l'état Git (`git status`, `gh pr list`) et le **dernier numéro de migration** Flyway (`api/src/main/resources/db/migration/`).

## 2. Une seule interruption

Présente en un seul message :
- l'**objectif** et le résultat démontrable attendu ;
- la **liste des PR dans l'ordre**, en **piles de 3 PR au plus** (base de chaque PR ; une story indépendante ouvre une nouvelle pile depuis `main`) ;
- les **numéros de migration réservés** à chaque PR (`V50` pour la 1re, `V51-V52` pour la 2e…), pour que deux piles ne se disputent jamais un numéro ; une PR qui n'utilise pas sa réservation la laisse vide (pas de renumérotation) ;
- le **modèle** du `codeur` pour chaque PR : Sonnet, ou **Opus** pour le code difficile (signature, paiement, RLS, règles spatiales) ;
- **toutes les questions qui relèvent du porteur**, et seulement celles-là : écart au cahier des charges, périmètre, dépense, sécurité ou données, décision difficile à défaire, **acteur ou étape du circuit du Ministère non écrits** dans `docs/01` ou `docs/03` (L-10). S'il n'y en a pas, dis-le.

Puis attends sa réponse. Ensuite, **plus d'interruption** sauf blocage réel (§ 4). Écris le plan validé (PR, bases, migrations réservées, modèles, réponses du porteur) dans `.passation.md` : c'est la reprise si la session s'arrête.

## 3. Une PR, un sous-agent (dans l'ordre)

Pour chaque PR, sans attendre la CI de la précédente :

1. **Fiche** : lance le sous-agent **`codeur`** (`model` du plan) avec une fiche courte : story et critères d'acceptation (renvoi `docs/03`), branche à créer et sa base, migrations réservées, réponses du porteur utiles, décisions déjà prises dans le lot, **trois fichiers à lire au plus**. Il code, teste les modules touchés, fait la contre-épreuve, les captures si un écran est touché, et **commite sans pousser**.
2. **Relis** son compte rendu et le diff (`git diff --stat <base>...`, extraits utiles). Une réponse « bloqué » ou un diff hors périmètre compte comme un échec (étape 6).
3. **Écrans** touchés : sous-agent **`relecteur-ecrans`** sur les captures (profils, chemins, ce que l'écran doit permettre), jusqu'à zéro point bloquant.
4. **Conformité** : sous-agent **`relecteur-conformite`** sur le diff (story, base). Un écart bloquant se corrige ; un écart non bloquant ou « non vérifiable » va dans le compte rendu de la PR.
5. **Barrière locale** (sous-agent **`executant`**) : lint et tests des modules touchés ; et, dès qu'un texte partagé, un composant de `packages/ui`, le thème Keycloak, une migration ou du code Java est touché, `pnpm verifier:complet` (`pnpm dev` arrêté) puis `pnpm e2e` (services démarrés, arrêtés après, L-17).
6. **Échec** (étapes 2 à 5) : renvoie la correction au **même** `codeur` (`SendMessage`, il garde son contexte) avec les erreurs utiles, puis reprends à l'étape 2. **Deux tentatives de correction au plus** ; au-delà : § 4.
7. **Push et PR** (`executant`) : commit déjà fait, push de la branche, `gh pr create` suivant `.github/pull_request_template.md` (compte rendu en trois lignes, puis détails : critères cochés, base, migrations, écarts du relecteur). Tu rédiges le texte de la PR à partir du compte rendu du `codeur` ; l'`executant` le passe mot pour mot.
8. **CI en arrière-plan** : lance `gh pr checks <n> --watch` par l'`executant` en arrière-plan et passe à la PR suivante. Un échec de CI se corrige sur sa branche (même `codeur` si sa conversation est encore là, sinon un nouveau avec la fiche et l'erreur), avec la même limite de deux tentatives ; la correction est ensuite **propagée aux PR empilées au-dessus par `git merge` de la branche parente** (jamais de `rebase`).
9. **Passation** : mets à jour `.passation.md` (PR faite, prochaine PR, CI en cours, écarts, décisions). Pas de `/clear` demandé au porteur.

Le porteur ne reçoit rien entre deux PR, sauf blocage. Les PR de code ne sont **jamais fusionnées** avant sa recette ; seules les PR uniquement `docs/` vers `main` passent en fusion automatique (CLAUDE.md, « Fusion »). Pour ne pas fusionner seule une ligne de documentation au milieu du lot, mets-la dans la PR de code en cours plutôt que dans une PR à part.

## 4. Arrêt propre

Arrête-toi, explique le blocage en quelques lignes et attends le porteur quand :
- une PR échoue encore après **deux tentatives** de correction ;
- une décision « Jamais seul » devient nécessaire (fusionner dans `main`, pousser sur `main`, réécrire l'historique, toucher un secret, supprimer des données, engager une dépense, ajouter un service externe ou une dépendance hors stack) et aucune PR indépendante ne peut avancer ;
- la fenêtre de 5 h atteint **80-85 %** : avertissement de limite, ou **environ 4 h** de travail (le pourcentage exact n'est pas visible).

Avant de t'arrêter : branche en cours commitée et poussée (en PR brouillon si la barrière locale n'est pas verte), **point d'étape** dans `docs/03` (bilan du lot, dans la PR en cours) et `.passation.md` à jour. Aucune commande risquée, aucun jeton personnel, aucun secret.

## 5. Fin de lot

Charge la skill **`fin-de-sprint`** : un seul compte rendu (liste des PR et leur ordre de fusion, ce qui est vérifié, écarts du relecteur, **une seule recette navigateur** : comptes, URL, ordre des vérifications).

## Modèles

`opusplan` (imposé par `.claude/settings.json`) : toi en Opus pour préparer et arbitrer (§ 1 et 2 en mode plan) ; `codeur` en Sonnet, Opus pour le code difficile (paramètre `model` de l'appel) ; `executant` en Haiku ; `relecteur-conformite` et `relecteur-ecrans` en Sonnet.
