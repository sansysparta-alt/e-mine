---
name: ecran
description: Règles d'écran e-mine (socle commun, règles générales, règles de recette R1 à R11, exigences d'ergonomie) et revue avant la PR. À charger AVANT de créer ou modifier un écran, un composant, un tableau de bord ou un texte affiché dans apps/app, apps/web ou packages/ui.
---

# Écrans e-mine

Chaque écran est soigné dès la première version : la recette du porteur du projet ne doit trouver que des détails. Un nouvel écran doit avoir l'air d'avoir toujours été là ; un besoin qui ne rentre pas dans le socle **fait évoluer le socle**, jamais un cas à part. Les composants cités ici existent (vérifié par `packages/ui/src/skill-ecran.test.ts`).

## 1. Socle commun (obligatoire)

- **Placement** : sous `apps/app/src/app/(espace)/` (gabarit `GabaritApplication`) ; ajouté à la navigation par **une ligne** dans `apps/app/src/navigation/config.ts` (module, adresse, icône, droit requis). Un écran réservé hors des rubriques (action principale, notifications) est déclaré dans `ECRANS` pour le contrôle d'accès ; compteurs du menu par `compteursNavigation`.
- **Composants** de `packages/ui` : `EnTetePage`, `CarteChiffre`, `GrilleChiffres`, `TableauDonnees`, `FiltresPastilles`, `ChampRecherche`, `RechercheListe`, `BadgeStatut`, `EtatVide`, `EtatChargement`, `EtatErreur`, `Alerte` (jamais de barre colorée épaisse), `CaseACocher`, `BoutonCopier`, `ChampMotif`, `ChampMontant`, `Pagination` ; icônes par `@emine/ui/icones`.
- **Page de détail** : fil d'Ariane (`FilArianeApp`, prop `retour` d'`EnTetePage`).
- **Listes paginées** (`Pagination` à l'écran, `shared.pagination` dans l'API), jamais de limite fixe.
- **Formats** : `packages/ui/src/format.ts` seulement (`Intl` et `toLocale…` refusés par ESLint) ; débits `formaterGnfSigne` (« − 15 000 GNF »), jamais « Débit » ni un signe ajouté à la main.
- **Documents** : visualiseur `useVisualiseurDocument` (pdf.js, pleine largeur, « Page X sur Y ») ; un document révoqué se « Voit » d'abord, sous l'avertissement (date, autorité, motif).
- **Front** : Server Components par défaut, `"use client"` seulement si nécessaire ; aucun jeton dans le navigateur (BFF) ; chaque texte dans `messages/fr.json` et `messages/en.json` ; couleurs et polices via `packages/ui` ; recherche tolérante (`normaliser`, `correspond`, `TexteSurligne`).

## 2. Règles générales

- **Lignes cliquables** : la ligne entière ouvre l'élément (`TableauDonnees` + `lienLigne`, ou `classesLienEtire` + `classesLigneCliquable`), vrai lien (Tab, Entrée, Ctrl+clic, clic du milieu, lecteur d'écran) ; les boutons d'une ligne passent au-dessus (`interactive`, `classesAuDessusDuLien`).
- **Colonne Actions** sur toutes les listes, jamais vide (`voirSiVide` : « Voir le détail ») ; boutons de ligne en `taille="ligne"` ; **export CSV et PDF** sur les listes des agents (`BoutonsExport`).
- **Badges** : toujours `BadgeStatut` et `TONS_STATUT` (gris = rien à faire pour vous, bleu = en cours, orange = action attendue **de vous**, vert = abouti, rouge = rejeté), icône + libellé, **un seul badge par ligne**.
- **Libellés de statut par profil** : `presentationStatut` (`apps/app/src/composants/demande/statut.ts`), `presentationStatutPaiement`, `presentationStatutRemboursement` ; libellés `statutsAffiches.demandeur|agent.*` ; l'orange suit `aTraiterParMoi`, calculé par l'API. Le statut technique ne change pas, le libellé dit à chacun ce qui le concerne.
- **« À traiter »** = ce que le profil connecté doit faire maintenant. Une seule définition, **côté API** (`RegleATraiter`, `GET /demandes/a-traiter`) ; les listes utilisent les **vues exclusives** (`GET /demandes/vues`) : chaque demande dans une seule vue, « Toutes » = la somme ; jamais un brouillon chez un agent.
- **Filtres** : 4 ou 5 filtres métier selon le profil, chacun avec son nombre ; le détail par statut dans « Plus de filtres ».
- **Prochaine étape** selon le profil qui consulte (action pour l'agent, démarche pour l'usager).
- **Dates** : jamais un « aujourd'hui » seul. La date (« Déposée le JJ/MM/AAAA ») et, séparément, le temps d'attente à l'étape actuelle (`DateAttente`, `joursCalendairesDepuis`, `etapeDepuis` de l'API), signalé à partir de 5 jours.
- **Tableaux de bord** : chaque carte a **sa période** (prop `periode`, une fois par groupe dans `GrilleChiffres`) et **ouvre la liste filtrée** qui donne le même nombre (`FiltresActifs`) ; chiffres calculés par l'API (`GET /demandes/indicateurs`), jamais recomptés ; aucune carte ne répète un autre bloc ; grille pleine (3 ou 4 colonnes) ; contenu selon le profil (demandeur : « Ce que je dois faire » en tête ; décideurs : retards visibles). Retard = délai du catalogue dépassé, en jours calendaires depuis le dépôt.
- **Gouvernance** : toute donnée paramétrable réutilise le circuit commun (`CarteProposition`, `HistoriqueVersions`, `BadgeVersion`, `ChampDateEffet`, `DecisionVersion` ; `EtatVersion` côté API ; `fn_proposer_*` / `fn_decider_*`).
- **Textes bilingues** saisis par l'administrateur : champ anglais à côté du français (repli sur le français). Un code n'est jamais affiché seul : toujours avec son nom.
- **Motifs** : `ChampMotif` ; un motif lu par quelqu'un d'autre a son **aperçu** avant confirmation (prop `apercu`).
- **Champs de recherche** : exemple de 30 caractères au plus.
- **Valeurs à recopier** (IBAN, référence de paiement) : `BoutonCopier`.
- **Anglais** : termes du lexique (`packages/ui/src/lexique.ts`) : request, filing fee, duties, one-stop shop.

