# e-mine · Product backlog

> Date : 20/11/2026 · Méthode : Scrum, sprints d'une semaine · Références : [01-analyse](01-analyse-cahier-des-charges.md), [02-stack](02-stack-technique.md), [04-plan-des-sprints](04-plan-des-sprints.md)

## 0. Conventions

- **ID** : `US-<epic>.<n>` (ex. `US-04.3`). Une story = une issue GitHub, créée par le porteur du projet.
- **Points** : suite de Fibonacci (1, 2, 3, 5, 8, 13). Une story à 13 doit être découpée avant d'entrer en sprint.
- **Priorité (MoSCoW)** : **M** = indispensable au lot · **S** = devrait · **C** = pourrait · **W** = pas maintenant.
- **Lot** : L0 socle · L1 E-DEMANDES MVP · L2 cadastre · L3 renouvellement & site public · L4 espaces métier · L5 autres modules.
- **Critères d'acceptation** : détaillés pour les lots 0 à 2 (prêts à développer) ; les lots 3 à 5 seront affinés au backlog refinement.
- Le **PO** est le porteur du projet ; il ordonne le backlog. Les décisions **D1 à D10** s'appliquent à toutes les stories.

## 1. Vue des epics

| Epic | Titre | Lot | Points | Sprints prévus |
|---|---|---|---|---|
| E00 | Socle technique et outillage | L0 | 42 | S1–S2 |
| E01 | Authentification, profils, droits, audit | L0 | 34 | S3–S4 |
| E02 | Catalogue des documents et tarifs | L1 | 21 | S4–S5 |
| E03 | Dépôt d'une demande | L1 | 29 | S5–S6 |
| E04 | Paiement : TrésorPay, virement, rapprochement, remboursement | L1 | 60 | S7–S9 |
| E05 | Instruction et décision | L1 | 29 | S10–S11 |
| E06 | Délivrance sécurisée et vérification QR | L1 | 34 | S11–S12 |
| E07 | Notifications et suivi du demandeur | L1 | 20 | S13 |
| E08 | Cadastre (simulateur, contrôles spatiaux, carte, open data) | L2 | 47 | S14–S16 |
| E09 | Renouvellement des titres | L3 | 21 | S16–S17 |
| E10 | Site public e-mine web | L3 | 52 | S17–S19 |
| E11 | Espaces métier et menus communs | L4 | 55 | S20–S22 |
| E12 | Exploitation, performance, sécurité | L0→L4 | 31 | S9, S19, S21–S23 |
| E13–E21 | Modules complémentaires et intégrations réelles | L5 | à estimer | S24+ |
| — | **V1 : décisions et corrections du 27/11/2026** (stories des epics E01, E02, E04, E06, E07, E11 ; voir §10) | V1 | 80 | Lots 6 à 8 |

**Total lots 0 à 4 : 475 points**, soit environ 23 sprints à 21 points (voir le plan des sprints).

## 2. Lot 0 — Socle

### E00 · Socle technique et outillage

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-00.1 | En tant que développeur, je lance tout l'environnement local avec une commande | 5 | M |
| US-00.2 | En tant que développeur, je dispose du schéma de base fourni sous forme de migrations Flyway | 5 | M |
| US-00.3 | En tant que développeur, j'utilise un code d'accès aux données généré depuis le schéma (jOOQ) | 3 | M |
| US-00.4 | En tant que développeur, je pars d'un squelette Spring Boot modulaire dont les frontières sont testées | 5 | M |
| US-00.5 | En tant que développeur front, je pars d'un monorepo avec `web`, `app`, `ui`, `api-client` | 5 | M |
| US-00.6 | En tant qu'utilisateur, je vois une interface au design « Bleu Souverain », accessible et bilingue | 8 | M |
| US-00.7 | En tant qu'équipe, chaque pull request passe une CI complète | 5 | M |
| US-00.8 | En tant qu'équipe, les erreurs de l'API suivent un format et un catalogue uniques | 3 | M |
| US-00.9 | En tant qu'équipe, un script injecte un jeu de données fictif cohérent | 3 | M |

**Critères d'acceptation**

