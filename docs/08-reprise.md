# Reprise — 29/11/2026

## PR à fusionner

1. **`tech/relecteur-ecrans`** — outillage, étape 3 : sous-agent `relecteur-ecrans` branché sur les captures ; push autorisé sur les branches `tech/*` et `fix/*` (base `main`, indépendante).

## Après la fusion, sur le poste

Redémarrer Claude Code (ou ouvrir `/agents`) pour qu'il charge le nouveau sous-agent et les permissions. Rien d'autre : aucune migration, dépendance, ni variable.

## État

- **Lot 6 bis** : PR #118 à #123 fusionnées (Brigade, notifications, règles R1 à R11, listes et exports, profils V40, paiements). Restent deux PR (`docs/03` §10) :
  - `fix/6bis-site-connexion` : site public (gabarit, 4 étapes, nombre de documents lu dans le catalogue), connexion (« Créer un compte » pour l'investisseur avec vérification de l'e-mail) ;
  - `fix/6bis-tableau-ministre` : évolution mensuelle (Recharts), délai moyen par document, export PDF.
- **Outillage** (plan du 29/11/2026, décidé avec le porteur) :
  1. fait (#124) : registre `docs/09-lecons-recette.md`, lexique anglais, test de fumée par profil, captures, libellés des valeurs de la base ;
  2. fait (#125) : skills et CLAUDE.md allégé ;
  3. en cours (`tech/relecteur-ecrans`) : sous-agent `relecteur-ecrans` (Sonnet, lecture seule), lancé après les captures, jusqu'à zéro point bloquant (skill `ecran`, § 5) ;
  4. à faire : hook de début de session affichant l'état réel du dépôt (branche, PR ouvertes, dernière migration, copie sur `main`) ;
  5. plus tard : worktrees limités aux stories indépendantes ; Claude dans GitHub Actions écarté pour l'instant.
- **Lot 7** (catalogue réel du Ministère) : sur accord du porteur, après la recette du lot 6 bis.

## Points ouverts

- **Date d'effet propre des fiches du catalogue** : US-02.15 du lot 7.
- **Séparation des tâches** sur les remboursements : le Responsable fiscal propose, le Directeur valide (circuit R7) ; à confirmer en recette.
- **Format réel du relevé** et **convention TrésorPay** à obtenir de la banque et du Trésor (questionnaire de mise en service, question 12) ; `RELEVE_EXEMPLE_ACTIF=false` en recette et production.
- Noms de DTO en double antérieurs au lot 5 (`ApprobationDto`, `MotifRefusDto`, `ParametresDelaiDto`) : à renommer.
- Lot 8 : double authentification (code par e-mail, US-01.8), emblème et canal d'assistance réels.
