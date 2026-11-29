# Leçons de recette

Chaque remarque de recette du porteur du projet qui révèle une **famille d'erreurs** (et non un cas isolé) reçoit ici une ligne et une **protection**, choisie au niveau le plus haut possible :

1. **Impossible** : un composant ou une fonction du socle, une règle de l'API ou de la base.
2. **Détectée** : un test ou une règle de lint qui échoue (Vitest, ESLint, ArchUnit, Playwright).
3. **Relue** : un point de la liste du sous-agent `relecteur-ecrans` (`.claude/agents/relecteur-ecrans.md`), vérifié sur les captures avant d'ouvrir la PR.
4. **Écrite** : une règle en prose dans `CLAUDE.md`, en dernier recours.

Une protection de niveau 3 ou 4 est une dette : on cherche à la faire monter.

## Registre

| ID | Famille (exemples de recette) | Protection | Niveau | Preuve |
|---|---|---|---|---|
| L-01 | **Écran rendu sans avoir été regardé** : corrections d'ergonomie J2, J4, J5, 1 à 8, lot 4, lot 6 | Captures ordinateur (1280 px) et mobile (375 px) de chaque écran touché, relues avant la PR (skill `ecran`, § 5) ; règles d'écran dans une skill dont les noms cités sont vérifiés ; captures relues par le sous-agent `relecteur-ecrans` (Sonnet, lecture seule) jusqu'à zéro point bloquant | 3 | `pnpm recette:captures`, `.claude/skills/ecran/SKILL.md`, `.claude/agents/relecteur-ecrans.md`, `packages/ui/src/skill-ecran.test.ts` |
| L-02 | **Un terme métier, plusieurs traductions** : « Application » et « Request », « Application fee » et « Filing fees », « fees » pour les droits, « front desk » et « one-stop shop » | Lexique anglais commun aux deux applications et aux textes de l'API | 2 | `packages/ui/src/lexique.ts`, `lexique.test.ts`, `lexique-api.test.ts`, `messages.test.ts` (app, web) |
| L-03 | **L'écran et l'API en désaccord**, vu seulement à l'exécution : tailles de page refusées, recherche globale refusée, page « Paiements & reçus » cassée | Tailles de page communes (`taille-page.ts`) ; test de fumée : chaque écran de chaque profil, aucune requête en erreur | 1 et 2 | `taille-page.test.ts`, `tests/e2e/specs/fumee-profils.spec.ts` |
| L-04 | **Formats écrits à la main** : « Débit », dates et montants hors `format.ts` | `formaterGnfSigne`, `formaterDate`… ; lint : `Intl` et `toLocale…` interdits hors de `format.ts` | 1 et 2 | `eslint.config.mjs` (`no-restricted-syntax`) |
| L-05 | **Mobile** : tableau qui déborde (US-11.8), exemple de recherche coupé | Tableaux qui défilent dans leur carte ; fumée à 375 px sans défilement horizontal ; exemples de 30 caractères au plus | 1 et 2 | `fumee-profils.spec.ts`, `messages.test.ts` |
| L-06 | **Page ou service qui casse** : exception à l'affichage, API indisponible sans serveur d'e-mails, tâche planifiée au démarrage | Fumée : aucune exception ni erreur de console, aucun `EtatErreur` à l'ouverture. Démarrage de l'API sans serveur d'e-mails : réglage seul (`application.yaml`, santé du courrier non vitale), **sans test** | 2 (écrans), 1 sans preuve (démarrage) | `fumee-profils.spec.ts` |
| L-07 | **Poste dans un état faux après fusion** : migration V35 appliquée avant V33 et V34 (27/11) ; client d'API généré périmé, tableau de bord en erreur de build ; API et Keycloak pas redémarrés après la fusion du lot 6 bis : la Brigade perd son menu, le Secrétaire général ne peut pas se connecter (29/11, trouvé par le test de fumée) | Fin de sprint : copie sur `main` à jour, `pnpm install`, `pnpm api:client`, ordre des migrations vérifié ; état du dépôt affiché au début de chaque session | 3 → 2 | Skill `fin-de-sprint` : étapes déduites du diff (tableau « le sprint a modifié → étape ») écrites dans `docs/08` ; hook de début de session à venir (étape 4) |
| L-08 | **Un même fait dit différemment selon l'écran** : R1 (frise et statut), R2 (temps d'attente), statuts | Une source par fait : `presentationStatut`, `DateAttente` et `etapeDepuis`, règle « À traiter » côté API | 1 | `statut.test.ts`, `ATraiterTest` |
| L-09 | **Texte qui ne concerne pas le profil connecté**, clic inutile : J2, J4, R3 | Libellés par profil (`presentationStatut`), prochaine étape selon le profil ; relecteur | 1 et 3 | `statut.test.ts` ; `relecteur-ecrans`, « Le profil connecté » |
| L-10 | **Détail du circuit réel du Ministère** : R7 (qui propose un remboursement), séparation des tâches | Question posée au porteur en début de sprint dès qu'un acteur ou une étape n'est pas écrit dans `docs/01` ou `docs/03` | 4 | `CLAUDE.md`, « Quand demander » |
| L-11 | **Nombres non accordés** : « 1 éléments » | `accorder`, messages ICU `plural` | 1 et 2 | `messages.test.ts` |
| L-12 | **Valeur ajoutée en base sans libellé à l'écran** : décisions « rembourse » (lot 5) et « complement » (lot 6) d'une ligne de relevé, affichées comme une clé (29/11, trouvé par le test de fumée) | Les valeurs possibles sont lues dans les migrations (contrainte CHECK, type énuméré) et chacune doit avoir son libellé FR et EN | 2 | `apps/app/src/libelles-base.test.ts` |
| L-13 | **Graphiques illisibles à 375 px** : dernier mois coupé (« nov. 2€ »), graduations collées, texte d'axe trop petit, barres absentes à la capture (animation) (29/11, relecteur, tableau du Ministre) | Réglages communs `apps/app/src/composants/tableau-de-bord/graphique.tsx` (couleurs vérifiées, axes 13 px, légende à la couleur du texte) ; marge droite, graduations à pas fixe, animation coupée, valeurs en bout de barre ; capture mobile relue par `relecteur-ecrans` | 3 | Skill `ecran` § 5, `graphiques.test.tsx` |
| L-14 | **Mêmes corrections d'ergonomie qui reviennent** : astérisque seul sur sa ligne, guillemets autour d'un lien, accueil qui suppose un historique, en-tête et pied différents d'une page à l'autre (recette du lot 6-bis) | **Charte unique** dans `CLAUDE.md` (codes I, N, F, B, T, D, S, L, Q), tableau de relecture règle par règle livré avant chaque recette ; test qui vérifie que la charte reprend R1 à R11 et E1 à E10 et que ses noms de code existent | 3 et 2 | `CLAUDE.md` « Charte des écrans », skill `ecran` § 6, `skill-ecran.test.ts` |
| L-15 | **Accessibilité et performance affirmées sans mesure** (WCAG AA, page ≤ 3 s) | axe-core sur le site, la connexion, l'inscription et les écrans de l'investisseur, à 1280 et 375 px, en CI ; Lighthouse ≥ 90 (performance, accessibilité, bonnes pratiques) sur l'accueil et la connexion, en CI ; tableau de bord mesuré sur le poste | 2 | `tests/e2e/specs/vitrine.spec.ts`, `tests/e2e/lighthouse.mjs`, workflow E2E |

## Comment s'en servir

- **À chaque recette** : classer chaque remarque. Une remarque d'une famille existante dont la protection n'a pas suffi fait monter cette protection ; une famille nouvelle reçoit une ligne `L-nn`.
- **Avant d'ouvrir la PR d'un écran** : `pnpm recette:captures -- --chemins=/<écran> -g <PROFIL>`, puis le sous-agent `relecteur-ecrans` jusqu'à zéro point bloquant ; `pnpm e2e:fumee` si la navigation ou un écran partagé a changé (services démarrés).
- Le test de fumée tourne aussi en CI avec le parcours complet (workflow E2E), sur des listes remplies par ce parcours.
