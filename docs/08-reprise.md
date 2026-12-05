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

Ni `pnpm install`, ni réinitialisation de Keycloak, ni variable nouvelle dans `.env`.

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
- **Lot 8** : double authentification (US-01.8), emblème et canal d'assistance réels.
- Sur le poste chargé : `--maxWorkers=2` pour les tests de l'application ; les E2E y sont instables faute de mémoire, la CI fait foi.
