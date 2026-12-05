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

## 3. Charte des écrans

_Déplacée de `CLAUDE.md` le 02/12/2026 (elle n'est plus chargée à chaque session, seulement avec cette skill)._

Une seule charte pour **tout écran, existant ou nouveau** : site public, pages de connexion (Keycloak), application, e-mails et PDF. Niveau visé : celui des grandes plateformes (GOV.UK, Stripe, GitHub, Linear). Chaque règle a un code, repris dans le **tableau de relecture** livré avant chaque recette (§ 6). Les règles de recette R1 à R11 et les exigences d'ergonomie E1 à E10 du porteur y sont reprises (entre parenthèses). Composants et noms de code : § 1 et 2 ci-dessus.

**Identité (I)**
- **I1 En-tête** : couleurs nationales (rouge, jaune, vert) sous deux formes. **Site public et connexion** : « République de Guinée · Travail – Justice – Solidarité · Ministère des Mines et de la Géologie » sur une ligne (repli propre à 375 px), puis la **bande aux couleurs nationales** (`BandeNationale`, filet fin sous le bandeau officiel), identique sur les deux. **Application de gestion** : **jamais de bande** ; un **petit drapeau de la Guinée** décoratif (`DrapeauGuinee`) à droite du sous-titre « Mines et géologie » du menu latéral et du menu mobile, posé par `GabaritApplication` (décision du porteur du 02/12/2026, forme du drapeau retenue le 05/12/2026 à la place de la marque tricolore). Tout est décoratif (`aria-hidden`). **E-mails et PDF** : inchangés (le rapport PDF garde sa bande, `api/src/main/resources/gabarits/rapport.html`). Aucun logo officiel (règle 3).
- **I2 Pied de page** commun au site : liens utiles (Catalogue, Vérifier un document, Aide), contact de l'assistance, choix de langue, mentions légales, conditions d'utilisation, confidentialité, mention « démonstration », bande aux couleurs nationales.
- **I3 Langue** : choix toujours à la même place (site : à côté de « Accéder à mon espace » et au pied ; connexion : en haut ; application : menu de l'utilisateur) ; nom de chaque langue dans sa langue (E8).
- **I4 Titre d'onglet** propre à chaque page : « <Page> · e-mine ».

**Navigation (N)**
- **N1 Page active** : un seul style sur le site et l’application (`classesLienNavigation`) : fond légèrement plus clair aux coins arrondis sur toute la ligne, texte en gras, icône dans la couleur d'accent, `aria-current="page"` ; jamais de barre latérale colorée.
- **N2 Menu replié** : chaque icône affiche le nom de sa page en info-bulle, au survol **et** au focus clavier (rien seulement au survol, E5).
- **N3 Repères** : lien d'évitement « Aller au contenu » en premier ; fil d'Ariane sur chaque page de détail ; focus toujours visible ; « Où suis-je, que dois-je faire, que se passe-t-il ensuite » (E2).
- **N4 Barre du haut** : à 375 px, aucun texte coupé ; un titre qui ne tient pas est retiré (le titre de la page suffit).
- **N5 Cloche** pour tous ; une notification ouvre l'écran qui la concerne selon le profil (R2).

**Formulaires (F)**
- **F1 Libellé** au-dessus du champ ; **astérisque collé au libellé** (« Prénom * »), jamais seul sur sa ligne ; « * champ obligatoire » une fois, en haut.
- **F2 Aide** courte sous le libellé, avec un exemple concret (« Exemple : +224 620 00 00 00 ») ; exemples de recherche de 30 caractères au plus. **Une aide seulement si le format n'est pas évident ou si une règle métier surprend** (L-29) : jamais sous chaque champ, jamais un texte qui répète le libellé, le titre ou le bouton.
- **F3 Erreur** sous le champ concerné, liée au champ (`aria-describedby`, `aria-invalid`), qui dit comment corriger ; jamais un message brut (E3).
- **F4 Ordre et groupement** : ordre naturel de saisie ; champs liés sur une ligne à l'ordinateur (Prénom et Nom), un par ligne à 375 px.
- **F5 Saisie assistée** : `type` et `autocomplete` justes (email, tel, given-name, new-password…) ; mot de passe : règles affichées avant la saisie, bouton « Afficher ».
- **F6 Montants** saisis avec espaces (`ChampMontant`, R4) ; motifs avec aperçu avant confirmation (`ChampMotif`).

**Boutons et actions (B)**
- **B1 Un bouton principal** par écran ou par bloc, verbe précis (« Créer mon compte », « Déposer ma demande », jamais « Valider » seul) ; **un seul bouton par action** (R6).
- **B2 Lien secondaire** (retour, annuler) sous le bouton principal, sans guillemets ni chevrons : « Retour à la connexion ».
- **B3 Actions sensibles** confirmées, avec aperçu de ce qui sera envoyé ; cibles de 44 px (E5, E9).
- **B4 Retour immédiat** : état de chargement sur le bouton, succès confirmé, écran à jour sans recharger (R1, E7).

**Textes (T)**
- **T1 Pour le profil connecté** : français correct, vouvoiement, phrases courtes, sans jargon ni code ; aucune phrase qui ne le concerne pas ; aucun clic inutile (E2, R9).
- **T2 Accords** au singulier comme au pluriel, phrase entière (R5).
- **T3 Typographie** : majuscule au premier mot seulement, guillemets « » pour citer un libellé, apostrophe ’, espaces insécables avant « : ; ? ! ».
- **T4 Intitulés** officiels (« Directeur national des Mines », « Ministre », « Secrétaire général » : R10) ; libellés distincts pour des étapes distinctes (R11) ; statuts identiques partout (E9).
- **T5 Bilingue** : tout texte en FR et EN, e-mails, PDF et pages Keycloak compris ; termes anglais du lexique (E8).
- **T6 Un code n'est jamais affiché seul**, toujours avec son nom (R9).

**Données (D)**
- **D1 Montants** avec espaces et « GNF » (« 1 250 000 GNF »), débits « − 15 000 GNF » ; alignés à droite dans les tableaux et les PDF, chiffres tabulaires (R4).
- **D2 Références** (DEM-, PAY-, REC-, RMB-, OR-, numéros de documents) insécables (R3), copiables (`BoutonCopier`).
- **D3 Dates** JJ/MM/AAAA, heure de Conakry ; jamais un « aujourd'hui » seul ; temps d'attente à l'étape affiché à part.
- **D4 Aucun doublon** d'information sur un écran (R7, E1) ; chaque montant ou statut s'explique lui-même (R9).
- **D5 Tableaux de bord** : période sur chaque carte, carte qui ouvre la liste filtrée, chiffres calculés par l'API.

**États (S)**
- **S1 Chargement** : squelettes, jamais d'écran blanc (E3).
- **S2 Vide** : dit pourquoi et propose l'action suivante par un bouton, jamais « Aucun élément » seul.
- **S3 Premier usage** : un nouvel utilisateur voit un message de bienvenue, les premières étapes et l'action principale (« Déposer ma première demande ») ; aucun texte qui suppose un historique.
- **S4 Erreur** expliquée, avec la solution ; jamais un message brut de l'API (E3).
- **S5 Succès** confirmé, écran à jour sans recharger (R1).

**Listes (L)**
- **L1** Recherche instantanée, filtres métier avec leur nombre, tri, pagination, compteurs qui suivent les filtres (E4).
- **L2** Ligne entière cliquable (vrai lien) ; un seul badge par ligne (`BadgeStatut`) ; colonne Actions jamais vide ; export CSV et PDF pour les agents (R8).

**Qualité mesurée (Q)**
- **Q1 Accessibilité** WCAG 2.1 AA (2.2 visé) : contrastes, clavier, lecteur d'écran ; **aucune violation axe** (`tests/e2e/specs/vitrine.spec.ts`, en CI) (E5).
- **Q2 Mobile** : utilisable à 375 px, sans défilement horizontal ni texte coupé (E6).
- **Q3 Performance** : page ≤ 3 s (cahier des charges ; objectif 2 s, E7), API ≤ 800 ms, recherche < 300 ms ; **Lighthouse ≥ 90** en performance, accessibilité et bonnes pratiques (`pnpm --filter @emine/e2e lighthouse`).
- **Q4 Cohérence** : un seul système de composants, même élément = même forme, même place, même libellé (E1) ; toute donnée paramétrable passe par le circuit de validation (E9) ; une exigence incohérente est signalée avec une meilleure proposition (E10).

## 4. Exemples de la charte (lot 6-ter)

- **Premier usage** (S3) : l'accueil d'un investisseur sans demande dit bienvenue, donne les premières étapes et le bouton « Déposer ma première demande » ; dès la première demande, l'accueil habituel.
- **Champ obligatoire** (F1) : « Prénom * » sur une seule ligne ; jamais l'astérisque seul.
- **Lien secondaire** (B2) : « Retour à la connexion » sous le bouton principal, sans guillemets.
- **Vide utile** (S2) : « Vous n'avez pas encore de demande » + bouton, et non « Aucun élément ».

## 5. Avant d'ouvrir la PR d'un écran

0. **Avant d'écrire, chercher l'existant** (L-28) : pour chaque geste (joindre un fichier, confirmer, lister, badge, alerte), recherche textuelle dans `apps/app/src/composants` et `packages/ui`. Un besoin légèrement différent fait **évoluer le composant du socle** (source, lecture seule, option), jamais une copie ; tout écart est dit dans la PR. **Aucun texte ne promet** (« vous serez prévenu ») une notification qui n'existe pas (L-30).
1. Tests du composant et `messages.test.ts` verts (accords, lexique, libellés).
2. **Captures** : `pnpm recette:captures -- --chemins=/<écran> -g <PROFIL>` pour chaque profil concerné (services démarrés), puis **lancer le sous-agent `relecteur-ecrans`** (Agent, `subagent_type: "relecteur-ecrans"`) en lui donnant les profils, les chemins et ce que l'écran doit permettre. Corriger chaque point **Bloquant**, refaire les captures et relancer le relecteur jusqu'à ce qu'il n'en reste aucun ; les **Détails** retenus sont corrigés, les autres cités dans la PR. Une famille qu'il signale comme récurrente va dans `docs/09-lecons-recette.md`.
3. `pnpm e2e:fumee -g <PROFIL>` si la navigation, un écran partagé ou un droit a changé.
4. Relire l'écran comme le profil connecté : libellés, un seul badge, chiffres identiques aux autres écrans, états vides et erreurs, prochaine étape claire.
5. Une remarque de recette qui revient : la classer dans `docs/09-lecons-recette.md` et faire monter sa protection (test, lint) plutôt qu'ajouter une ligne ici.

## 6. Relecture de la charte avant chaque recette

Avant d'envoyer une recette au porteur, **relire soi-même chaque écran créé ou modifié** avec la charte du § 3, sur les captures 1280 et 375 px (`pnpm recette:captures`, et pour le site, la connexion et l'investisseur : `E2E_CAPTURES=1 E2E_DOSSIER=apres pnpm --filter @emine/e2e exec playwright test vitrine`), puis livrer le tableau :

| Règle | Respectée | Écrans | Remarque |
|---|---|---|---|
| I1 En-tête | oui | site et connexion (bande), application (marque) | |
| F1 Astérisque collé | non → corrigé (#PR) | inscription | |

- Une ligne par règle de la charte qui concerne les écrans touchés ; « non » seulement avec la correction faite ou la raison (et la story qui la reprend).
- Captures avant/après pour chaque écran modifié (dossiers `tests/e2e/captures/avant/` et `apres/`, exclus de Git).
- La recette n'est envoyée qu'après ce tableau, axe sans violation et les scores Lighthouse (Q1, Q3).