## 3. Règles de recette R1 à R11 (lot 6 bis)

- **R1 Sans recharger** : après une action, `actualiser(router)` (`composants/actualisation.ts`), jamais `router.refresh()` seul ; `ActualisationPeriodique` relit toutes les 30 s, sauf pendant une saisie.
- **R2 Cloche** pour tous ; une notification ouvre l'écran qui la concerne selon le profil (`cibleNotification`), redirection limitée aux chemins internes ouverts au profil.
- **R3 Références insécables** (DEM-, PAY-, REC-, RMB-, OR-, numéros de documents) : automatiques dans `EnTetePage`, `Carte`, `Dialogue`, `Alerte`, `EtatVide` ; ailleurs `avecReferences` ou `classesReference`.
- **R4 Montants** avec espaces, en saisie aussi (`ChampMontant`, `lireSaisieMontant`).
- **R5 Accords** au singulier partout (ICU `plural` ou `accorder` ; la phrase entière s'accorde).
- **R6 Un seul bouton par action** sur un écran.
- **R7 Aucun doublon d'information** sur un écran.
- **R8 Colonne Actions** et exports (voir § 2).
- **R9 Chaque montant ou statut s'explique lui-même**, sans jargon ni code.
- **R10 Intitulés officiels** : « Directeur national des Mines » ; « Ministre » et « Secrétaire général » distincts.
- **R11 Libellés distincts** pour des étapes distinctes.

## 4. Exigences d'ergonomie (porteur du projet, 24/11/2026)

1. Un seul système de composants ; même élément = même forme, place, libellé ; aucun doublon.
2. « Où suis-je, que dois-je faire, que se passe-t-il ensuite » ; français correct, sans jargon pour l'usager ; aucune phrase qui ne concerne pas le profil connecté, aucun clic inutile.
3. États : squelettes, vide utile avec action, erreur expliquée avec solution, succès confirmé ; jamais d'écran blanc ni de message brut de l'API.
4. Chaque tableau : recherche instantanée, filtres, tri, pagination, compteurs qui suivent les filtres.
5. WCAG 2.2 AA, cibles de 44 px, clavier ; rien seulement au survol.
6. Utilisable à 375 px, sans défilement horizontal ni texte coupé.
7. Page < 2 s, recherche < 300 ms, retour visuel immédiat.
8. Tout en FR et EN (écrans, messages, e-mails).
9. Statuts identiques partout ; actions sensibles confirmées ; modifications tracées et soumises au circuit de validation (Ministre : fiches, workflows, délais).
10. Une exigence du cahier incohérente : proposer mieux, noter dans `docs/02` §6, signaler.

## 5. Avant d'ouvrir la PR d'un écran

1. Tests du composant et `messages.test.ts` verts (accords, lexique, libellés).
2. **Captures** : `pnpm recette:captures -- --chemins=/<écran> -g <PROFIL>` pour chaque profil concerné (services démarrés), puis **lancer le sous-agent `relecteur-ecrans`** (Agent, `subagent_type: "relecteur-ecrans"`) en lui donnant les profils, les chemins et ce que l'écran doit permettre. Corriger chaque point **Bloquant**, refaire les captures et relancer le relecteur jusqu'à ce qu'il n'en reste aucun ; les **Détails** retenus sont corrigés, les autres cités dans la PR. Une famille qu'il signale comme récurrente va dans `docs/09-lecons-recette.md`.
3. `pnpm e2e:fumee -g <PROFIL>` si la navigation, un écran partagé ou un droit a changé.
4. Relire l'écran comme le profil connecté : libellés, un seul badge, chiffres identiques aux autres écrans, états vides et erreurs, prochaine étape claire.
5. Une remarque de recette qui revient : la classer dans `docs/09-lecons-recette.md` et faire monter sa protection (test, lint) plutôt qu'ajouter une ligne ici.