- **US-00.1** — `pnpm infra:up` (Docker Compose) démarre PostgreSQL 16, Keycloak, MinIO, ClamAV, Mailpit et les simulateurs ; `pnpm dev` lance l'API et les deux fronts (scripts multiplateformes, le poste de dev est sous Windows) ; SoftHSM2 est une bibliothèque PKCS#11 installée dans l'image Docker de l'API (profil Compose `full` et CI) — l'API lancée sur l'hôte Windows utilise le profil de signature `pkcs12` ; aucune valeur secrète dans les fichiers versionnés ; `.env.example` documente chaque variable ; le README décrit le démarrage en moins de 10 lignes.
- **US-00.2** — Point de départ : la copie `api/src/main/resources/db/migration/V1__schema_initial.sql` faite au Sprint 0 depuis `_client/e-mine_schema.sql` (l'original n'est jamais modifié). Cette copie est adaptée à Flyway : les commandes `psql` (`\set`, `\connect`), la création des rôles, de la base et des extensions passent dans `db/bootstrap/` (mot de passe par variable) ; `V1` garde le schéma, les types, tables, fonctions, triggers, index, vues et la RLS ; les données de test passent dans le seed (US-00.9) ; `V2__numero_demande_6_chiffres.sql` applique D3 ; `V3__utilisateur_keycloak.sql` applique D8 ; un test Testcontainers vérifie que toutes les migrations passent sur une base vide.
- **US-00.3** — La génération jOOQ lit le schéma migré (Testcontainers) ; les enums PostgreSQL deviennent des enums Java ; le code généré n'est pas modifié à la main.
- **US-00.4** — Paquet racine `gn.gov.mines.emine` ; modules Spring Modulith `shared`, `auth`, `catalogue`, `demande`, `paiement`, `instruction`, `delivrance`, `cadastre`, `notification`, `admin`, `audit` ; test `ApplicationModules.verify()` vert ; `/actuator/health` répond.
- **US-00.5** — pnpm + Turborepo ; `apps/web` et `apps/app` en Next.js ; `packages/api-client` généré par orval depuis l'OpenAPI de l'API ; `pnpm build`, `pnpm lint`, `pnpm test` passent.
- **US-00.6** — Jetons de couleur (Navy #0A1F44, Royal #0B3A8F, Azure #1E6FD9, Sky #5AA9F0, Ice #EAF2FC, Or #C9A227), polices Cambria/Calibri ; composants bouton, champ, pastille de statut, tableau, carte, stepper ; FR/EN avec next-intl et sélecteur de langue ; axe-core sans violation sérieuse ; grille mobile-first 320→1920 px.
- **US-00.7** — GitHub Actions : build et tests back (Testcontainers), lint/typecheck/tests front, contrôle que l'OpenAPI et le client généré sont à jour, CodeQL, Trivy, Gitleaks ; checks obligatoires sur `main`.
- **US-00.8** — Réponse `{code, message, details}` (ProblemDetail) ; codes AUTH-001…SYS-001 de l'analyse ; messages FR/EN ; `SYS-001` affiche un identifiant d'incident. *Catalogue retenu au sprint J2 : `api/src/main/java/gn/gov/mines/emine/shared/erreur/CodeErreur.java` (messages dans `api/src/main/resources/messages/`).*
- **US-00.9** — Commande `seed` : 16 utilisateurs (un par profil), 5 organisations, 15 types de documents, tarifs, ~20 titres, demandes à tous les statuts ; uniquement des données fictives (`.test`, +224 fictifs, IBAN `GN00…`).

### E01 · Authentification, profils, droits, audit

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-01.1 | En tant qu'équipe, Keycloak est configuré par fichier (realm, clients, rôles des 16 profils, politique de mot de passe, verrouillage) | 5 | M |
| US-01.2 | En tant qu'usager, je me connecte via Keycloak et l'application garde mes jetons côté serveur (BFF) | 5 | M |
| ~~US-01.3~~ | ~~En tant qu'agent, je confirme ma connexion par un code SMS à 6 chiffres~~ — abandonnée, remplacée par US-01.8 (§10, V1-10) | 8 | M |
| US-01.4 | En tant qu'investisseur, je crée mon compte et celui de mon organisation | 5 | M |
| US-01.5 | En tant que système, chaque transaction renseigne `emine.user_id`, `emine.interne`, `emine.ip` pour la RLS et l'audit | 3 | M |
| US-01.6 | En tant qu'administrateur, les droits par profil de la matrice sont appliqués à chaque action | 5 | M |
| US-01.7 | En tant qu'administrateur, je crée, suspends et réaffecte des utilisateurs | 3 | S |

**Critères d'acceptation**

- **US-01.1** — Export du realm versionné (`infra/keycloak/`), importé au démarrage ; mot de passe ≥ 12 car. avec majuscule, chiffre, symbole ; blocage 15 min après 5 échecs (AUTH-002) ; rôles = codes des 16 profils.
- **US-01.2** — Flux OIDC Authorization Code + PKCE ; cookie httpOnly, Secure, SameSite ; jeton jamais lisible en JavaScript ; déconnexion et expiration de session (fenêtre de reconnexion, brouillon conservé).
- **US-01.3** — Extension Keycloak (SPI) branchée sur le port SMS ; code valable 5 min, 3 essais ; obligatoire pour les profils internes ; le simulateur SMS affiche le code reçu.
- **US-01.4** — Contrôles : téléphone `+224` + 9 chiffres, e-mail unique, NIF/RCCM 8–20 car. ; ligne `utilisateur` liée par `keycloak_id` ; profil externe attribué (09, 10 ou 12). *Lot 6 bis : le compte personnel de l'investisseur est fait (inscription Keycloak, e-mail vérifié, fiche créée à la première connexion) ; l'organisation est saisie au lot 7 (US-01.9).*
- **US-01.5** — `SET LOCAL` exécuté à l'ouverture de chaque transaction ; test : un investisseur ne voit que ses demandes et paiements, un agent voit tout.
- **US-01.6** — Matrice (déposer, payer, instruire, signer, encaisser, vérifier, paramétrer, cadastre L/É, publier) stockée dans `profil_permission` ; refus = PERM-001 (403) ; tests pour chaque cellule de la matrice.
- **US-01.7** — Actions tracées dans `journal_audit` ; suspension synchronisée avec Keycloak.

## 3. Lot 1 — E-DEMANDES MVP

### E02 · Catalogue des documents et tarifs

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-02.1 | En tant que visiteur, je consulte le catalogue des 15 documents avec délais et pièces requises | 3 | M |
| US-02.2 | En tant qu'administrateur, je modifie la fiche d'un document (pièces, délai, workflow, signataire) | 5 | M |
| US-02.3 | En tant qu'administrateur, je crée une nouvelle version de tarif soumise à validation | 5 | M |
| US-02.4 | En tant que Ministre, je valide une version de tarif avant sa publication | 3 | M |
| US-02.5 | En tant qu'administrateur, je paramètre les 5 workflows (étapes, intervenants, délais) | 5 | S |
| US-02.6 | En tant qu'administrateur, je règle les paramètres des délais (départ, pauses, seuil « proche du dépassement ») | 2 | S |
| US-02.7 | En tant qu'administrateur, je choisis les canaux (SMS, e-mail, application) de chaque notification | 2 | S |
| US-02.8 | En tant que Ministre, je valide toute modification des workflows et de la règle des délais proposée par l'administrateur, appliquée à sa date d'effet | 5 | M |
| US-02.9 | En tant qu'administrateur, je saisis en français et en anglais les textes que je paramètre (pièces, instruction, workflows) | 3 | M |

**Critères d'acceptation**

- **US-02.1** — Libellés de l'application (D2) ; FR/EN ; délai et pièces affichés ; page publique servie en SSR.
- **US-02.2** — Le signataire (Directeur, Directeur général, Ministre, Chef du BNE) est un paramètre du document (D4) ; modification tracée (ancienne et nouvelle valeur).
- **US-02.3 / 02.4** — Un tarif a une date d'effet et une version ; seule une version validée s'applique ; un paiement garde le tarif en vigueur à sa création.
- **US-02.5** — Un changement de workflow n'affecte pas les demandes en cours (`workflow_version`).
- **US-02.8** — (lot 4) Même circuit que le catalogue : proposition de l'administrateur (motif, date d'effet ≥ aujourd'hui), une seule proposition ouverte (DOC-008), version identique refusée (DOC-010) ; validation ou refus motivé du Ministre, retrait par l'administrateur ; la version s'applique à sa date d'effet ; une demande garde la version de workflow et la règle des délais de son dépôt (`workflow_version`, `regle_delai_version`) ; tout est tracé (journal d'audit) ; compteurs du menu et alerte du tableau de bord du Ministre. Les canaux de notification restent réglés immédiatement (décision du 25/11/2026).
- **US-02.9** — (lot 4) Champs FR et EN côte à côte pour les textes saisis par l'administrateur ; l'anglais est facultatif (repli sur le français, signalé) ; l'usager voit la langue de son interface.

### E03 · Dépôt d'une demande

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-03.1 | En tant que demandeur, je remplis le formulaire guidé et mon brouillon est enregistré automatiquement | 8 | M |
| US-03.2 | En tant que demandeur, je joins mes pièces, contrôlées en format, taille et antivirus | 5 | M |
| US-03.3 | En tant que demandeur, je saisis le périmètre (dessin, GeoJSON, Shapefile zippé, CSV) | 8 | M |
| US-03.4 | En tant que demandeur, je relis le récapitulatif, signe la déclaration sur l'honneur et dépose | 3 | M |
| US-03.5 | En tant que demandeur, je consulte la liste de mes demandes et leur statut | 5 | M |

**Critères d'acceptation**

- **US-03.1** — Sections Demandeur, Document, Périmètre, Pièces, Récapitulatif (le cas « 4 ou 6 sections » de l'analyse est tranché ici : 5 sections + dépôt) ; brouillon toutes les 30 s ; règles de saisie et messages de l'analyse ; pièces requises et délai adaptés au document choisi.
- **US-03.2** — PDF, JPG, PNG ; ≤ 10 Mo (DOC-001/002) ; analyse ClamAV avant acceptation ; stockage MinIO ; empreinte SHA-256 enregistrée.
- **US-03.3** — Polygone fermé, ≥ 4 sommets, sans auto-intersection (JTS) → GEO-001 ; fichier ≤ 5 Mo ; envoi au port `CadastreGateway` (contrôle complet en E08 ; ici le simulateur renvoie GEO-OK).
- **US-03.4** — Le dépôt crée le numéro `DEM-AAAA-NNNNNN` (D3), passe au statut `deposee` et crée le paiement des frais (E04).
- **US-03.5** — Liste filtrable ; RLS : uniquement mes demandes.

### E04 · Paiement

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-04.1 | En tant qu'équipe, je dispose d'un simulateur TrésorPay rejouant tous les cas | 8 | M |
| US-04.2 | En tant que demandeur, je choisis mon moyen de paiement ; montant et référence sont fixés par le serveur | 5 | M |
| US-04.3 | En tant que demandeur, je paie par TrésorPay et je reviens sur e-mine avec mon reçu | 8 | M |
| US-04.4 | En tant que système, je traite la notification TrésorPay signée de façon idempotente | 5 | M |
| US-04.5 | En tant que système, sans notification, j'interroge TrésorPay toutes les 30 s pendant 15 min | 3 | M |
| US-04.6 | En tant que demandeur, je reçois un reçu PDF numéroté `REC-AAAA-NNNNNN` avec QR | 5 | M |
| US-04.7 | En tant que demandeur, je paie par virement : coordonnées, référence, justificatif | 5 | M |
| US-04.8 | En tant que responsable fiscal, j'importe un relevé CSV ou MT940 et le rapprochement est automatique | 8 | M |
| US-04.9 | En tant que responsable fiscal, je traite les écarts (À vérifier) | 5 | M |
| US-04.10 | En tant que responsable fiscal, je valide un remboursement | 3 | S |
| US-04.11 | En tant que responsable fiscal, je consulte et exporte le journal des encaissements | 5 | S |

**Critères d'acceptation**

- **US-04.1** — Initiation, page de paiement, retour navigateur, notification HMAC-SHA256 ; scénarios : succès, abandon, refus, absence de retour, double notification, signature invalide, montant divergent, indisponibilité ; scénario choisi par l'URL ou par la référence de test.
- **US-04.2** — Aucune présélection ; montant entier en GNF selon le barème ; référence `PAY-AAAA-NNNNNN` ; changement de moyen possible tant que le paiement n'est pas Payé (l'ancien passe à Annulé, une nouvelle référence est créée) ; PAY-001 si l'objet est déjà payé.
- **US-04.3** — Session de 15 min ; confirmation affichée en 10 s après le retour ; 3 tentatives par objet et par jour ; bandeau « choisissez le virement » si TrésorPay est indisponible (PAY-003).
- **US-04.4** — Signature invalide → 401 (PAY-004) + alerte + journal ; même identifiant de transaction → 200 sans retraitement ; montant divergent → `a_verifier` ; transitions contrôlées par `transition_statut`.
- **US-04.5** — Tâche db-scheduler ; au-delà de 15 min → `expire` ou `paye` selon la réponse, sinon `a_verifier`.
- **US-04.7** — Bénéficiaire, banque, IBAN fictif, montant, référence, date limite à 7 jours ; justificatif PDF/JPG/PNG ≤ 5 Mo obligatoire avant « J'ai effectué le virement ».
- **US-04.8** — Les 7 cas de rapprochement (conforme, inférieur, supérieur, référence inconnue, doublon, tardif, retour bancaire) couverts par des tests ; `fn_rapprocher_releve` réutilisée ; générateur de relevés fictifs fourni.
- **US-04.9 / 04.10** — Transitions À vérifier → Payé / Rejeté / Remboursement demandé → Remboursé ; tout est tracé.
- Couverture de tests ≥ 80 % sur le module `paiement` (exigence de recette).

### E05 · Instruction et décision

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-05.1 | En tant qu'agent du guichet unique, je traite la file des demandes et je prononce la recevabilité | 5 | M |
| US-05.2 | En tant qu'agent, je demande un complément ; le demandeur répond depuis son suivi | 5 | M |
| US-05.3 | En tant qu'agent DNM, géologue ou inspecteur, je rends un avis motivé | 5 | M |
| US-05.4 | En tant que directeur ou Ministre, je prends la décision (favorable ou rejet motivé) | 5 | M |
| US-05.5 | En tant que demandeur, après décision favorable je paie les droits | 3 | M |
| US-05.6 | En tant qu'agent, je vois les délais par dossier et les dossiers proches du dépassement | 3 | S |
| US-05.7 | En tant que système, je bloque la délivrance si un contrôle automatique échoue | 3 | M |

**Critères d'acceptation**

- **US-05.1** — Recevable seulement si pièces complètes **et** frais payés ; vue pipeline (Reçues, Recevables, En instruction, À signer, Délivrées).
- **US-05.2** — Délai de réponse de 5 jours ; le délai de traitement est suspendu pendant le complément ; relance automatique.
- **US-05.3 / 05.4** — `avis_decision` (nature, sens, motif) ; rejet = `motif_rejet` obligatoire ; le signataire attendu est celui du catalogue (D4).
- **US-05.7** — Contrôles : redevances à jour, aucune non-conformité ouverte (stub jusqu'au lot INSPECT), droits payés.

### E06 · Délivrance sécurisée et vérification

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-06.1 | En tant que système, je génère le PDF/A officiel du document à partir d'un gabarit FR/EN | 5 | M |
| US-06.2 | En tant que signataire, je signe le document (PAdES, horodatage) via le port de signature | 8 | M |
| US-06.3 | En tant que système, j'appose le QR, j'inscris le document au registre et je l'archive en WORM | 5 | M |
| US-06.4 | En tant que demandeur, je télécharge mes documents délivrés | 3 | M |
| US-06.5 | En tant que public, je vérifie un document par QR ou par numéro | 5 | M |
| US-06.6 | En tant que directeur ou brigade, je révoque un document ; la vérification affiche « NON VALIDE » (règle remplacée par US-06.8, §10, V1-11) | 5 | M |
| US-06.7 | En tant que système, l'octroi d'un titre crée le titre et le transmet au cadastre | 3 | M |

**Critères d'acceptation**

- **US-06.1** — Thymeleaf → OpenHTMLtoPDF, PDF/A ; logo de substitution ; 15 gabarits (un gabarit générique paramétré en L1, gabarits spécifiques au fil de l'eau).
- **US-06.2** — EU DSS, PAdES B-LT, PKCS#11 vers SoftHSM2 ; la signature est vérifiable par un lecteur PDF standard (certificat de test).
- **US-06.3** — Object Lock MinIO ; empreinte SHA-256 en base ; numéro unique `<CODE>-AAAA-NNNN`.
- **US-06.5** — Page publique `/verifier/{code}` en < 3 s ; aucune donnée personnelle ; « Document authentique » ou « NON VALIDE » (modifié, expiré, révoqué).
- **US-06.6** — Motif obligatoire ; effet immédiat ; titulaire et brigade notifiés.

### E07 · Notifications et suivi

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-07.1 | En tant que système, j'envoie SMS et e-mails via une outbox fiable | 5 | M |
| US-07.2 | En tant que demandeur, je reçois les 9 notifications du catalogue | 5 | M |
| US-07.3 | En tant que demandeur, je suis ma demande sur une frise de 6 étapes | 5 | M |
| US-07.4 | En tant qu'équipe, un test E2E couvre dépôt → paiement → décision → délivrance → vérification | 5 | M |

**Critères d'acceptation**

- **US-07.1** — Table outbox + db-scheduler ; ports `SmsGateway` (simulateur) et e-mail (Mailpit) ; reprise sur échec ; statut dans `notification`.
- **US-07.2** — Événements : déposée, pièce manquante, paiement confirmé, paiement à vérifier, référence proche de l'expiration (J-2), décision, document délivré, remboursement ; modèles FR/EN selon `utilisateur.langue`.
- **US-07.3** — 11 statuts techniques regroupés en 6 étapes visibles (Dépôt, Contrôle, Paiement 1, Instruction, Paiement 2, Signé) : réponse au point 6 de l'analyse ; page disponible hors ligne (dernier statut consulté).
- **US-07.4** — Playwright, sur l'environnement Docker avec simulateurs ; exécuté en CI.

## 4. Lot 2 — Cadastre

### E08 · Cadastre

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-08.1 | En tant qu'équipe, je dispose d'un simulateur cadastre PostGIS derrière `CadastreGateway` | 8 | M |
| US-08.2 | En tant que système, je contrôle superficie maximale, non-chevauchement et zones réservées (GEO-002/003/005) | 8 | M |
| US-08.3 | En tant que système, un contrôle > 5 s ou > 500 sommets passe en asynchrone avec notification | 3 | S |
| US-08.4 | En tant que système, les écritures vers le cadastre passent par une file avec reprise 1/5/15 min | 5 | M |
| US-08.5 | En tant que visiteur, je consulte la carte interactive (couches, filtres, bulle titre) | 8 | M |
| US-08.6 | En tant que visiteur, je consulte la fiche d'un titre avec périmètre et historique | 5 | M |
| US-08.7 | En tant que partenaire, j'utilise l'API ouverte (`/api/v1/titres`, GeoJSON) avec une clé et des quotas | 5 | S |
| US-08.8 | En tant qu'agent du guichet, je vérifie et géoréférence le périmètre d'un dossier | 5 | S |

**Critères d'acceptation**

- **US-08.1** — Base PostGIS séparée ; couches TITRES, DEMANDES_PERIMETRES, ZONES_RESERVEES, LIMITES_ADMIN (données fictives) ; stockage WGS 84, calculs en UTM 28N/29N selon le centroïde ; même contrat que l'adaptateur ArcGIS futur.
- **US-08.2** — Tolérance 0,01 ha (au-dessous : avertissement) ; zone réservée = blocage + avis du géologue ; ordre d'arrivée = date de recevabilité ; couverture de tests ≥ 80 % (exigence).
- **US-08.5** — `@arcgis/core` lisant le GeoJSON (et WMS via GeoServer si activé) ; ≤ 3 s jusqu'à 500 titres ; si carte indisponible, liste en tableau.
- **US-08.6** — `/cadastre/{numero}` en SSR ; statut affiché « Valide » pour `actif` (point 9 de l'analyse).

## 5. Lot 3 — Renouvellement et site public

### E09 · Renouvellement

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-09.1 | En tant que titulaire et agent DNM, je reçois les alertes J-180, J-90, J-30 | 5 | M |
| US-09.2 | En tant que système, je suspends un titre à l'échéance et je l'affiche au cadastre | 3 | M |
| US-09.3 | En tant que titulaire, je lance un renouvellement avec un dossier pré-rempli | 5 | M |
| US-09.4 | En tant que système, je vérifie les conditions du renouvellement | 5 | M |
| US-09.5 | En tant que titulaire, je renouvelle tardivement avec pénalité | 3 | S |

### E10 · Site public e-mine web

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-10.1 | Accueil : hero, recherche unique, accès rapides, chiffres clés calculés | 8 | M |
| US-10.2 | e-Services : pages publiques (catalogue, parcours, paiement, vérifier) | 3 | M |
| US-10.3 | Transparence : registre exportable CSV, recettes par trimestre, textes | 8 | M |
| US-10.4 | Investir : pourquoi la Guinée, blocs ouverts, guide, cadre légal | 5 | S |
| US-10.5 | Actualités : fil, article, communiqués, agenda, RSS | 5 | S |
| US-10.6 | Contact : formulaire avec numéro de suivi, annuaire, FAQ | 5 | S |
| US-10.7a | Webmaster : gestion des pages, menus, actualités et témoignages (brouillon, publication) | 8 | M |
| US-10.7b | Webmaster : validation avant publication, versions et restauration | 5 | M |
| US-10.8 | Pages d'erreur, maintenance, états vides, squelettes de chargement | 2 | M |
| US-10.9 | Référencement : sitemap XML, métadonnées, Lighthouse ≥ 90 | 3 | M |

## 6. Lot 4 — Espaces métier et menus communs

### E11 · Espaces métier

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-11.1 | Coquille commune : barre latérale par profil, menus entièrement déroulés, fil d'Ariane | 5 | M |
| US-11.2a | Tableaux de bord des profils internes E-DEMANDES (01 Admin, 02 Guichet, 03 DNM, 06 Fiscal) | 8 | M |
| US-11.2b | Tableaux de bord de pilotage et externes (07 Directeur, 08 Ministre, 09 Investisseur) | 5 | M |
| US-11.3 | Tableaux de bord des autres profils (vues minimales en attendant leurs modules) | 8 | S |
| US-11.4 | Messagerie : canaux par métier, messages directs, pièces jointes, accusé de lecture | 8 | M |
| US-11.5 | Annonces ciblées par profil ou région (app, e-mail, SMS) | 5 | S |
| US-11.6 | Rapports hiérarchiques : génération, validation, transmission, archivage, PDF/Excel/CSV | 8 | M |
| US-11.7 | Recherche et filtres sur chaque tableau, historique des actions, consultation du journal d'audit | 8 | M |

## 7. Transverse — Exploitation et qualité

### E12 · Exploitation, performance, sécurité

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-12.1 | Supervision : métriques, traces, journaux (OpenTelemetry, Prometheus, Grafana, Loki) | 5 | M |
| US-12.2 | Sauvegarde pgBackRest et test de restauration documenté | 5 | M |
| US-12.3 | Tests de charge k6 : 2 000 utilisateurs, 500 dépôts/jour, API ≤ 800 ms | 5 | M |
| US-12.4 | Scan OWASP ZAP et correction des alertes hautes et moyennes | 5 | M |
| US-12.5 | Configuration recette et production via OpenBao (aucun `.env` hors dev) | 3 | M |
| US-12.6 | Guide d'exploitation et documentation OpenAPI publiée | 3 | M |
| US-12.7 | Partitions mensuelles du journal d'audit créées automatiquement ; purge des journaux techniques à 12 mois | 5 | S |

## 8. Lot 5 — Modules complémentaires (epics à affiner)

| Epic | Module | Contenu principal | Dépendances externes |
|---|---|---|---|
| E13 | FISCA-MINE | Déclarations de volumes, calcul des redevances (multi-devise USD/GNF), relances, rapprochement ITIE, ARF | Barèmes fiscaux |
| E14 | INSPECT | Planning, rapports hors ligne (PWA ou Field Maps), non-conformités, synchronisation | Décision PWA / Field Maps |
| E15 | IMPACT | Appels d'offres (liste, fiche, dépôt horodaté, résultats), agrément PME, contenu local | — |
| E16 | ENVIRO-RSE | Plaintes et signalements confidentiels, FODEL, réunions | — |
| E17 | BRIGADE | Signalements, opérations, saisies, sites autorisés | — |
| E18 | TUTELLE | SOGUIPAMI, ANAIM, BNE (certificats d'expertise) | — |
| E19 | LOGI-TRACK | Production et exportations | Douanes |
| E20 | ACADEMY | Catalogue, inscription et paiement, certifications, SSO | Alphorm |
| E21 | Intégrations réelles | Adaptateurs ArcGIS Enterprise, TrésorPay, HSM, passerelle SMS | Conventions et licences |

## 9. Hors périmètre actuel (W)

Application mobile native · blockchain (exclue par le cahier des charges) · microservices · paiement par carte bancaire.

## 10. V1 — décisions et corrections du 27/11/2026 (lots 6 à 8)

Relevées par le porteur du projet lors des vérifications du lot 5 dans le navigateur. Décisions : [01 §3](01-analyse-cahier-des-charges.md), V1-8 à V1-14 (toutes tranchées le 27/11/2026). Ordre retenu : **lot 6** (circuit du Ministère et données justes : décisions sans inconnue et affichages faux), **lot 7** (catalogue réel), **lot 8** (double authentification et finitions).

### Lot 6 — Circuit du Ministère et données justes

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-11.8 | En tant qu'utilisateur, toutes les listes suivent les mêmes règles d'affichage | 3 | M |
| US-02.10 | En tant qu'administrateur ou Ministre, je lis des écrans de règles exacts et sans ambiguïté | 3 | M |
| US-07.6 | En tant que demandeur, la frise et le temps d'attente suivent l'étape réelle | 3 | M |
| US-04.14 | En tant que demandeur, mon reçu et mes dates de virement sont exacts | 2 | M |
| US-04.18 | En tant que Directeur, je valide les remboursements proposés par le Responsable fiscal | 5 | M |
| US-04.12 | En tant que Responsable fiscal, je demande le complément d'un paiement insuffisant au lieu de le rejeter | 5 | M |
| US-07.5 | En tant que demandeur, je comprends un paiement rejeté et remboursé | 3 | M |
| US-06.8 | En tant que signataire, je suis seul à annuler mon document ; la Brigade me le signale | 5 | M |

**Critères d'acceptation**

- **US-11.8** — Colonne **Actions jamais vide** (au moins « Voir le détail ») ; **références jamais coupées** sur deux lignes (`DEM-…`, `PAY-…`, `RMB-…`) ; bouton « Enregistrer l'ordre » sur une ligne ; **accords au singulier** (« 1 élément ») par une fonction commune de `packages/ui`, vérifiée par test ; règles ajoutées au socle de `CLAUDE.md`.
- **US-02.10** — Les règles (délais, remboursement V1-4) sont présentées comme **choix provisoires du porteur du projet**, et non comme « schéma fourni par le Ministère » ; la mention « analyse § 3, points 17 à 22 » est retirée. Libellé **« Règle des délais »** au lieu de « Règle en vigueur ». Le formulaire de proposition affiche chaque changement **« de … à … »** (valeur en vigueur → valeur proposée, seulement pour les valeurs modifiées). Fenêtre de refus : « La règle en vigueur ne change pas » ; le message de refus **nomme la règle** (« Règle des délais », « Règle de remboursement »). Une proposition de règle de remboursement a son **alerte au tableau de bord** et son **compteur au menu du Ministre** (`compteursNavigation`), comme les autres propositions.
- **US-07.6** — « À cette étape depuis » repart à **chaque changement d'étape** (`etapeDepuis` calculé par l'API, testé sur chaque transition) ; la frise fait apparaître l'étape **« Décision »**.
- **US-04.14** — Le **reçu d'un virement porte le QR** de vérification comme celui de TrésorPay ; un virement affiche « Payé le JJ/MM/AAAA » **sans heure** (le relevé ne donne que la date : plus de « à 00:00 »).
- **US-04.18** — Décision V1-13. Le Responsable fiscal **propose**, le **Directeur valide ou refuse** (motif) ; la base refuse qu'un même compte propose et valide (séparation des tâches) ; la proposition arrive dans « À traiter » et au compteur du menu du Directeur ; l'ordre du Trésor reste saisi par le Responsable fiscal après validation ; libellés par profil mis à jour (`presentationStatutRemboursement`).
- **US-04.12** — Pour un montant inférieur, « **Demander le complément** » s'ajoute à « Rejeter » : le demandeur reçoit le reste à payer (montant, référence, échéance) ; le paiement n'est pas rejeté ; la décision est motivée, tracée et notifiée ; la demande revient dans « Ce que je dois faire » du demandeur ; le complément reçu est rapproché comme un paiement. **Décision du porteur du 09/12/2026 (V68)** : un virement portant la référence **initiale** d'un paiement en attente de complément est un « complément probable » dans « À vérifier », jamais « tardif » ; rien d'automatique : le Responsable fiscal le **rattache** au paiement initial (confirmation, motif facultatif, trace), qui est soldé comme pour un complément reçu ; l'excédent est proposé au remboursement ; la référence ouverte pour le reste est annulée (un virement qui la porterait encore arrive « tardif », remboursable) ; un versement inférieur au reste, ou un reste déjà reçu ou en cours en ligne, ne se rattache pas (rembourser ou classer). La notification « Complément de paiement attendu » et l'écran du paiement disent d'utiliser la nouvelle référence pour le reste, et de ne pas payer deux fois si le reste a été viré avec l'ancienne (`ComplementPaiementTest`, `NotificationsAVerifierTest`, `RegleEcartsTest`, `RedacteurNotificationsTest`, `encaissement.test.tsx`, `complement.test.tsx`).
- **US-07.5** — Un paiement rejeté puis remboursé est **expliqué avec son motif** sur la fiche de la demande et dans « Ce que je dois faire » (ce qu'il reste à faire, ou rien) ; le tableau des paiements affiche **« Rejeté · remboursé »** (un seul badge).
- **US-06.8** — Décision V1-11. Seul le **signataire du document** (profil et titre de la fiche figée au dépôt) peut l'annuler, motif obligatoire, contrôle en base ; la **Brigade signale** (motif, pièces) sans effet sur le document : la vérification publique reste « authentique » tant que le signataire n'a pas annulé ; le signalement arrive dans « À traiter » du signataire, qui annule ou classe avec motif ; tout est tracé. Remplace la règle « directeur ou brigade » de US-06.6.

### Point d'étape du lot 6 (27/11/2026, soir) — à lire pour reprendre

**État des stories**

| Story | État | PR | Reste à faire |
|---|---|---|---|
| Documentation (V1-8 à V1-14) | Fusionnée | #107 | — |
| US-11.8 Listes | Fusionnée | #108 | — |
| US-02.10 Écrans des règles | Fusionnée | #109 | — |
| US-07.6 Frise et temps d'attente | Fusionnée | #110 | Corrections R1, R2 ci-dessous |
| US-04.14 Reçus (QR, date de virement) | Fusionnée (V33) | #111 | Correction R6 |
| US-04.18 Validation des remboursements par le Directeur | Fusionnée (V34) | #112 | — |
| US-07.5 Paiement rejeté et remboursé | Fusionnée | #113 | — |
| US-06.8 Annulation par le signataire, signalement par la Brigade | **Brouillon**, API faite et testée (V35) | #114 | Écrans ; compte Brigade de démonstration ; OpenAPI et client ; `verify` |
| US-04.12 Complément d'un paiement insuffisant | **Pas commencée** (règle comptable tranchée, voir ci-dessous) | — | Tout |

**PR et migrations** : #107 à #113 sont fusionnées (migrations jusqu'à **V34**). Restent :

1. **#114** (US-06.8), base `main`, migration **V35** ; à passer en « prête » une fois les écrans faits.
2. **US-04.12**, à créer après #114 : migrations **V36** (nouvelle valeur `complement_attendu` du type `statut_paiement`, seule dans son fichier car une valeur d'enum ne s'utilise pas dans la transaction qui la crée) et **V37** (paiement complémentaire lié, transitions, journal).
3. **Corrections de recette**, une PR (V38 si une migration est nécessaire).

Base de développement du porteur : V35 avait été appliquée par erreur depuis la branche de #114 ; elle en a été retirée le 27/11/2026 (table vide, aucune donnée perdue). La base est en V34 ; V35 s'appliquera à la fusion de #114. **Laisser la copie de travail sur `main` à jour en fin de session** : le porteur lance `pnpm dev` depuis ce dossier.

**Décisions prises seul** (journal `docs/02` §6)

- US-07.6 : frise en 7 étapes ; « Instruction » sans objet sans avis technique au catalogue (fiche du dépôt, `fn_avis_requis`) ; `etapeDepuis` repart aussi au paiement des frais ; pour un virement, la date retenue est celle du relevé.
- US-04.18 : la séparation des tâches ne s'applique pas à une proposition créée par la règle sur rejet d'une demande (son auteur enregistré est celui qui a rejeté).
- US-04.14 : QR et vérification publique sur **tous** les reçus, avec « somme remboursée depuis » ; `GenerateurQr` déplacé dans `shared.qr`.
- US-02.10 : les motifs des versions initiales restent en base (immuables) ; l'écran affiche « Version initiale, à l'installation de la plateforme ».
- US-06.8 : pas de pièces jointes au signalement dans cette version (motif seul).

**Décision du porteur pour US-04.12 (27/11/2026)** : la recette est comptée **une seule fois, à la date où le complément est payé** ; le complément a **son propre reçu, qui renvoie au paiement initial**. Modèle retenu :

- « Demander le complément » sur un paiement « à vérifier » au montant inférieur : le paiement initial passe à `complement_attendu` (il n'est pas rejeté) ; motif obligatoire, tracé, notifié avec le reste à payer, la référence et l'échéance (provisoire : 15 jours, paramétrable).
- Le demandeur paie le reste par le circuit normal (« Ce que je dois faire », page de paiement au montant restant) : le paiement complémentaire porte `complement_de` (paiement initial).
- Complément payé : le paiement initial passe « payé » (montant reçu = total) ; les frais sont alors payés.
- Journal des encaissements : une seule recette, celle du paiement initial au montant dû, **datée du paiement du complément** ; le complément n'est pas compté une seconde fois.
- Reçus : le complément a son reçu (« Complément du paiement PAY-… ») ; le reçu du paiement initial porte le total.
- Échéance dépassée : rien d'automatique ; le Responsable fiscal peut alors rejeter (la somme reçue est proposée au remboursement, US-04.10).

**Questions en attente** : aucune bloquante. À confirmer pendant les corrections : R7 (proposer un remboursement à la main) et R6 (en-tête sans emblème, règle « pas de logo officiel »).

**Recette navigateur du 27/11/2026 : corrections à faire**

| # | Constat | Cause probable et correction |
|---|---|---|
| R1 | Frise : « à vous d'agir » reste affiché alors que le paiement est en vérification | `RegleSuivi.actionDemandeur` ignore le paiement en vérification ; ajouter `paiementEnVerification` à `Situation` (même règle que `actionAttendue`) |
| R2 | « À cette étape depuis » répète la même information | Fiche de la demande : la date et le temps d'attente sont dits deux fois ; n'afficher que `DateAttente` (date d'entrée dans l'étape et « en attente depuis N jours ») |
| R3 | « À vérifier » dit « tous les versements sont rapprochés » alors qu'un virement déclaré attend le relevé | Message d'état vide à distinguer : rien à décider, mais N virements attendus sur le prochain relevé (lien vers la liste) |
| R4 | Association manuelle : la référence se tape à la main ; pas de message clair si le paiement est déjà confirmé | Proposer la liste des virements en attente du même montant (choix dans une liste) ; `PAY-014` ou un code dédié avec un message qui dit que le paiement est déjà confirmé |
| R5 | Relevé : lignes numérotées 2, 4, 5 au lieu de 1 à 4 ; débit écrit « 15 000 GNF Débit » ici et « − 15 000 GNF » ailleurs | Numéroter les lignes affichées (US-04.15, avancée au lot 6) ; un seul format de débit, « − 15 000 GNF », fonction commune de `packages/ui` |
| R6 | Page publique de vérification sans en-tête officiel | En-tête texte « République de Guinée · Ministère des Mines et de la Géologie · e-mine » sur `/verifier`, `/verifier/{code}` et `/verifier/recu/{code}`, **sans emblème** (règle 3) |
| R7 | Remboursements : aucun bouton pour proposer un remboursement | Aujourd'hui, les propositions naissent des décisions « À vérifier » et de la règle sur rejet. Proposer : « Proposer un remboursement » sur le détail d'un paiement payé (Responsable fiscal), motif et montant au plus égal au reçu, puis le circuit du Directeur |
| R8 | Motif de RMB-2026-000001 contenant un texte d'aide | **Pas un défaut du code** : ce texte a été saisi dans le motif du rejet, que la proposition reprend. L'aperçu du motif avant confirmation (US-04.13) évitera ce cas ; l'avancer au lot 6 |
| R9 | Cloche absente chez le Responsable fiscal | Gabarit : la cloche n'est pas affichée pour ce profil (US-04.17, avancée au lot 6) |

**Plan pour finir le lot 6** (dans cet ordre, une PR par ligne)

1. **US-06.8, écrans** (#114) : sur la fiche du document, « Signaler » pour la Brigade, signalements et décision (annuler ou classer) pour le signataire ; compteur du menu et alerte du tableau de bord du signataire (`/signalements/a-decider`) ; persona Brigade dans le realm et le seed ; OpenAPI, client, `verify`, recette.
2. **US-04.12** selon le modèle ci-dessus (V36, V37) : API, écrans du Responsable fiscal et du demandeur, reçus, journal, tests.
3. **Corrections de recette** R1 à R9 (R8 par l'aperçu du motif), avec US-04.13, US-04.15 et la cloche de US-04.17 avancées.

Estimation : environ une session de travail complète pour les trois PR. La conversation du 27/11/2026 est très chargée : **reprendre dans une nouvelle conversation** (`/clear`), à partir de ce point et de `docs/08-reprise.md`.

### Bilan du lot 6 (27/11/2026, nuit) — terminé, en attente de la recette du porteur

| Story / correction | PR | Migration |
|---|---|---|
| US-06.8 écrans, compte Brigade `a.conde@e-mine.test` | #114 | V35 |
| US-04.12 complément d'un paiement insuffisant | #116 (empilée sur #114) | V36, V37 |
| R1 à R9, US-04.13 (aperçu du motif), US-04.15 (lignes 1 à n), US-04.17 (cloche du Responsable fiscal) | #117 (empilée sur #116) | V38 |

Réponses du porteur intégrées : US-04.12 (complément sans rejet, recette comptée une fois à la date du complément, reçu propre au complément) ; R6 (en-tête texte seul « République de Guinée · Travail – Justice – Solidarité · Ministère des Mines et de la Géologie · e-mine ») ; R7 (« Proposer un remboursement » pour le seul Responsable fiscal, sur la ligne du paiement de la fiche de la demande : les agents n'ont pas d'autre page de détail d'un paiement). **Ne pas commencer le lot 7 avant la recette et l'accord du porteur.**

Parts de US-04.13, US-04.15 et US-04.17 non faites au lot 6 : rangées au lot 8 (ci-dessous).

### Lot 6-bis — Corrections de la recette du lot 6 (28/11/2026) — point d'étape pour reprendre

Demande du porteur : P1 (Brigade, liens de notification), règles générales R1 à R11, paiements et remboursements, site public et connexion, tableau de bord du Ministre ; **rien d'autre**, lot 7 sur son accord. Décisions du porteur : Secrétaire général = consultation sans signature (17 profils) ; inscription Keycloak ouverte au seul investisseur, avec vérification de l'e-mail.

| PR | Branche | Contenu | État |
|---|---|---|---|
| #118 | `fix/6bis-brigade` | P1.1 Brigade sans INSTRUIRE, garde en base, contrôle des documents (V39) | fusionnée |
| #119 | `fix/6bis-notifications` | P1.2 écran cible des notifications, R2 cloche pour tous | fusionnée |
| #120 | `fix/6bis-regles-socle` | R1, R3 à R7, R9, R11 + CLAUDE.md (contient #118, #119) | fusionnée |
| #121 | `fix/6bis-listes-export` | R8 colonne Actions, export CSV et PDF (contient #120) | fusionnée |
| #122 | `fix/6bis-profils` | R10 intitulés officiels, Secrétaire général (V40) (contient #121) | fusionnée |
| #123 | `fix/6bis-paiements` | complément lisible, plafond de remboursement par demande, « Proposé par » (contient #122) | fusionnée |
| #127 | `fix/6bis-site-connexion` | site public (gabarit commun, 4 étapes, nombre de documents lu dans le catalogue, mentions légales), connexion (« Chaque connexion est enregistrée », « Créer un compte » investisseur, fiche créée à la première connexion) | PR ouverte (base `main`) |
| #128 | `fix/6bis-tableau-ministre` | évolution des 12 derniers mois (Recharts), délai moyen par document, export PDF du pilotage | PR ouverte (empilée sur #127) |

**Bilan du lot 6-bis (29/11/2026)** — toutes les demandes du porteur sont couvertes ; aucune migration nouvelle (V39 et V40 déjà fusionnées).

- *Décision du porteur (29/11/2026)* : compte personnel seul à l'inscription ; **saisie de l'organisation au lot 7** (US-01.9 : décret D/2014/012, capital 100 % guinéen pour le PE semi-industriel).
- **Reporté au lot 7** : titre « Directeur national des Mines » dans le seed et sur le PDF et la vérification publique d'un document (le titre de l'agent est lié par clé étrangère à `titre_signataire`, figé dans les fiches versionnées : changement de catalogue gouverné, US-02.11). L'application et le site affichent déjà l'intitulé officiel (`CLES_SIGNATAIRES`).
- Constaté en route : le catalogue compte **13** documents, et non 15 (l'ancien texte écrit en dur était faux).
- Relevés hors périmètre par le relecteur, proposés pour le lot 8 : titre tronqué de la barre du haut à 375 px (gabarit commun) ; bloc « Dossiers à traiter » vide qui redit la carte « À décider ou à signer : 0 » ; sigles (EIES, RCCM) et explication des « droits » dans le catalogue public (avec le lot 7).

### Lot 6-ter — Charte et finitions (29/11/2026) — point d'étape pour reprendre

Demande du porteur après la recette du lot 6-bis (9 étapes conformes, #127 et #128 fusionnées) : charte unique, site public, inscription et connexion, espace investisseur, menu, pilotage du Ministre, niveau professionnel mesuré (axe, Lighthouse). Plan et propositions « à faire maintenant » validés ; textes provisoires des conditions d'utilisation et de la confidentialité, marqués « à valider par le Service juridique du Ministère », sans citer de loi non vérifiée ; tableau de bord mesuré sur le poste (ordinateur et mobile). Une seule recette, à la fin, après le tableau de relecture de la charte.

| PR | Branche | Contenu | État |
|---|---|---|---|
| #129 | `tech/6ter-charte` | charte dans `CLAUDE.md`, tableau de relecture (skill `ecran` § 6), axe et Lighthouse en CI, noms accessibles (logo du site, cloche, recherche) | PR ouverte (base `main`) |
| #130 | `fix/6ter-site-public` | en-tête compact, bande aux couleurs nationales, langue (cookie commun avec l'application), « Vérifier un document » sur l'accueil, pied commun, conditions d'utilisation, confidentialité, aide | PR ouverte (empilée sur #129) |
| #131 | `fix/6ter-inscription-connexion` | inscription par e-mail, ordre des champs, case des conditions, « Choisissez votre mot de passe » (après la vérification de l'e-mail, Keycloak 26), e-mail « Bonjour [prénom] » valable 24 h | PR ouverte (empilée sur #130) |
| #132 | `fix/6ter-menu-espace` | style unique de page active, info-bulles du menu replié, premier accueil investisseur, profil « Investisseur » (V42), bande nationale et titre de la barre du haut à 375 px | PR ouverte (base `main`) |
| #133 | `fix/6ter-pilotage-ministre` | PDF « Rapport de pilotage » officiel avec graphiques, onglets de période, délais en barres HTML, `pnpm db:demo` (12 mois, hors seed minimal) | PR ouverte (empilée sur #132) |
| #134 | `tech/6ter-mesures` | corrections axe et Lighthouse (tabindex, Recharts, icône du site), médiane de 3 mesures, corrections de la relecture, bilan | PR ouverte (empilée sur #133, contient la pile A) |

Captures « avant » prises le 29/11/2026 sur `main` (`tests/e2e/captures/avant/`, hors Git).

**Point d'étape (29/11/2026, fin de la 1re fenêtre)** — pile A terminée : #129 → #130 → #131, à fusionner dans cet ordre. Reprendre par la **pile B**, depuis `main` (indépendante de la pile A) : `fix/6ter-menu-espace`, puis `fix/6ter-pilotage-ministre`, puis `tech/6ter-mesures` (empilée, contient la relecture de la charte, les scores Lighthouse sur builds de production et le bilan). Restes connus : apostrophes droites et sigles (EIES, RCCM) des libellés du catalogue (données de l'API, lot 7). Après fusion de #131 : `pnpm infra:keycloak:reset` et redémarrer `pnpm dev`.

**Bilan du lot 6-ter (29/11/2026)** — toutes les demandes du porteur sont couvertes, sauf le score Lighthouse mobile du tableau de bord (ci-dessous). Migration : **V42** (libellé du profil Investisseur). Ordre de fusion : #129 → #130 → #131, puis #132 → #133 → #134.

| Page | Appareil | Performance | Accessibilité | Bonnes pratiques |
|---|---|---:|---:|---:|
| Accueil du site | Ordinateur | 100 | 100 | 100 |
| Connexion | Ordinateur | 100 | 100 | 100 |
| Tableau de bord (Ministre) | Ordinateur | 97 | 100 | 100 |
| Accueil du site | Mobile | 99 | 100 | 100 |
| Connexion | Mobile | 99 | 100 | 100 |
| Tableau de bord (Ministre) | Mobile | 80 | 100 | 100 |

Médiane de 3 mesures, builds de production, poste de développement (API en mode développement). Connexion mobile : 55 avant le lot (PatternFly, 1,8 Mo). Tableau de bord mobile sous 90 : toutes les traductions de l'application (142 Ko) partent à chaque page ; correction proposée « plus tard ». Rendu serveur complet du tableau de bord, appels à l'API compris : 0,3 à 0,85 s (seuil de l'API : 800 ms par appel). axe : aucune violation WCAG 2.1 AA sur le site, la connexion, l'inscription et l'investisseur, à 1280 et 375 px.

- **Reporté au lot 7** : apostrophes droites et sigles seuls (EIES, RCCM) dans les libellés du catalogue (données de l'API).

### Lot 7 — Point d'étape (30/11/2026, fin de fenêtre) — à lire pour reprendre

Consignes du porteur (29/11) : partie A (finitions de la recette du lot 6-ter), puis partie B (catalogue et circuits du décret D/2014/012). Plan en piles de 3 PR au plus.

| PR | Branche | Contenu | État |
|---|---|---|---|
| #135 | `fix/7-finitions-ecrans` | constats 1, 2, 4 à 10 de la recette, typographie T3 avec test, brouillon, file, bandeau des retards, 404 du site | **fusionnée** |
| #136 | `tech/7-traductions-mesures` | traductions par page (≈ 30 Ko au lieu de 117 Ko sur le tableau de bord), `MesuresApiTest` (`pnpm api:mesures`, ≈ 48 000 dossiers), leçon L-17, captures sous Windows | **fusionnée** |
| #137 | `fix/7-signataire-profil-pdf` | badge « À signer » ; profil de l'investisseur (page Keycloak « Mes informations », e-mail en lecture seule, recopie par l'API) ; graphiques du tableau de bord dessinés sur le serveur (Lighthouse mobile 78 → 90) ; PDF de pilotage (barres verticales, encaissements, annexe, `rapport-pilotage-[période].pdf`) | **fusionnée** |
| #138 | `perf/7-volume` | délais tenus par dossier (V43), JIT coupé, indicateurs en un parcours, recherche par source, journal compté une fois ; `MesuresApiTest` en CI (tableau ci-dessous) | **fusionnée** |
| #139 | `fix/7-site-public` (A4) | en-tête compact ; accueil : grande recherche (catalogue filtré, `ChampRecherche` grand du socle) et accès rapides ; catalogue cherchable (`?q=`) ; pied en colonnes Services, Le portail, Professionnels, Contact ; « Créer un compte investisseur » ouvre l’inscription Keycloak (`prompt=create`) ; page « Accessibilité : partiellement conforme » ; « Scanner le QR » (détecteur du navigateur, sans dépendance) | **fusionnée** |

**Mesures du 30/11 (avant correctif)** — Lighthouse, builds de production : tout à 100 sauf tableau de bord du Ministre, ordinateur 97, mobile 78 (cause : Recharts et hydratation, corrigé dans #137 : mobile 90). Seuil de 800 ms sur 51 729 dossiers (`pnpm api:mesures`) : conformes = catalogue, fiche, frise, compteur « À traiter », listes de l'agent et de l'investisseur, paiements, journal et indicateurs des encaissements, évolution mensuelle. **Hors seuil** : file « À traiter » triée par échéance 3,9 s ; vues 3,6 s ; retards de mon service 13 s ; indicateurs du Ministre (année) 151 s ; recherche par numéro 2,0 s et par document 4,0 s (seuil 300 ms).

**Correctif de performance** (`perf/7-volume`, décisions dans `docs/02` §6) — causes et remèdes :
- délai recalculé pour chaque dossier à chaque appel (`fn_jours_traitement` et voisines) → état du délai tenu par trigger dans `delai_demande` (V43), avec les mêmes fonctions ; reprise par `fn_recalculer_delais()` ; test d'équivalence au calcul de référence aujourd'hui et à J+1, 7, 30, 90 (`DelaisTest`) ;
- compilation JIT de PostgreSQL (jusqu'à 4 s pour 20 ms d'exécution) → coupée pour l'API ;
- `fn_avis_requis` relisait la demande à chaque ligne → expression corrélée équivalente ;
- indicateurs : 13 parcours des dossiers → un seul (comptages filtrés par document), « traités par moi » par ensemble indexé (`ix_historique_auteur`) ;
- recherche : normalisation sur la concaténation de chaque ligne → chaque source cherchée à part (numéro en `ILIKE`, document, demandeur et organisation dans leurs tables) ; pas d'index trigramme, inutile avec ces sous-requêtes ;
- journal des encaissements compté deux fois → une seule.

| Appel (51 729 dossiers) | Avant (max, 30/11) | Après (médiane / 95e centile / max) | Seuil |
|---|---:|---:|---:|
| File « À traiter » triée par échéance | 3,9 s | 66 / 79 / 85 ms | 800 ms |
| Vues exclusives | 3,6 s | 148 / 157 / 163 ms | 800 ms |
| Dossiers en retard de mon service | 13 s | 166 / 197 / 259 ms | 800 ms |
| Indicateurs du Ministre (année) | 151 s | 458 / 494 / 558 ms | 800 ms |
| Recherche par numéro | 2,0 s | 127 / 177 / 177 ms | 300 ms |
| Recherche par document | 4,0 s | 130 / 143 / 147 ms | 300 ms |
| Liste des paiements · journal des encaissements | conformes | 394 / 415 / 499 · 359 / 391 / 433 ms | 800 ms |

Les 16 appels mesurés sont sous leurs seuils (rapport complet : `pnpm api:mesures`, job CI « Mesures de performance »). Point de vigilance : la RLS fausse les estimations du planificateur (0,5 % des lignes estimées) ; les listes de paiements, autour de 400 ms, sont les plus proches du seuil quand le volume grandira.

**Profil de l'investisseur** : réglé dans #137 (action Update Profile active ; le premier essai échouait faute de PKCE dans l'adresse de test).

**Partie B** : questions Q2 à Q11 réglées le 30/11/2026 (décisions L7 dans `docs/01` §3). Petites PR, dans cet ordre :

| PR | Branche | Contenu |
|---|---|---|
| B1 | `us-02.11-catalogue-decret` | sigle officiel, catégories (Titres miniers CPDM, Autorisations DNM, Explosifs civils, Autres services du Ministère), service de registre, valeurs provisoires, 16 fiches du décret, signataires (« Président de la République » enregistré par la CPDM, sans compte), « Directeur national des Mines » partout, apostrophes ’ du catalogue |
| B1c | `us-02.11-retrait-pex-car` | retrait de PEX et CAR par une nouvelle version motivée ; tests du back, parcours E2E et données de démonstration sur les fiches du décret |
| B1b | `us-02.14-durees-validite` | durée de validité gouvernée (L7-Q6), date de fin du document, « expiré » à la vérification publique |
| B2 | `us-02.12-circuits-decret` | avis du Comité technique (conforme), de la Commission nationale (PEI, PESI, CM, AECP), du Service juridique (désactivable), parapheur du Secrétaire général, Conseil des ministres et décret enregistrés par la CPDM, abrogation |
| B3 | `us-02.16-delais-registres` | délais légaux et internes (L7-Q7), jours ouvrables et jours fériés, registres CPDM et DNM, récépissé, recevabilité en français, droit fixe sous 15 jours (L7-Q10) |
| C1 | `us-01.9-organisation` | organisation, dirigeants, actionnaires, mandataire ; PESI ; superficie du PR |
| C2 | `us-10.6-catalogue-public` | liste filtrable, fiche de détail (**fait**, #158 à #161), actes publiés (L7-Q9, **fait** : V63, `fn_actes_publies`, `/api/v1/actes-publies`, page `/actes-publies`) ; recette A4 : adresse jamais coupée à 360 px, titres courts des accès rapides, liens des étapes 1 et 4, pied sans bande épaisse (filet fin, petite marque tricolore) |
| C3 | `us-02.15-date-effet-demo` | date d’effet par fiche, données de démonstration refaites, notes hors V1, bilan et tableau « règle du décret → écran et test » |

**Point d’étape du 30/11/2026 (fin de fenêtre) — à lire pour reprendre.** #138 (performance) et #139 (site public, A4) fusionnées. **B1 fusionnée (#140)** (`us-02.11-catalogue-decret`) :

- Fait : V44 (sigle officiel, catégorie, service de registre, valeurs provisoires ; 12 nouvelles fiches et une nouvelle version publiée de chaque fiche existante ; « Président de la République » enregistré par la CPDM, sans compte ; « Directeur national des Mines » partout, `fn_titre_officiel` pour les documents anciens ; apostrophes ’ du catalogue) ; API, formulaire et fiche de l’administrateur (sigle et catégorie au lieu du code et du circuit, motif des versions de reprise), catalogue public par catégorie. Suite complète du back verte (534 tests), tests du front verts (application 356, site 22, socle 100), lint et types verts.
- Fait aussi (1/12) : captures relues par `relecteur-ecrans` et corrigées (sigle partout, motif sans référence interne par V45, formulaire), toutes les specs E2E vertes (24, dont le parcours du catalogue adapté aux 28 fiches).
- **B1c** (`us-02.11-retrait-pex-car`, 01/12) : V46 retire PEX et CAR (nouvelle version motivée, demandes en cours à leur terme) ; tests du back sur PEI (mêmes montants, délai et avis que PEX), PR quand le Ministre décide ou signe, AECT pour CAR ; parcours E2E sur le PR ; démonstration sur AECT et AECP ; leçon L-18 (fuseau des données de test). Suite du back verte (534).
- **#142** (`tech/7-e2e-fiables`) : relectures sans empilement (retour de paiement, cloche, compteurs, actualisation des 30 s), marque d’hydratation, parcours qui ferme ses pages ; deux séries E2E complètes vertes de suite ; leçon L-19.
- **B1b fusionnée (#143)** (`us-02.14-durees-validite`, 01/12) : V47, durée de validité gouvernée dans la fiche (vide = à confirmer ; PEI 15 ans, PESI 5 ans, PR, CM et AR à confirmer, 6 mois pour les autres), date de fin sur le document délivré et le PDF (`RegleValidite`), « Document expiré » à la vérification publique, sigle du document vérifié.

**Point d’étape du lot 7 (02/12/2026, PR A1).** A1 faite (`us-02.13-avis-acteurs-sans-compte`, à pousser) : V50 (instances consultées dans la fiche versionnée, nouvelle version motivée des fiches du décret, parapheur selon le signataire) et V51 (avis enregistrés par le service instructeur avec copie interne, parapheur du Secrétaire général, gardes de la décision) ; écrans de l’agent instructeur, du Secrétaire général, du signataire, frise de l’investisseur et formulaire de fiche. **Suivante : A2** (Conseil des ministres, décret présidentiel, notice d’enregistrement, abrogation), puis A3 (délais, jours ouvrables, registres).

- **Arrêt propre d’A1 (02/12/2026, 89 % de l’abonnement)** : deux tentatives de corrections après relecture des écrans faites (ac28462, e40fe98) ; `pnpm verifier:complet` vert sur e40fe98 (back : 553 tests, 0 échec) ; **reste** : `pnpm e2e` (non terminé), captures de la dernière correction à contrôler, puis passer la PR de brouillon à prête. A2 non commencée.
- **Reprise d’A1 (02/12/2026)** : toutes les specs E2E passées, fumée de chaque profil comprise (34 sur 34), après ajout au parcours complet des avis du Comité technique et du Service juridique et de la transmission du Secrétaire général ; contrôles front et suite du back verts (553 tests, 1 ignoré : mesures) ; captures des écrans du circuit refaites. Registre des empreintes de migrations (leçon L-22) et captures sans écart d’hydratation (L-23). Base de développement du poste : empreinte de V50 conforme au fichier, 51 migrations validées au démarrage de l’API, aucune reprise de données à faire. **Reste** : relecture des captures de la dernière correction, passage de la PR de brouillon à prête, CI.
- **Notifications aux agents (US-07.8, `us-07.8-notifications-agents`, 02/12/2026)** : constat de recette (aucune notification quand un dossier change de main) ; V52 : files « À traiter » des agents (`file_a_traiter`), passages notés dans `demande_file`, notification à l'entrée d'un dossier dans une file, calculée en fin de transaction. A2 (Conseil des ministres, décret) ajoute ses files de la même façon : le test `NotificationsAgentsTest` échoue tant qu'une file n'a pas d'événement.
- **Bilan US-07.8 (02/12/2026, corrections après relectures)** : V53 (appliquée sur aucune base avant ses tests, inscrite au registre des empreintes) complète V52 sans la modifier. (1) Signataire : après un avis conforme défavorable, « À faire : rendre une décision de rejet motivé », avec l’instance nommée (variante `rejet`, même règle que DEM-015) ; (2) « complément reçu » et « complément sans réponse » réservés aux agents qui ont le droit d’instruire ; (3) calcul des files sous verrou du dossier (`FOR NO KEY UPDATE`) : deux avis enregistrés en même temps préviennent le Secrétaire général une fois ; (4) « Le clore sans réponse rejette la demande » (comme `ServiceComplements.clore`) ; (5) le complément sans réponse prévient **le profil** de l’agent qui l’a demandé (la file « À traiter » est celle du profil : un collègue peut relancer ou clore) ; (6) un profil qui entre dans deux files au même passage (DNM, service instructeur d’une fiche qui demande aussi son avis) reçoit une seule notification qui annonce les deux actions ; (7) files et passages en lecture seule pour l’application, `fn_actualiser_files` réservée aux triggers, profils qui rendent des avis lus dans le catalogue actif ; (8) introduction et état vide de /notifications écrits pour l’agent ; (9) références insécables dans les e-mails (titre et texte) ; (10) le premier paragraphe (celui de la liste) dit l’action attendue et le motif d’un renvoi ; (11) « Décision à signer », « Document à signer et délivrer » ; (12) écran des canaux en deux groupes « Demandeurs » et « Agents » (destinataire lu dans la base) ; (13) cloches de la DNM et du géologue vérifiées dans le parcours E2E (« Avis technique attendu »). Preuves : `NotificationsAgentsTest` (dont deux avis simultanés, deux files au même passage, droits de l’application, variante de rejet), `RedacteurNotificationsTest`, `parametres.test.tsx`, `notifications.test.tsx`, `parcours-complet.spec.ts`.
- **Corrections après la seconde relecture d’US-07.8 (02/12/2026, V54)** : (1) une notification d’agent dit **« Traité »** dès que le dossier a quitté la file annoncée (`fn_actions_restantes`, d’après `demande_file`) ; un retour dans la file ne réactive pas l’ancienne notification, la nouvelle porte l’action ; à deux actions, seule celle qui reste est dite ; l’e-mail ne change pas (leçon L-25) ; (2) la liste nomme le dossier : sigle, document et demandeur (si l’agent peut voir le dossier, RLS) ; (3) écran des canaux : une seule légende en tête, colonnes de même largeur dans les deux tableaux, événements des agents dans l’ordre du circuit (`notification_evenement.ordre`), libellés alignés sur les titres reçus ; jours datés (« Aujourd’hui · JJ/MM/AAAA »), point médian collé au numéro ; « rendre votre décision : favorable, ou rejet motivé » ; « copie jointe » (décision L7) ; **complément reçu** : l’agent qui l’a demandé reçoit une seule notification qui annonce aussi les files où le dossier entre pour son profil. Parcours E2E : renvoi du Secrétaire général avec motif, lu par le service instructeur, nouvelle présentation.
- **Corrections après la troisième relecture d’US-07.8 (02/12/2026, sans migration)** : (1) écran des canaux lisible à 375 et 320 px (colonnes de cases à 44 px sur mobile, leçon L-26, protection `catalogue.spec.ts`) ; (2) l’état vide de /notifications propose « Voir les dossiers à traiter » à un agent qui a une file (S2) ; (3) « À faire » ressort (marine, demi-gras) face à « Traité », qui s’efface : `NotificationDto.etatAction` (`a-faire`, `traite`, absent pour le demandeur), d’après `fn_actions_restantes` ; (4) « Traité : cette action n’est plus attendue de vous. » ; (5) le point médian des titres reste collé aux deux mots qui l’entourent : une ligne ne commence ni ne finit par « · » ; (6) capture du dossier renvoyé prise une fois l’écran chargé. Preuves : `notifications.test.tsx`, `parametres.test.tsx`, `NotificationsAgentsTest`, `RedacteurNotificationsTest`, `parcours-complet.spec.ts`, `catalogue.spec.ts`.
- **Petites améliorations d’US-07.8 à proposer au porteur (non faites)** : (a) ~~marquer lues d’office les notifications devenues « Traité »~~ (sans objet depuis le 09/12/2026 : la cloche ne compte que les actions à faire) ; (b) titre « Dossier présenté de nouveau » pour un dossier revenu au parapheur après un renvoi, plutôt que « Dossier au parapheur » ; (c) société du demandeur dans la ligne du dossier, à côté de son nom ; (d) « le Directeur » des libellés des remboursements (« Remboursement validé par le Directeur… », « Remboursement refusé par le Directeur ») : à aligner sur le libellé exact du profil.
- **Dernière passe d’US-07.8 (02/12/2026, sans migration)** : (1) la pastille Next « 1 Issue » sur /parametres venait de la capture ajoutée par la PR, prise sans `caret: "initial"` : Playwright écrivait `caret-color` avant la fin de l’hydratation, React signalait un écart avec le HTML du serveur (L-23) ; absente de `main` (la capture n’y existait pas) ; corrigée en 3d7ef7c et protégée par `captures.test.mjs` et par le contrôle « console sans erreur » de `catalogue.spec.ts` ; (2) à 320 px, aucun mot coupé sur l’écran des canaux (« Remboursement ») : sur téléphone, chaque ligne passe en grille (libellé sur toute la largeur, puis les trois cases), indépendante de la police ; `catalogue.spec.ts` (L-26) contrôle aussi un texte élargi de 15 % et nomme l’élément fautif (la CI Linux faisait déborder « Espace » d’une colonne de 44 px) ; (3) dossier renvoyé : la carte « Action attendue » donne la consigne une seule fois ; le bloc « Présenter de nouveau » ne la répète que s’il est seul (`avecExplication`, `circuit-instances.test.tsx`).
- **Points ouverts d’US-07.8 (relecture de conformité)** : (c) **renvoi du Secrétaire général sur une fiche avec visa mais sans aucune instance consultée** : la file de retour du service instructeur (`avis-instances`) exige des instances, côté base (`fn_files_demande`) comme côté écrans (`DemandeRepository.condition`, bloc « Présenter de nouveau ») ; le dossier renvoyé n’est alors dans aucune file. La correction touche la règle « À traiter » et l’écran du dossier, pas seulement la notification : **à traiter en US-02.12**, avec un test du renvoi sur une telle fiche ; le cas ne se produit que si l’administrateur retire toutes les instances d’une fiche signée par le Ministre (le Service juridique y est activé par défaut). (d) **profil requis par la fiche du dépôt mais absent du catalogue actif** (fiche retirée depuis) : le profil n’est plus compté parmi ceux qui rendent des avis, donc il peut recevoir les dossiers à examiner s’il a le droit d’instruire ; même règle que `ServiceDemandes.groupesDe`, gardée telle quelle pour que la cloche et « À traiter » disent la même chose ; à revoir avec la PR des libellés de la version gardée par la demande.
- **Hors de la règle « passage de main », à proposer au porteur (non faits)** : (a) **remboursement à décider** : le Directeur n’est pas prévenu quand le Responsable fiscal lui propose un remboursement (US-04.18) ; (b) **écarts fiscaux** : le Responsable fiscal n’est pas prévenu quand un écart est à vérifier (V31) ; (c) **signalements au signataire** : le signataire d’un document signalé par la vérification anti-fraude (US-06.8) n’est pas prévenu. Chacun serait un événement d’agent de plus (application et e-mail, sans SMS), sur le même modèle.
- **À traiter dans la PR des données de démonstration (`us-02.15-date-effet-demo`)** : sur le poste, DEM-2026-000013 à 016 (dossiers d’essai anciens, absents d’une base neuve et de `db/demo/`) s’affichent « PEX » dans les files. Cause : les listes lisent les libellés dans le catalogue des seules fiches actives et reprennent le code quand la fiche est retirée ; le cas se produirait aussi pour une demande réelle en cours sur une fiche retirée. Correction à prévoir : libellé de la version gardée par la demande (API puis écrans), sans réécrire les dossiers déposés.

**Point d’étape du 02/12/2026 (changement de compte) — à lire pour reprendre.** Toutes les PR du lot 7 jusqu’à #143 sont **fusionnées** ; aucune PR ouverte ; CI et E2E de `main` vertes sur le commit de fusion `c183fc0`.

- **Erreur vue sur #143** : la CI du back a échoué alors que la suite passait au poste. Cause : `TarifsTest` publiait une version de la fiche AEX avec l’ancien signataire « Directeur général » ; en CI, `CatalogueTest` s’exécutait après lui et lisait cette version (au poste, avant). Corrigé par ffe77ca avant la fusion : **V48** retire « Directeur général » et « Directeur national » de la liste proposée à l’administrateur (gardés pour l’historique) et un trigger refuse une nouvelle version qui les porte (R10) ; `FichesDocumentsTest` restaure la version en vigueur au début du test et échoue si la restauration échoue. Suite du back : 539 tests, 0 échec, verte dans l’ordre alphabétique et dans l’ordre inverse. Leçon L-20 de `docs/09`.
- **Décisions depuis le dernier point** (journal `docs/02` §6) : durée de validité gouvernée, vide = « à confirmer », date de fin calculée en Java par une seule règle (01/12) ; V48, intitulés de signataire retirés de la saisie (01/12) ; prochaine PR : numérotation des documents par sigle, avant B2.
- **Pièges** : un test qui publie une version du catalogue modifie l’état partagé de la base de test, et il doit la restaurer (L-20) ; dates des tests à l’heure de Conakry (L-18) ; specs E2E sous charge : attendre l’hydratation, ne jamais se contenter d’une relance (L-19) ; ne pas lancer `./mvnw -pl api verify` pendant `pnpm infra:up`.
- **Numérotation par sigle** (`us-02.11-numerotation-sigle`, 02/12) : V49, nouveaux documents numérotés `<SIGLE>-AAAA-NNNN` selon la version gardée par la demande, documents déjà délivrés inchangés ; `DEM`, `PAY`, `REC`, `RMB` refusés comme sigles ; références à sigle d’une lettre (`AEXP-A-…`) insécables.
- **Reste, dans l’ordre** : B2 `us-02.12-circuits-decret`, B3 `us-02.16-delais-registres`, C1, C2, C3 (tableau ci-dessus) ; puis recette du porteur.
- Sur le poste : relancer Docker Desktop, se placer sur `main` à jour, redémarrer l’API (V47 et V48 s’appliquent au démarrage) ; `pnpm api:client` n’est pas nécessaire (client versionné).

### Lot 7 — Bilan de clôture (C3c, 05/12/2026)

Le lot 7 (catalogue réel du Ministère, décret D/2014/012) est **codé de bout en bout** ; il reste la recette du porteur (A2 : circuits du décret, #154 ; A3 : délais internes, registres, récépissé, #155). Le tableau « règle du décret → écran et test » est dans `docs/10-regles-du-decret.md`.

- **Livré en dernier** : actes publiés (C2, V63, #162) ; date d'effet par fiche (C3a, V64, #163) ; libellé de la fiche du dépôt quand la fiche est retirée (C3b, #164).
- **Hors V1, à proposer au porteur (non faits)** : (1) trois notifications absentes : le Directeur n'est pas prévenu d'un remboursement à décider, le Responsable fiscal d'un écart à vérifier, le signataire d'un signalement de la vérification publique ; (2) séparation des tâches sur les remboursements ; (3) une version programmée ne s'annule pas (on propose une version qui la remplace) ; (4) L7-Q13 : story en attente de la confirmation du responsable du cahier des charges ; (5) durées de validité du PR, du CM et de l'AR « à confirmer » (pages 11 à 56 du décret manquantes) ; (6) délai interne de la CPDM : droit attribué à un agent désigné, valeur provisoire à confirmer ; (7) référence du texte obligatoire pour un délai légal : sans test ni contrôle (seule la source des jours fériés est contrôlée) ; (8) petites améliorations des notifications d'agents (a) à (d), plus haut.
- **Dette technique** : `@Validated` posé sur la classe de sept contrôleurs (administration, registres, instances du circuit, titre présidentiel, écarts, paiement, reçu) : un paramètre invalide y donne une erreur 500 au lieu de 400 ; retiré seulement d'`ActesPublicsController`.
- **Données de démonstration** : rien à refaire dans `db/demo/` ; DEM-2026-000013 à 016 n'existent que sur le poste et s'affichent désormais avec le libellé de leur fiche.

### Sprint A à E — Bilan (06/12/2026)

- **PR** : #167 et #168 (main), #169 double authentification par code e-mail (US-01.8), #170 et #171 (fusionnées), #172 charte du catalogue (base #169). Aucune migration nouvelle.
- **#172** : export CSV/PDF du catalogue, date d'effet saisie JJ/MM/AAAA, texte saisi sans champ anglais marqué (FR), pagination mobile, cibles tactiles de 44 px contrôlées à 375 px. Six relectures d'écrans, CI verte.
- **Leçons** : L-33 (récidive), L-37 (hook sans « use client »), L-38 (`TexteSaisi`), L-39 (fumée jamais lancée en local) dans `docs/09`.
- **Reste** : voir `docs/08`.

### Lot 7 — Catalogue réel du Ministère

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-02.15 | En tant qu'administrateur, je donne à une fiche du catalogue sa propre date d'effet (reporté du lot 5) | 5 | M |
| US-02.14 | En tant qu'administrateur, je fixe la durée de validité de chaque document | 5 | M |
| US-02.11 | En tant qu'administrateur, le catalogue reflète les titres et autorisations réels du Ministère | 8 | M |
| US-02.12 | En tant qu'agent du guichet unique (CPDM), j'enregistre la délibération du Conseil des ministres, puis le décret présidentiel, je délivre la notice d'enregistrement (copie du décret jointe) et j'enregistre le décret d'abrogation | 8 | M |
| US-02.13 | En tant qu'agent, je suis le circuit du permis de recherche : CPDM, Service juridique, Ministre | 5 | M |
| US-07.8 | En tant qu'agent, je suis prévenu dès qu'un dossier entre dans ma file « À traiter » | 3 | M |
| US-01.9 | En tant qu'investisseur personne morale, je déclare mon organisation (raison sociale, siège, capital, dirigeants, statuts, RCCM) | 5 | M |
| US-01.10 | En tant qu'investisseur, je suis prévenu quand la CPDM vérifie ou refuse mon organisation ; en tant qu'agent de la CPDM, je suis prévenu quand une organisation est déclarée ou modifiée | 3 | M |

**Critères d'acceptation**

- **US-02.15** — Fait en C3a (V64, `TarifsTest`, `catalogue.test.tsx`). Plan de `docs/08` : `version_document.date_effet` ; approbation à date future → « programmée » (un seul « à valider » ou « programmée » par fiche) ; une seule date d'effet pour la fiche et ses tarifs (`ChampDateEffet`) ; version en vigueur calculée à la lecture comme pour les workflows (US-02.8) ; états communs (`EtatVersion`).
- **US-02.14** — Décision V1-12. Durée de validité **du document délivré** dans la fiche (gouvernée : proposée, validée, date d'effet, figée au dépôt) ; valeurs initiales **6 mois** (Ministre, Directeur) et **2 ans** (Président) ; date de fin sur le document délivré ; la vérification publique affiche « expiré » après cette date.
- **US-02.11** — Décisions V1-8 et V1-14. **PE semi-industriel** et **PE industriel** séparés ; **concession minière** ; **9 autorisations explosifs et carrières**, toutes **instruites par la DNM** : importation, transport, manutention et stockage d'explosifs, carrière permanente (signées par le Ministre) ; achat d'explosifs, construction du dépôt de stockage, carte de boutefeu, carrière temporaire (signées par le Directeur national des Mines). **Nouveaux codes**, aucun code existant renommé ; pièces, délais et frais **provisoires** et paramétrables, signalés comme tels ; signataires paramétrés (D4) ; nouvelles versions de fiches validées par le Ministre ; aucune suppression (fiches remplacées retirées avec motif, leurs demandes vont à leur terme) ; libellés FR/EN ; glossaire (`docs/06`) mis à jour.
  *Lot N1 (08/12/2026, V65, `CatalogueTest`)* : délais cibles PRE 45 j, AECT 30 j, AEXP-D 20 j, AEXP-B 10 j ; pièces ajoutées aux fiches PESI, CM, ARC, AUSC, AERM, CP et AEXP-A, deux pièces de l’ARC renommées, aucune retirée. Nouvelle version publiée et motivée de chaque fiche : une demande déposée garde la fiche de son dépôt. Valeurs **provisoires**, à confirmer par le Ministère. AEXP-B (carte de boutefeu) : ses pièces actuelles sont déjà équivalentes, rien à changer. La page d’une demande déposée lit la fiche de son dépôt (`GET /demandes/{id}/fiche` : pièces, délai, signataire, avis), un brouillon la fiche en vigueur (`FicheDemandeTest`, `fiche-du-depot.test.ts`).
- **US-02.12** — ~~Décision V1-9~~ remplacée par le décret D/2014/012, la décision L7 et les réponses du porteur (02/12/2026) ; fait en A2 (V55, `TitrePresidentielTest`, `RegleTitrePresidentielTest`, `titre-presidentiel.test.tsx`). PE semi-industriel, PE industriel et concession : ~~étape « Validation par l'Assemblée nationale »~~ (l'Assemblée n'intervient pas, L7) ; après le visa du Secrétaire général, ~~délibération du **Conseil des ministres**~~ puis ~~**enregistrement du décret présidentiel** (numéro, date, copie du décret signé hors plateforme)~~, enregistrés par le **guichet unique (CPDM)** (et non par le Directeur national des Mines) ; ~~le décret vaut décision favorable ; rejet motivé seulement si le projet n'est pas adopté ou si un avis conforme est défavorable~~ ; ~~le Président n'a pas de compte~~ ; ~~le document délivré est une **notice d'enregistrement du titre** (numéro et date du décret, empreinte de sa copie, QR), scellée par le **cachet électronique de la plateforme**, jamais au nom du Président~~ ; ~~**copie du décret jointe** : le titulaire et les agents autorisés la téléchargent à côté de la notice, dans l'application (RLS, accès tracé), jamais sur la page publique ; la notice en garde l'empreinte~~ (fait en correction : V56, `GET /demandes/{id}/document/copie-decret`, `TitrePresidentielTest.conseilDesMinistresPuisDecretPuisNoticeScelleeParLaPlateformePuisAbrogation`, `titre-par-decret.test.tsx`) ; ~~aucun vocabulaire de signature pour un titre par décret (écrans, notifications)~~ (`titre-par-decret.test.tsx`, `RedacteurNotificationsTest`, L-27) ; ~~titres décidés avant V55 : la CPDM enregistre le décret, puis délivre la notice~~ (`TitrePresidentielTest.unTitreDecideAvantLeDecretEstRegulariseParLaCpdm`) ; ~~la vérification publique renvoie au décret~~ ; ~~un document présidentiel n'est jamais annulé par la plateforme : la CPDM enregistre le **décret d'abrogation** (V1-11), la notice devient « NON VALIDE » avec sa référence~~ ; ~~chaque acte notifié à la CPDM (US-07.8) et tracé~~ (fait : `TitrePresidentielTest.conseilDesMinistresPuisDecretPuisNoticeScelleeParLaPlateformePuisAbrogation`, `…projetNonAdopte…`, `NotificationsAgentsTest.laCpdmEstPrevenueDesActesPresidentielsAEnregistrer`). Point ouvert d'US-07.8 (c) ~~renvoi du SG sur une fiche sans instance~~ (fait : `NotificationsAgentsTest.unRenvoiSurUneFicheSansInstanceRevientAuServiceInstructeur`).
- **US-01.9** — Décision du porteur (29/11/2026), complète US-01.4. Après l'inscription (compte personnel, lot 6 bis), l'investisseur qui agit pour une **personne morale** la déclare : **raison sociale, siège social, capital social, dirigeants** (nom, fonction), **NIF, RCCM** (8 à 20 caractères), **statuts et extrait RCCM** en pièces jointes, **obligatoires pour tout dépôt d'une personne morale** (décision du porteur du 04/12/2026, L7-Q12 : aucun blocage pendant la saisie ; au dépôt, l'écran nomme la pièce manquante et renvoie vers « Mon organisation », comme pour une organisation non vérifiée ; un demandeur sans organisation déclarée n'est pas traité comme une personne morale, sauf PESI) ; exigences du décret D/2014/012 pour une personne morale. Pour le **permis d'exploitation semi-industriel**, la fiche du catalogue exige la **preuve d'un capital 100 % guinéen** (répartition du capital, statuts, RCCM) ; le dépôt est refusé tant qu'elle manque. L'organisation est vérifiée par le guichet unique (CPDM) avant d'être utilisée (aucune validation automatique) ; une demande garde l'organisation de son dépôt ; modifications tracées. Données fictives seulement (règle 3).
  *Front fait (04/12/2026, B1)* : « Mon organisation » (`/organisation`, investisseur : identité, capital, dirigeants, actionnaires avec part guinéenne indicative, pièces statuts / extrait RCCM / répartition du capital) ; « Organisations à vérifier » (`/organisations`, `/organisations/<id>`, réservé au profil `GUICHET` par le filtre `profils` de la navigation et du proxy) : décision motivée avec aperçu du motif. Textes FR/EN, captures 1280 et 375 px relues. Recette B1 (04/12) : pièces par le composant `SectionPieces` du socle (consulter, remplacer, retirer ; `DELETE /organisations/mon/pieces/{id}`), textes d'aide allégés, compteur du menu et bloc « à décider » du tableau de bord de la CPDM, dépôt bloqué avec la marche à suivre. Reste : notification (cloche et e-mail) de l'investisseur à la décision de la CPDM et de la CPDM à chaque déclaration — non faite, les textes disent où consulter ; liste de la CPDM sans pagination (peu d'organisations à vérifier).
- **US-01.10** — Notifications de l'organisation (suite d'US-01.9, recette de B1, 04/12/2026). Même mécanique que US-07.8 (règle en base, événement rédigé en FR et EN, e-mail en historique) : **investisseur** (application + e-mail, sans SMS) quand la CPDM vérifie ou refuse son organisation, avec le motif du refus ; **agents de la CPDM** (cloche) quand une organisation passe à « à vérifier » (déclaration, modification, pièce ajoutée ou retirée). La notification ouvre `/organisation` (investisseur) ou `/organisations/<id>` (CPDM) ; une notification d'agent se lit dans l'état réel (L-25 : « Traité » dès que l'organisation est décidée). Les textes qui renvoient aujourd'hui à « revenez sur cette page » restent vrais ; la clé qui annoncera une notification s'ajoute à la liste du test L-30 une fois l'événement livré. *Décidé (porteur, 04/12/2026, L7-Q12)* : statuts et extrait RCCM obligatoires pour tout dépôt d'une personne morale, voir US-01.9 ; les notifications de cette story s'appliquent aussi à l'ajout ou au retrait de ces pièces.
  *Fait (05/12/2026, B1b)* : V62 (événements `ORGANISATION_VERIFIEE`, `ORGANISATION_REFUSEE` pour l'investisseur, application et e-mail sans SMS ; `ORGANISATION_A_VERIFIER` pour les agents du guichet unique, cloche seulement ; déclencheur après écriture de l'organisation ; `fn_actions_restantes` : « Traité » dès que l'organisation est décidée, L-25). Le contenu porte `chemin` : le courriel et la notification ouvrent `/organisation` (investisseur) ou `/organisations/<id>` (CPDM) ; l'API expose `organisationId`. Textes FR et EN, e-mail, test SQL/HTTP avec contre-épreuve (`OrganisationTest`), test d'ouverture (`cible.test.ts`). Le texte « Vous serez prévenu de sa décision » de l'écran est ajouté à la liste du test L-30.
- **US-02.13** — ~~Décision V1-9~~ remplacée par le décret D/2014/012 et la décision L7-Q8 (02/12/2026, fait en A1 : V50, V51, `CircuitDecretTest`). Permis de recherche : ~~arrêté **préparé par le guichet unique (CPDM)**~~, ~~avis du Comité technique des titres et du **Service juridique enregistrés par la CPDM**~~ (et non par le Directeur national des Mines), ~~passage par le **Secrétaire général**~~, ~~signé par le **Ministre**~~ ; ~~chaque étape est motivée et tracée~~ ; ~~la décision reste celle du Ministre~~ (fait : `CircuitDecretTest.permisDeRecherche…`).
- **Avis des acteurs sans compte (B2, partie « avis », L7-Q8)** — ~~Comité technique des titres (avis conforme) sur toutes les fiches du décret~~ ; ~~Commission nationale des Mines pour PEI, PESI, CM, AECP~~ ; ~~Service juridique désactivable, activé par défaut pour les documents du Ministre et pour PEI, PESI, CM~~ ; ~~avis enregistré par un agent du service instructeur avec sens, date, motif et copie obligatoires, tracé~~ ; ~~parapheur du Secrétaire général bloquant pour les documents du Ministre ou du Président, « Transmettre » ou « Renvoyer » motivé~~ ; ~~écrans : fiche de la demande (agent instructeur), file et écran du Secrétaire général, frise de l’investisseur, formulaire de fiche de l’administrateur~~ (fait en A1 : `CircuitDecretTest`, `RegleCircuitInstancesTest`, `circuit-instances.test.tsx`). Reste en A2 : Conseil des ministres, décret présidentiel, notice d’enregistrement, abrogation ; en A3 : délais, jours ouvrables, registres.
- **US-07.8** — Constat de recette (02/12/2026) et décisions du porteur : **quand un dossier entre dans la file « À traiter » d'un profil, ce profil est prévenu**. Passages couverts : dossier à examiner, frais payés (guichet) ; avis technique attendu (DNM, Géologue, Inspection selon la fiche) ; avis des instances à enregistrer (service instructeur CPDM ou DNM) ; dossier au parapheur, tous les avis enregistrés (Secrétaire général) ; dossier transmis par le SG, ou décision attendue sans parapheur (signataire du catalogue) ; renvoi par le SG avec son motif (service instructeur) ; document à signer, droits payés (signataire) ; complément reçu (agent qui l'a demandé, s'il a toujours le droit d'instruire) ; complément sans réponse dans le délai (profil de l'agent qui l'a demandé, tâche horaire). Destinataires : agents **actifs** du profil qui ont le droit de la file, **jamais l'auteur** de l'action ; **une seule notification par passage et par agent** (avis rendus un à un : une seule, au dernier). Canaux par défaut : **application et e-mail, sans SMS**, réglables sur l'écran des canaux. Contenu : numéro, sigle officiel et document, ce qui est attendu, motif d'un renvoi ; FR/EN selon l'utilisateur ; lien « Ouvrir le dossier ». Le demandeur ne reçoit rien de plus ; la RLS réserve chaque notification à son destinataire ; l'outbox existante les envoie. **Plus tard** : récapitulatif quotidien. Deux files au même passage pour un même profil : **une notification** qui annonce les deux actions. Fait : V52, V53, `NotificationsAgentsTest` (dont le garde-fou « chaque file a son événement »), `RedacteurNotificationsTest`, parcours E2E (cloche du Secrétaire général et du Ministre).
  *Lot N1 (09/12/2026, V66, documents du responsable du 30/11/2026)* : hors files « À traiter », des agents sont désignés par un **droit ou un profil paramétré** (`notification_abonne`, aucun identifiant dans le code) : le **Responsable fiscal** (droit ENCAISSER) est prévenu de **chaque passage d'un paiement à « à vérifier »**, par tout chemin (relevé, TrésorPay, reprise), en application et par e-mail, sans SMS ; la notification ouvre « À vérifier », cite le montant reçu quand il est connu et n'annonce que les décisions possibles (`RegleEcarts` : montant supérieur, valider ou rejeter ; inférieur, complément ou rejet ; aucun montant confirmé ou complément insuffisant, rejet seul), « À faire » tant que le paiement attend sa décision, puis « Traité » ; le payeur garde son message. Le **Ministre** (profil) est **informé de chaque dépôt**, dans l'application seulement, sans action attendue. Jamais l'auteur de l'action, une notification par passage. **US-07.2** : SMS (simulé) activé par défaut au dépôt, au paiement confirmé, à la décision favorable et au rejet ; un réglage du SMS déjà fait par l'administrateur sur l'un d'eux (journal d'audit) est respecté par la migration. Fait : `NotificationsAgentsTest` (`leResponsableFiscalEstPrevenu…`, `laNotificationFiscaleNAnnonceQueLesDecisionsPossibles`, `leMinistreEstInforme…`, `lesCanauxParDefautDuLotN1`), `RedacteurNotificationsTest`, `cible.test.ts`, parcours E2E (3 SMS citant la demande).
  *Cloche des actions (porteur, 09/12/2026, V69)* : la pastille de la cloche **ne compte que les actions à faire**, pour tous les profils ; les notifications « pour information » restent consultables. `/notifications` a trois filtres exclusifs, « Toutes », « À faire » et « Pour information » (« À faire » + « Pour information » = « Toutes ») ; la cloche, l'en-tête et le filtre « À faire » donnent le même nombre. **Ce que la pastille compte** : une action **par dossier** chez le demandeur (mêmes dossiers que « À traiter », lus par `Demandes.actionsAttendues()`, sans dépendre d'une notification : le bouton de la liste, lui, vient de la notification la plus récente du dossier ; sans notification, la pastille compte quand même) et chez l'agent **les dossiers de « À traiter »** (somme des groupes, comme le menu, `Demandes.actionsAttendues()`, même sans notification : jeu de démonstration du Ministre) **plus une action par notification hors dossier** (paiement à vérifier, relevé, complément échu, organisation à vérifier, remboursement validé ; état réel de `fn_actions_restantes`, fonction `fn_notifications_a_faire_hors_dossier`, V70). Les lignes de `/notifications` restent celles des notifications ; l'écart (dossier à traiter sans notification) est dit en haut de la liste avec un lien vers l'écran de travail. Une ligne « Traité » n'est ni en gras ni comptée comme information non lue ; « Marquer les informations comme lues » ne touche que les informations. Chaque ligne porte un badge « À faire », « Traité » ou « Information » (couleur et texte) ; une ligne traitée n'affiche aucun texte d'attente au présent, une information n'affiche pas sa phrase « Pour information » (gardée dans l'e-mail) ; sur « Toutes », les lignes « À faire » forment un bloc en tête, avant l'historique ; le filtre des non-actions s'appelle « Traitées et informations » ; sur la vue « À faire » sans ligne mais avec des actions sans notification, l'encadré (lien vers « À traiter » ou « À vérifier ») remplace l'état vide ; le panneau de la cloche dit « Aucune action n'est attendue de vous. » en tête. Test : `laClocheDesAgentsNeCompteJamaisMoinsQueLeurATraiter` (guichet, DNM, directeur, Ministre, SG, fiscal) ; un dossier renvoyé puis présenté de nouveau a deux notifications (la première Traité). Honnêtement : le compte de l'agent n'est **pas** calculé en un seul passage (somme des groupes de « À traiter » + lecture de ses notifications hors dossier) et la pastille est **une somme de groupes** : comme le menu « À traiter », un dossier qui figurerait dans deux groupes compterait deux fois (aucun cas connu ; non dédoublonné pour rester égal au menu). `MesuresApiTest` mesure l'appel. Lire (ou tout marquer comme lu) ne retire rien de ce qui reste à faire ; une information non lue se repère (gras, point, mention dans la cloche et son panneau) sans pastille. Agents : état réel de `fn_actions_restantes`, complété par V69 pour « Remboursement validé » (ordre du Trésor à enregistrer). Demandeur : mêmes règles que « À traiter » (frais, droits, complément), plus l'organisation refusée à corriger ; une seule notification porte chaque action, la plus récente. Fait : `EvenementsNotificationsTest.laClocheNeCompteQueLesActionsAFaire…`, `OrganisationTest`, `RecetteLot6Test`, `notifications.test.tsx`.
  *Lot N1, suite (09/12/2026, V67)* : le reste de « À vérifier », qui ne fait passer aucun paiement « à vérifier », prévient aussi les agents qui encaissent (mêmes canaux, même lien, jamais l'auteur). **Relevé importé** : **un récapitulatif par relevé** avec le nombre de lignes à décider (référence inconnue, double virement ou second écart sur un paiement déjà « à vérifier », virement tardif, retour bancaire) ; les lignes au montant inférieur ou supérieur en sont exclues, déjà signalées une par une par V66 (aucun doublon) ; accord au singulier ; n'annonce que les décisions possibles (réunion de `RegleEcarts.pourLigne`, reprise en base par `fn_decisions_ligne_releve`, comparées par un test) ; « associer » seulement si un virement en cours du même montant existe à l'import, sans le promettre ; la phrase sur les montants différents signalés à part seulement si le relevé en contient ; « Traité » quand toutes ses lignes sont décidées. **Complément non rapproché à l'échéance** : une notification par échéance, écrite par la tâche horaire existante ; « non rapproché » n'affirme jamais « non reçu » : si une ligne de crédit non décidée porte sur le paiement ou ses compléments (versement « tardif », V30 inchangé en attendant la décision du porteur), elle invite à décider d'abord cette ligne, sans proposer le rejet ; sinon « vérifier les lignes de relevé, puis rejeter avec un motif ou attendre le reste » (rien d'automatique) ; « Traité » dès que le paiement est soldé, rejeté ou qu'un complément est en cours. Fait : `NotificationsAVerifierTest`, `RedacteurNotificationsTest`, `NotificationsAgentsTest.lesCanauxParDefautDuLotN1`, `cible.test.ts`.
- **Marque nationale dans l’application (porteur, 02/12/2026, après recette)** — ~~Dans l’application de gestion, la bande aux couleurs nationales est remplacée par une petite marque tricolore (environ 40 × 3 px, rouge, jaune, vert), décorative, sous « Mines et géologie », menu mobile compris ; site public, connexion, e-mails et PDF inchangés ; charte I1 réécrite~~ (fait : `MarqueNationale`, `gabarit.test.tsx`, `socle.test.ts`). **Remplacée le 05/12/2026** (#160, demande du porteur) : la marque tricolore laisse place à un petit drapeau de la Guinée à droite de « Mines et géologie » ; `MarqueNationale` supprimée, la garde « aucune bande dans l’application » reste (`socle.test.ts`, `gabarit.test.tsx`).
- **Point d'étape lot 7 (03/12/2026, arrêt à 88 % de la limite d'usage)** — #153 (marque tricolore) prête. #154 (A2, US-02.12) en brouillon : CI rouge sur Prettier (`gabarits/document.html`) et sur `CircuitDecretTest.uneDemandeDeposeeAvantLaNouvelleFicheGardeLeCircuitDeSonDepot` (409 au lieu de 200, probablement l'exigence du décret non versionnée) ; E2E verts. A3 (US-02.16) commencée, commit « wip » non vérifié : V57 et V58 écrites, back seulement, non inscrites au registre, non appliquées sur la base locale ; restent les tests, `DelaisDroitsTest`, le récépissé PDF, l'écran des registres, la recevabilité en français, les écrans, la documentation et les délais légaux et internes (L7-Q7).
- **Point d'étape lot 7 (03/12/2026, 2e arrêt)** — #154 : trois échecs de CI corrigés (12d0a6a : Prettier, test `CircuitDecretTest` dépendant de l'ordre des classes, comptages lents des titres par décret) et poussés, CI à confirmer avant « prête » ; correction fusionnée dans #155 (ec4fcc7), sans migration (V57 et V58 restent à A3, V59 libre). Le reste d'A3 est inchangé depuis le point précédent.
- **Point d'étape lot 7 (03/12/2026, 3e arrêt, essai « agent unique »)** — #154 CI verte, passée « prête ». A3 : back des droits sous 15 jours ouvrables vérifié (`DelaisDroitsTest` : jours ouvrables et fériés, échéance, rappel unique, file et notification du guichet unique, rejet motivé réservé à la CPDM après l'échéance ; contre-épreuve faite) ; `ParametresTest` corrigé (jour férié saisi sans `aConfirmer` : `JourFerieSaisiDto`) ; collision de bean de `TacheDelaisDroits` corrigée ; V59 : le rappel annonce les droits de la version du dépôt ; V57 à V59 inscrites au registre. Front commencé, non vérifié : file « Paiement dépassé », ligne « Paiement des droits » de la fiche, rejet motivé du guichet (`RejetPaiementDepasse` et son test), textes FR/EN ; client de l'API à régénérer (`openapi.json` par la suite back, puis `pnpm api:client`). Restent : récépissé PDF, écran des registres, recevabilité en français, délais internes (L7-Q7), formulaire des jours fériés, captures, docs.
- **Point d'étape lot 7 (03/12/2026, 4e arrêt, #155 poussée)** — Faits depuis le point précédent : front des droits (file, fiche, rejet motivé), formulaire de l'administrateur (délai des droits, rappel, jours fériés) et résumé lu par le Ministre, recevabilité attestée en français (API, date en base, case à cocher). `pnpm verifier:complet` vert et 35 tests E2E verts en local. V57 à V59 appliquées à la base locale : intouchables, prochaine migration V60 (réservations de B1 à B3 à décaler d'une unité). Restent pour A3 : récépissé PDF, écran des registres CPDM et DNM, délais internes (L7-Q7), captures 1280, 375 et 320 px avec relecture, documentation.
- **Point d'étape lot 7 (04/12/2026, A3, délais internes)** — #155 : registres, récépissé, recevabilité en français et droits sous 15 jours poussés et verts en local (`verifier:complet`, 35 E2E). Ajouté : V60 (droits `REGLER_DELAIS_DNM` / `REGLER_DELAIS_CPDM`, habilitation attribuée à un agent du guichet, délais internes plafonnés au délai légal), API `/api/v1/parametres/delais-internes`, écran `/delais-internes` (Directeur, agent habilité, administrateur), tests SQL, HTTP et composants avec contre-épreuves. Mineur : liste de 24 fiches longue (un tableau serait plus compact) ; les délais internes ne servent pas encore aux échéances ni aux files.
- **Intitulé officiel du Directeur (R10, reporté du lot 6 bis)** — Avec US-02.11 : titre de signataire « Directeur national » remplacé par « Directeur national des Mines » par de nouvelles versions des fiches validées par le Ministre (les documents déjà délivrés gardent leur mention) ; titre de l'agent de démonstration mis à jour dans `db/seed/01-personas.sql`.
- **Intitulé du signataire d'AEX et d'ARF (porteur, 29/11/2026)** — « Directeur général » n'est pas exact : c'est le **Directeur national des Mines**. À appliquer avec le catalogue réel (US-02.11).
- **Catalogue public (porteur, 29/11/2026)** — Liste compacte des documents avec recherche et filtres (catégorie, signataire), puis une **page de détail par document** avec le bouton « Demander ce document ».
- **Catalogue et circuits selon le décret D/2014/012 (porteur, 29/11/2026)** — Consignes à recevoir du porteur après le lot 6-ter ; rien n'est engagé avant.
- **Commun au lot 7 (porteur, 27/11/2026)** — Restructurer le catalogue selon les signataires décidés par le Ministère : **PEX, permis semi-industriel et concession signés par le Président** après validation par l'**Assemblée nationale**, avec un **arrêté préparé par la CPDM** ; le **Directeur national** enregistre l'avis du Service juridique, le vote de l'Assemblée et le décret (numéro, date, copie). **Vérifier que l'étape « Décision » de la frise suit ce circuit** (US-07.6).

### Lot 8 — Double authentification et finitions

| ID | Story | Pts | Prio |
|---|---|---|---|
| US-01.8 | En tant qu'agent, je confirme ma connexion par un code à 8 chiffres reçu par e-mail (remplace US-01.3) | 8 | M |
| US-04.13 | En tant que Responsable fiscal, je confirme mes décisions et remboursements avec des textes justes | 2 | M |
| US-04.15 | En tant que Responsable fiscal, j'importe un relevé lisible | 2 | M |
| US-04.16 | En tant que demandeur, la page « Confirmation en attente » se met à jour seule | 2 | M |
| US-04.17 | En tant que Responsable fiscal, mon journal, mon export et mon tableau de bord sont clairs | 3 | M |
| US-07.7 | En tant que destinataire, mes notifications résument l'essentiel ; les canaux disent à qui ils s'adressent | 3 | M |

**Critères d'acceptation**

- **US-01.8** — Décision V1-10. Authentificateur Keycloak (SPI) qui envoie le code par e-mail (Mailpit en dev) ; code de **8 chiffres**, valable **5 minutes**, **3 essais**, nouvel envoi possible ; obligatoire pour les **profils internes seulement** ; échecs tracés ; la page de connexion l'annonce. US-01.3 (SMS) est abandonnée. **Codée (05/12/2026) ; SPI, page, e-mail, captures et E2E à vérifier au premier démarrage de Keycloak (réinitialisation par le porteur)** : module `infra/keycloak/spi-code-email` (tests unitaires : génération, expiration, 3 essais, verrouillage, nouvel envoi, profil non concerné, repli global), flux et attributs de rôle du realm (`RealmKeycloakTest`), page `emine-code-email.ftl` et e-mail FR/EN, spec `double-authentification.spec.ts` (ignorée en CI, où `DOUBLE_AUTH_ACTIVE=false`). Activée pour Guichet, Directeur national, Ministre et Secrétaire général (périmètre du porteur : agents CPDM et signataires d'abord ; autres profils internes sur son accord). **Restent** : vérification sur le poste ; confirmation des valeurs provisoires (`docs/02` §6) ; décision sur l'administrateur technique ; étape de connexion à ajouter à `docs/11` (sur la branche du parcours de démonstration) ; réinitialisation de Keycloak sur le poste (`docs/08`).
- **US-04.13** — ~~Aperçu du motif avant confirmation de toute décision~~ (fait au lot 6 : `ChampMotif`, prop `apercu`) ; confirmation du remboursement : « sera validé » (et non « est validé ») ; « Bénéficiaire » accentué ; bouton **copier le montant** (`BoutonCopier`).
- **US-04.15** — ~~Lignes du relevé numérotées à partir de 1~~ (fait au lot 6) ; le nom du fichier n'apparaît **qu'une fois** à l'import ; le relevé d'exemple contient un cas de **montant inférieur**.
- **US-04.16** — « Confirmation en attente » interroge l'API à intervalle court et passe seule au reçu dès la confirmation, sans recharger la page ; l'interrogation s'arrête à la confirmation ou en quittant la page.
- **US-04.17** — Le journal mentionne les **remboursements de paiements rejetés** (ligne distincte, **hors recettes**, solde inchangé) ; l'export CSV a des **libellés en clair** (aucun code technique) et la **période dans le nom du fichier** ; la carte « Recettes du mois » sort de « Ce que vous avez à faire » ; ~~la cloche des notifications s'affiche pour le Responsable fiscal~~ (fait au lot 6, V38).
- **US-07.7** — Chaque notification porte un **résumé** (motif, montant, référence de l'ordre du Trésor selon l'événement), FR/EN, dans l'application, l'e-mail et le SMS ; l'écran des canaux a une colonne **« Destinataire »** ; **SMS activé** par défaut pour « Document révoqué » (nouvelle migration, tracée).

- **Recette du lot 6, restes (porteur, 27/11/2026)** — couverts par US-04.13, US-04.15, US-04.16, US-04.17, US-07.7 et US-01.8 ci-dessus : copier le montant, « sera validé », mise à jour automatique de « Confirmation en attente », nom du fichier du relevé une seule fois, relevé d'exemple avec un montant inférieur, « Bénéficiaire » accentué ; notifications avec un résumé ; remboursements hors recettes dans le journal, CSV en clair avec la période dans le nom, carte « Recettes du mois » hors des tâches ; colonne « Destinataire » ; SMS pour « Document révoqué » ; double authentification des profils internes (code de 8 chiffres par e-mail, 5 minutes, 3 essais).

**Questions réglées le 27/11/2026** (V1-9 à V1-14) : profils qui enregistrent les étapes des acteurs sans compte, nouveaux codes, durée de validité du document délivré, profils de la double authentification, document présidentiel. **Restent à obtenir du Ministère** : critère semi-industriel / industriel, pièces, délais, frais et gabarits des nouveaux actes (valeurs provisoires d'ici là).


### Lot N1 — Bilan (08-09/12/2026)

Conformité aux documents du 30/11/2026 : délais cibles, pièces à joindre, notifications.

| PR | Contenu | Migration | État |
|---|---|---|---|
| #174 | US-02.11 : délais cibles (PRE 45 j, ACT 30 j, EXD 20 j, EXB 10 j) et pièces de 11 fiches ; fiche du dépôt lue par la demande | V65 | fusionnée |
| #175, #176 | US-07.8 : paiement à vérifier, nouvelle demande au Ministre, SMS au demandeur ; écrans | V66 | fusionnées |
| #177 | US-07.8 : relevé à décider et complément échu signalés au Responsable fiscal | V67 | fusionnée |
| #178 | US-04.12 : complément viré avec la référence initiale rattaché par le Responsable fiscal ; verrous, remboursement sans doublon | V68 | fusionnée |
| #179 | US-07.8 : la cloche ne compte que les actions à faire ; filtres Toutes / À faire / Traitées | V69, V70 | fusionnée |
| #180 | Dépendances : alertes cross-spawn et minimatch | — | fusionnée |
| #183 | Corrections issues de la recette du lot N1 (relevés, À vérifier, paiements, brouillon) | — | fusionnée |
| #186 | Finitions d'écrans de la recette N1 (/a-verifier, détail de paiement, nouvelle demande, guichet, tableau de bord du Ministre) ; traductions du composant client « Répartition par document » | — | fusionnée |
| US-07.9 | Virement déclaré : le Responsable fiscal est prévenu sans attendre (notification groupée, compteur tenu à jour, « Traité » quand plus rien n'attend) ; carte « Virements à rapprocher » du tableau de bord | V71 | fait (fusionnée #184, recette du 10/12/2026) |

**US-07.9, critères** : dès qu'un virement passe « en attente » (déclaré), chaque agent qui encaisse reçoit **une seule** notification ouverte (application et e-mail, sans SMS, réglable sur l'écran des canaux), dont le compteur suit chaque déclaration, rapprochement, rejet ou expiration ; jamais l'auteur de l'action ; elle dit « Traité » et se referme quand plus aucun virement n'attend, une nouvelle déclaration en ouvre une autre ; le rapprochement d'un relevé (« en attente » puis « payé » dans la même transaction) n'annonce rien ; lien vers l'import du relevé. Carte « Virements à rapprocher » (nombre, ancienneté du plus ancien depuis sa déclaration) sur le tableau de bord du Responsable fiscal ; le bandeau de « À vérifier » reste. Pas de signal de retard à 24 h (décision du porteur, 09/12/2026). Preuves : `VirementsARapprocherTest`, `journal.test.tsx`, `cible.test.ts`.

Non fait et questions : `docs/08`. Choix pris seul : règle « jamais notifier l'auteur » maintenue ; SMS du demandeur activé sans écraser les réglages de l'administrateur.
