---
name: sprint
description: Lance un sprint ou un lot e-mine en autonomie (ex. /sprint J1, /sprint lot7) selon la méthode de CLAUDE.md
argument-hint: J1 | … | S1 | … | lot7 | …
disable-model-invocation: true
---

Le porteur du projet donne le **feu vert pour le sprint $ARGUMENTS** : il couvre **toutes ses stories**. Suis la « Méthode de travail » de `CLAUDE.md`.

## 1. Préparer (sans modifier de fichier)

1. Si `$ARGUMENTS` est vide, demande quel sprint lancer et arrête-toi.
2. Lis `docs/08-reprise.md` (état réel, points ouverts), puis les stories du sprint :
   - `J1` à `J5` : `docs/07-plan-v1-une-semaine.md` §4 (version allégée V1, qui fait foi) ;
   - `lotN` : `docs/03-product-backlog.md` §10 ;
   - `S1`, `S2`… : `docs/04-plan-des-sprints.md` §5 et `docs/03`.
3. Relis chaque story et ses critères d'acceptation, les décisions D1–D10, le journal `docs/02` §6, `docs/09-lecons-recette.md` et le code existant. Vérifie l'état Git (`git status`, `gh pr list`).

## 2. Une seule interruption

Présente en un seul message :
- l'**objectif** et le résultat démontrable attendu ;
- l'**ordre des stories**, en **piles de 3 PR au plus** (au-delà, une nouvelle pile part de `main` une fois la précédente fusionnée) et le **point de recette intermédiaire** proposé au porteur (après la première pile) ;
- **toutes les questions qui relèvent du porteur**, et seulement celles-là : écart au cahier des charges, périmètre, dépense, sécurité ou données, décision difficile à défaire, **acteur ou étape du circuit du Ministère non écrits** dans `docs/01` ou `docs/03` (L-10). S'il n'y en a pas, dis-le.

Puis attends sa réponse. Ensuite, **n'attends plus de validation story par story**.

## 3. Boucle par story

1. Branche `us-xx.y-<sujet>` depuis `main` (ou depuis la story dont elle dépend, dans la même pile).
2. Écran, composant ou texte affiché : **charge la skill `ecran`** avant d'écrire.
3. Code selon `CLAUDE.md` ; tranche seul les questions techniques courantes ; décisions structurantes dans `docs/02` §6.
4. Tests et lint **des modules touchés**, corrigés jusqu'au vert. Builds, tests, lint et commandes `git`/`gh` passent par le sous-agent **`executant`** (Haiku), qui ne rend que le résultat et les erreurs utiles ; ne lance toi-même que les commandes courtes dont tu as besoin pour réfléchir (`git diff`, un test isolé).
5. **Relis ton diff** ; **contre-épreuve** (une erreur volontaire fait échouer un test, puis annule-la).
6. Écran : captures, puis sous-agent `relecteur-ecrans` jusqu'à zéro point bloquant (skill `ecran`, § 5).
7. OpenAPI et client généré, `.env.example`, traductions, documentation touchée.
8. Commit (Conventional Commits en français, ID de story), push, `gh pr create` suivant le modèle `.github/pull_request_template.md` (compte rendu en trois lignes, puis détails : critères cochés, base indiquée si empilée) : rédige toi-même le message et le texte de la PR, l'`executant` les passe mot pour mot.
9. **Passation, puis `/clear`** : réécris entièrement `.passation.md` (local, exclu de Git, une demi-page au plus) :
   - sprint, date, pile en cours et PR ouvertes avec leur base ;
   - story faite (PR) et **prochaine étape** précise (story, branche à créer et sa base) ;
   - commit non poussé : contrôles d'avant push faits ou non (`pnpm verifier:complet`, `pnpm e2e`) ; la session qui pousse les lance s'ils manquent (L-17) ;
   - décisions prises seul (renvoi `docs/02` §6), questions gardées pour le compte rendu, points de vigilance (CI en échec, service à relancer) ;
   - fichiers à relire pour reprendre (trois au plus).

   Puis réponds au porteur avec **les trois lignes du compte rendu de la PR** (ce qui change ; déjà vérifié ; à contrôler dans le navigateur avec compte et URL, ou « rien à contrôler »), sans autre détail technique, et termine par une seule ligne : « PR #n ouverte. Tape `/clear`, puis « continue ». » La session suivante reçoit la passation automatiquement (hook `SessionStart`) et reprend sans nouvelle interruption.
10. Story suivante **sans attendre la CI** ; un échec de CI se corrige sur sa branche.

**Point de recette intermédiaire** : à la fin de la première pile, donne au porteur un parcours court (skill `fin-de-sprint`, § 3) et continue les stories indépendantes de sa recette.

**Jamais seul** : fusionner dans `main`, pousser sur `main`, réécrire l'historique, toucher un secret, supprimer des données, engager une dépense, ajouter un service externe ou une dépendance hors stack. Si l'un de ces points devient nécessaire, mets la story de côté, continue les autres, garde la question pour le compte rendu (ou interromps si tout le sprint est bloqué).

Modèle : `opusplan` (imposé par `.claude/settings.json`) : Opus en mode plan, Sonnet pour le reste. Prépare le sprint (§ 1 et 2) en mode plan. Code difficile (signature, paiement, RLS, règles spatiales) : planifie-le en mode plan ; si Sonnet bute encore, signale au porteur `/model opus`, puis le retour à `/model opusplan`. Préviens quand la fenêtre de 5 h approche de sa fin, en indiquant où reprendre.

## 4. Fin de sprint

Charge la skill **`fin-de-sprint`** et suis-la.
