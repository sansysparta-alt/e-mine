# Reprise — 09/12/2026

## État

- **Lot N1 (conformité aux documents du 30/11/2026 : délais cibles, pièces, notifications) codé.** Fusionnées : #174 (V65 délais et pièces), #175 (V66 notifications manquantes), #176, #177 (V67 relevé à décider, complément échu), #178 (V68 complément viré avec l'ancienne référence). `main` : migrations **V1 à V68**.
- **À fusionner**, les deux sur `main`, sans dépendance entre elles, dans cet ordre :
  1. **#180** `tech/deps-securite` : alertes Dependabot cross-spawn et minimatch (CI à lire avant de fusionner).
  2. **#179** `tech/cloche-actions` : la cloche ne compte que les actions à faire (V69, V70). **Brouillon** : la CI a échoué sur le téléchargement de l'image MinIO (registre externe), pas sur le code ; ne la fusionner que CI verte.
- **US-07.9** `us-07.9-alerte-virement-a-rapprocher` (V71) : le Responsable fiscal est prévenu dès qu'un virement est déclaré (notification groupée) et la carte « Virements à rapprocher » est sur son tableau de bord ; fusionnée (#184), recette faite le 10/12/2026. Migrations **V1 à V71**.
- **Priorité des sources** (08/12/2026, provisoire) : décret et Code minier, puis cahier des charges (note du 30/11 et maquettes), puis décisions du projet.

## Sur le poste (après fusion)

1. `git switch main && git pull --ff-only`.
2. `pnpm install` (`pnpm-lock.yaml` modifié par #180).
3. `pnpm api:client` (OpenAPI modifié : route `/demandes/{id}/fiche`, `/notifications/compteurs`).
4. Redémarrer `pnpm dev` (code Java et migrations V65 à V70 appliquées au démarrage ; V69 et V70 déjà sur la base locale).

Ni `pnpm db:seed`, ni reset Keycloak, ni nouvelle variable `.env` dans ce lot.

## Non fait, et pourquoi

- **Alerte Dependabot glob 7.2.3** : outil de développement seul (`@lhci/cli` → `chrome-launcher` → `rimraf 3`) ; aucune montée de version ne la règle sans casser l'outil. À écarter ou attendre `@lhci/cli`.
- **Lots N1-b, N2 à N7** de `docs/12` (local) : après la recette.
- **Délai légal de 30 jours** après quittance du droit fixe : pas encore affiché à part du délai cible ; l'écran des délais internes appelle encore `delai_jours` « délai légal » (N4).
- **Vérification publique** : lit la fiche courante, pas celle du dépôt (PR de suite proposée).
- **Paiement partiel inférieur au reste**, **notification du demandeur à l'annulation de la référence du reste**, **complément de droits tardif** (décret : 15 jours ouvrables) : règles à trancher.
- **Secrétaire général** : deux lignes « Dossier au parapheur » (renvoi puis re-présentation, légitime) ; titre « Dossier présenté de nouveau » proposé.
- CodeQL non activé.

## Points ouverts

- **Recette** du lot 7 (A2 #154, A3 #155) et du lot N1 (parcours du compte rendu). Le dialogue de rattachement (code de paiement) n'a pas été vu à l'écran ; le Responsable fiscal a besoin d'un second agent ENCAISSER pour voir le récapitulatif.
- Questions Q1 à Q15 et ordre des lots : `docs/12-ecarts-note-30-11.md` (local) ; décisions du porteur : `docs/01` §3 ; L7-Q13 (documents des personnes morales) en attente du responsable.
- Référence du texte d'un délai légal : obligatoire, non contrôlée ; durées de validité PR, CM, AR à confirmer.
- Format réel du relevé et convention TrésorPay à obtenir ; textes juridiques provisoires à valider.
- Poste chargé : `--concurrency=1` et `VITEST_MAX_WORKERS=2` pour les tests ; `pnpm e2e:fumee` se lance à part (L-39).
