# Reprise — 02/12/2026

## État au 02/12/2026 (lot 7 en cours)

- **Depuis** : #152 (`us-07.8-notifications-agents`) est **fusionnée** (`main` à 17fb7d9) ; la liste ci-dessous date d’avant. En cours : `tech/bande-tricolore-application` (marque tricolore dans l’application, charte I1).
- **PR à fusionner** : la PR `us-02.11-numerotation-sigle` (V49, numéro des documents par sigle). Tout est fusionné jusqu’à #145 (point d’étape et réglages de Claude).
- **Point d’étape détaillé** (fait, reste, erreur vue sur #143, décisions, pièges) : `docs/03`, section « Lot 7 — Point d’étape », paragraphe du 02/12/2026.
- **Prochaine PR** : B2 `us-02.12-circuits-decret`.
- **Sur le poste** : relancer Docker Desktop ; `git switch main && git pull` ; redémarrer l’API (migrations V47 à V49 au démarrage). Ni `pnpm api:client` ni réinitialisation de Keycloak.

La suite de ce fichier (29/11, lot 6-ter) est **historique** : ces PR sont fusionnées.

## PR à fusionner, dans cet ordre (29/11, fusionnées depuis)

Pile A (site, connexion, charte) :

1. **#129 `tech/6ter-charte`** (base `main`) : charte des écrans dans `CLAUDE.md`, axe et Lighthouse en CI, page de connexion sans PatternFly.
2. **#130 `fix/6ter-site-public`** (empilée sur #129) : en-tête compact, pied commun, langue, conditions d'utilisation, confidentialité, aide.
3. **#131 `fix/6ter-inscription-connexion`** (empilée sur #130) : inscription par e-mail, conditions, « Choisissez votre mot de passe », e-mail valable 24 h.

Pile B (application, pilotage, mesures) :

4. **#132 `fix/6ter-menu-espace`** (base `main`) : page active commune, info-bulles du menu, premier accueil de l'investisseur, profil « Investisseur » (**V42**).
5. **#133 `fix/6ter-pilotage-ministre`** (empilée sur #132) : rapport PDF officiel avec graphiques, onglets de période, `pnpm db:demo`.
6. **#134 `tech/6ter-mesures`** (empilée sur #133, contient aussi la pile A) : corrections Lighthouse et axe, mesures, bilan du lot.

## Après la fusion, sur le poste

1. `pnpm install` : nouvelles dépendances de test (`@axe-core/playwright`, `@lhci/cli`).
2. `pnpm api:client` : OpenAPI modifiée (graphiques et langue du rapport PDF).
3. `pnpm infra:keycloak:reset` : realm modifié (e-mail identifiant, conditions, lien de 24 h, téléphone avec espaces) et variable `PUBLIC_WEB_URL` passée au conteneur.
4. Redémarrer `pnpm dev` : code Java modifié et migration **V42** (appliquée au démarrage de l'API).
5. Avant une présentation : `pnpm db:demo` (activité fictive sur 12 mois ; déjà chargée dans la base de développement de ce poste).

Aucune variable nouvelle dans `.env`.

## État

- **Lot 6-ter** : terminé, en attente de la recette du porteur. Bilan : `docs/03` §10.
- **Lot 7** : sur accord du porteur, après la recette du lot 6-ter ; consignes du décret D/2014/012 à recevoir. Notes déjà inscrites dans `docs/03` (catalogue public en liste et fiches, « Directeur national des Mines » pour AEX et ARF).
- **Outillage** : étape 4 (hook de début de session affichant l'état du dépôt) faite le 02/12 (`scripts/hooks/passation.mjs`, PR `tech/reglages-claude`).

## Non fait, et pourquoi

- **Lighthouse ≥ 90 sur le tableau de bord en mobile** : médiane 80 à 86 selon les mesures (ordinateur 96 à 97). Cause mesurée : l'application envoie au navigateur toutes ses traductions (142 Ko) à chaque page. La correction (traductions par composant client) touche toute l'application : proposée « plus tard ».
- **Mot de passe dans le formulaire d'inscription** : Keycloak 26 le fait choisir après la vérification de l'e-mail (recommandation de sécurité ; l'option contraire est dépréciée). Repli prévu par le porteur appliqué (`docs/02` §6).
- **Apostrophes droites et sigles seuls (EIES, RCCM)** dans les libellés du catalogue : données de l'API, reprises avec le catalogue réel (lot 7).

## Points ouverts

- **Date d’effet propre des fiches du catalogue** : fait (US-02.15, V64, C3a).
- **Séparation des tâches** sur les remboursements (le Responsable fiscal propose, le Directeur valide) : à confirmer en recette.
- **Format réel du relevé** et **convention TrésorPay** à obtenir de la banque et du Trésor ; `RELEVE_EXEMPLE_ACTIF=false` en recette et production.
- **Textes juridiques provisoires** (conditions d'utilisation, confidentialité, mentions légales) : à valider par le Service juridique du Ministère ; durée de conservation des données à fixer.
- Noms de DTO en double antérieurs au lot 5 (`ApprobationDto`, `MotifRefusDto`, `ParametresDelaiDto`) : à renommer.
- Lot 8 : double authentification (code par e-mail, US-01.8), emblème et canal d'assistance réels ; bloc « Dossiers à traiter » vide qui redit la carte « À décider ou à signer ».
- Tests de l'application : `--maxWorkers=2` sur le poste chargé (346 tests).
