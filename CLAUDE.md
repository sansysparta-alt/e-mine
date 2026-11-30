# CLAUDE.md — e-mine (MINE-GUINÉE 360°)

Plateforme du Ministère des Mines et de la Géologie de Guinée : un **site public** (9 menus) et une **application de gestion** (17 profils, 13 modules) sur **une seule base PostgreSQL**. Cœur : le module **E-DEMANDES** — demander en ligne l'un des 15 documents du Ministère, payer (TrésorPay ou virement), suivre, recevoir un PDF signé avec QR vérifiable publiquement.

Langue du projet : **français** (documents, interface, commits, échanges). Interface bilingue FR/EN.

## État du projet

- **Où on en est** : `docs/08-reprise.md` (PR à fusionner, étapes sur le poste, points ouverts), tenu à jour par la skill `fin-de-sprint`.
- Dernier sprint : **lot 6-ter terminé** (charte et finitions : #129 → #131 puis #132 → #134 à fusionner dans cet ordre, bilan `docs/03` §10) ; ensuite le lot 7 sur accord du porteur (consignes du décret D/2014/012). Périmètre V1 : `docs/07` §9 ; décisions V1 du porteur : `docs/01` §3. Pour une story de la V1, sa version allégée dans `docs/07` fait foi.
- Dépôt public `https://github.com/sansysparta-alt/e-mine`. Sprint lancé par **`/sprint <id>`** (skill `sprint`). Permissions : `.claude/settings.json` (commit, push de branche et PR autorisés ; fusion et suppressions sur accord ; push sur `main` et réécriture d'historique interdits).
- Là où `docs/07` (§4, §5) parle de `/clear` par story, de worktrees créés par le porteur ou de fusion en fin de journée, **la méthode de ce fichier prévaut**.

## Documents de référence

| Fichier | Contenu |
|---|---|
| `docs/01-analyse-cahier-des-charges.md` | Périmètre, exigences chiffrées, incohérences, décisions D1–D5 |
| `docs/02-stack-technique.md` | Stack et justifications, décisions D6–D10 |
| `docs/03-product-backlog.md` | Epics, stories `US-xx.y`, critères d'acceptation |
| `docs/04-plan-des-sprints.md` | Sprints, DoR, **DoD**, jalons |
| `docs/05-prerequis-avant-de-coder.md` | GitHub, fichiers interdits, `.env.example`, ports, hooks (§9) |
| `docs/06-glossaire.md` | Sigles métier (CPDM, DNM, BNE, ITIE…) et codes des 15 documents |
| **`docs/07-plan-v1-une-semaine.md`** | **Priorité** : périmètre V1, jours 1 à 5, worktrees, DoD allégée |
| `docs/08-reprise.md` | État réel : PR à fusionner, étapes sur le poste après fusion, points ouverts |
| `docs/09-lecons-recette.md` | Familles d'erreurs vues en recette et leur protection (test, lint, relecture) : à compléter à chaque recette |
| `docs/adr/` | Décisions d'architecture (à créer, liste dans `docs/05` §6) |
| `_client/` | Originaux du Ministère (2 `.pptx`, 2 `.sql`) — **exclus de Git, lecture seule** |

`_client/` : ne jamais modifier, renommer, déplacer ni versionner. Le schéma est copié en `api/src/main/resources/db/migration/V1__schema_initial.sql` au Sprint 0 ; on adapte **cette copie** (US-00.2), jamais l'original.

## Décisions à respecter (demander avant de les remettre en cause)

- **D1** Le schéma fourni est la base du socle et d'E-DEMANDES ; les autres modules ajoutent leurs tables lot par lot.
- **D2** Les **profils** (16 du cahier, 17 depuis le lot 6-bis : Ministre et Secrétaire général séparés, `docs/02` §6) et les **libellés de documents de l'application** font foi (pas ceux du site).
- **D3** Numéros `DEM-AAAA-NNNNNN`, `PAY-AAAA-NNNNNN`, `REC-AAAA-NNNNNN`.
- **D4** Le signataire de chaque document est **paramétré dans le catalogue**, jamais codé en dur.
- **D5** ArcGIS, TrésorPay, HSM et SMS sont **simulés** derrière des ports remplaçables.
- **Gouvernance** : fiches du catalogue, tarifs, workflows et règle des délais sont **proposés par l'administrateur, validés par le Ministre, appliqués à leur date d'effet** ; une demande garde les versions de son dépôt ; tout est tracé. Seuls les canaux de notification se règlent immédiatement.
- **D6** Stack ci-dessous · **D7** Dépôt **public** : aucun secret, aucune vraie donnée · **D8** Keycloak gère les comptes (`utilisateur.keycloak_id`) · **D9** Docker + MinIO par défaut · **D10** Scrum, sprints d'une semaine.

## Stack (détail et justifications : `docs/02`)

| Couche | Technologie |
|---|---|
| Back-end | Java 25, Spring Boot 4, Spring Modulith, **jOOQ (pas de JPA)**, Flyway, springdoc-openapi, db-scheduler + outbox, Maven (`mvnw`) |
| Base | PostgreSQL 16, schéma `emine`, RLS, triggers ; PostGIS seulement dans le simulateur cadastre |
| Front-end | Next.js (App Router), TypeScript, pnpm + Turborepo, Tailwind + shadcn/ui, next-intl, TanStack Query, React Hook Form + Zod, orval, `@arcgis/core`, Recharts, Serwist, pdf.js (lecteur PDF du socle) ; BFF : openid-client, iron-session |
| Auth | Keycloak (OIDC, SAML 2.0 vers ArcGIS, 2FA SMS par SPI) |
| Documents | Thymeleaf → OpenHTMLtoPDF (PDF/A), ZXing, EU DSS (PAdES), SoftHSM2 / PKCS#11, MinIO (Object Lock), ClamAV |
| Qualité | Prettier, ESLint, Spotless (google-java-format), JUnit 5, Testcontainers, ArchUnit, JaCoCo, Vitest, Playwright, axe-core, Lighthouse CI, k6, ZAP, Trivy, CodeQL, Gitleaks |
| Exploitation | Docker Compose, OpenTelemetry, Prometheus, Grafana, Loki, pgBackRest, OpenBao |

N'ajoute **aucune dépendance hors de cette liste sans demander**.

## Organisation du code (cible)

```
/            CLAUDE.md · README.md · .env.example · compose.yaml · package.json · pom.xml
_client/     originaux du Ministère (hors Git)       docs/   planification, adr/
db/bootstrap/  rôles, base, extensions (hors Flyway)
api/         Spring Boot — gn.gov.mines.emine.{shared, auth, admin, audit, catalogue, demande,
             paiement, instruction, delivrance, cadastre, notification}
             + src/main/resources/db/migration/ (V1__schema_initial.sql, V2__…)
apps/web/    site public (SSR/SSG)          apps/app/   application de gestion (BFF)
packages/ui/ design system « Bleu Souverain »   packages/api-client/  généré, ne pas éditer
simulateurs/{tresorpay,cadastre,sms}/       infra/{keycloak,softhsm,minio,observabilite}/
tests/{e2e,perf}/
```

Module Java = `api/` (REST, DTO) · `application/` (cas d'usage, transactions) · `domaine/` (règles, ports) · `infrastructure/` (jOOQ, adaptateurs). Un module n'utilise que l'API publique d'un autre (`ApplicationModules.verify()`).

## Commandes

```bash
pnpm infra:up / infra:down   # Docker Compose : PostgreSQL, Keycloak, MinIO, Mailpit (limites mémoire, ~4 Go Docker)
                             # Mailpit http://localhost:8025 : e-mails et SMS simulés (<numéro>@sms.test)
pnpm dev                     # API (8080) + web (3000) + app (3001) + simulateur TrésorPay (8090) via Turborepo
pnpm db:seed                 # personas de démo (après le 1er démarrage de l'API) · pnpm infra:keycloak:reset
pnpm signature:certificat    # certificat PKCS#12 de démonstration (infra/signature/, exclu de Git)
pnpm db:codegen              # jOOQ forcé (Testcontainers : infra ARRÊTÉE) · pnpm api:client (orval)
pnpm lint && pnpm typecheck && pnpm test && pnpm format:check
pnpm verifier:complet        # lint, types, tests front, format, back complet (pnpm dev arrêté) ; puis pnpm e2e
pnpm e2e:fumee               # chaque écran de chaque profil s'ouvre sans erreur, 375 px compris (services démarrés)
pnpm recette:captures -- --chemins=/remboursements -g FISCAL   # captures 1280 et 375 px → tests/e2e/captures/
./mvnw -pl api verify        # mvnw.cmd sous Windows ; ne pas lancer en même temps que infra:up
./mvnw -pl simulateurs/tresorpay verify   # simulateur TrésorPay (contrat : docs/contrats/tresorpay.md)
```

Poste de dev sous **Windows 11** : scripts multiplateformes (scripts `package.json`, pas de `make` ni de Bash obligatoire). API sur l'hôte : `SIGNATURE_MODE=pkcs12` ; SoftHSM2 tourne dans l'image Docker de l'API et en CI. Ports : `docs/05` §5.

## Conventions

- **Nommage** : termes métier en français sans accents, alignés sur la base (`demande`, `paiement`, `titre`, `avisDecision`) ; termes techniques en anglais (`Controller`, `Repository`, `Gateway`). Ports : `CadastreGateway`, `PaiementGateway`, `SignatureService`, `SmsGateway`.
- **API** : `/api/v1/<ressources>` en kebab-case, JSON UTF-8, dates ISO 8601 UTC ; erreurs `ProblemDetail` `{code, message, details}` avec le catalogue AUTH, PERM, VAL, DEM, PAY, GEO, DOC, SYS (`docs/01` et `docs/03` US-00.8), messages FR/EN.
- **Montants** : dans E-DEMANDES (frais, droits, formations, attestations), **`long` en GNF entiers**, jamais `double` ni `BigDecimal`. Les **redevances multi-devises (USD/GNF)** de FISCA-MINE seront traitées au **lot 5** (E13), avec leur propre modèle.
- **Dates** : `Instant` / `timestamptz` en UTC ; affichage `JJ/MM/AAAA`, heure de Conakry.
- **Numéros** générés **par la base** (`fn_next_numero` via triggers), jamais en Java.
- **Statuts** : transitions contrôlées par `transition_statut` et triggers, jamais contournées (`DEM-001`).
- **Base** : ne jamais modifier une migration fusionnée (nouvelle `V<n>__…`) ; connexion `emine_app` ; `SET LOCAL emine.user_id / emine.interne / emine.ip` à chaque transaction (posé par `TransactionManagerAvecContexte`) : **tout accès aux données se fait dans une transaction**, sinon la RLS ne montre rien ; vues sur `demande`/`paiement` en `security_invoker` ; tests SQL avec Testcontainers (jamais H2) ; pas de suppression physique (`deleted_at`) ; code jOOQ généré non modifié.
- **Tables gardées par trigger** (libellés figés, versions gouvernées) : une reprise par migration encadre son `UPDATE` de `ALTER TABLE … DISABLE TRIGGER USER` / `ENABLE TRIGGER USER` (modèle : V22, V41).
- **Noms des DTO** : uniques dans toute l'API (springdoc les fusionne par nom simple dans l'OpenAPI) ; préfixer par le domaine (`DecisionEcartDto`, `PageJournalEncaissementsDto`).
- **Écrans** (apps/app, apps/web, packages/ui, thème Keycloak, e-mails, PDF) : la **charte des écrans** ci-dessous s'applique ; **charger la skill `ecran`** avant d'écrire (socle commun, composants, revue avant la PR, tableau de relecture avant la recette). En bref : Server Components par défaut, aucun jeton dans le navigateur, chaque texte en FR et EN, composants et formats de `packages/ui`.
- **Git** : branches `us-04.3-paiement-tresorpay`, `fix/…`, `tech/…` ; Conventional Commits en français avec l'ID de story (`feat(paiement): redirection TrésorPay (US-04.3)`) ; une PR par story.

## Charte des écrans

Une seule charte pour **tout écran, existant ou nouveau** : site public, pages de connexion (Keycloak), application, e-mails et PDF. Niveau visé : celui des grandes plateformes (GOV.UK, Stripe, GitHub, Linear). Chaque règle a un code, repris dans le **tableau de relecture** livré avant chaque recette (skill `ecran`, § 6). Les règles de recette R1 à R11 et les exigences d'ergonomie E1 à E10 du porteur y sont reprises (entre parenthèses). Composants et noms de code : skill `ecran`.

**Identité (I)**
- **I1 En-tête** : « République de Guinée · Travail – Justice – Solidarité · Ministère des Mines et de la Géologie » sur une ligne (repli propre à 375 px), puis la **bande aux couleurs nationales** (rouge, jaune, vert), identique sur le site, la connexion et l'application. Aucun logo officiel (règle 3).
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
- **F2 Aide** courte sous le libellé, avec un exemple concret (« Exemple : +224 620 00 00 00 ») ; exemples de recherche de 30 caractères au plus.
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

## Règles impératives

1. **Dépôt public** : aucun secret, clé, certificat ou mot de passe réel dans le code, les tests, les commits ou les messages. Secrets dans `.env` (exclu) ; toute nouvelle variable va dans `.env.example` avec une valeur fictive.
2. **Rien de `_client/` dans Git** (ni fichier, ni copie, ni long extrait). Seule la migration issue du schéma est versionnée.
3. **Aucune vraie donnée** : noms fictifs, e-mails `.test`, `+224` fictifs, IBAN `GN00 0000 …`, géométries inventées, pas de logo officiel.
4. **Git** : branche, commit, push de la branche de story et PR sont faits par Claude (voir Méthode). **Jamais** : push sur `main`, fusion dans `main`, réécriture d'historique (`--force`, `rebase`, `reset --hard`, `--amend` sur une branche poussée), création de dépôt ou de release.
5. Toujours passer par les **ports** pour ArcGIS, TrésorPay, HSM, SMS et e-mail.
6. Respecter la **Definition of Done** (`docs/04` §4). Couverture **≥ 80 %** sur `paiement` et `cadastre`.
7. Écart au cahier des charges ou règle métier floue : voir « Quand demander » ci-dessous ; noter la décision dans le document concerné.

## Méthode de travail (sprint autonome)

**Feu vert par sprint.** Le porteur lance un sprint (`/sprint <id>`, skill `sprint`) : ce feu vert couvre **toutes ses stories**. Une conversation par sprint ; `/clear` seulement en fin de sprint. Déroulé : skill `sprint` (préparation, une seule interruption, boucle par story) ; clôture : skill `fin-de-sprint` ; écrans : skill `ecran`.

**Principes**
1. **Qualité dès le premier jet** : la recette du porteur ne doit trouver que des détails. Chaque écran suit la skill `ecran`, captures relues par le sous-agent `relecteur-ecrans` avant la PR ; chaque famille d'erreurs vue en recette reçoit une protection automatique (`docs/09-lecons-recette.md`).
2. **Cohérence avec l'existant** : réutiliser le socle ; un besoin qui n'y rentre pas fait évoluer le socle, jamais un cas à part.
3. **Vision** : une plateforme de l'État, sobre et professionnelle. Le **circuit réel du Ministère** fait foi : aucune décision administrative automatique ; chaque action tracée ; l'usager voit toujours où en est son dossier et ce qu'il doit faire.
4. **Aller au-delà de la demande** : une incohérence ou un risque, même hors périmètre, est corrigé si c'est petit, sinon proposé dans le compte rendu. Claude reste le dernier à trancher, selon les règles de l'art.
5. **Efficacité** : enchaîner sans s'arrêter, regrouper les questions en une fois ; lire des extraits plutôt que des fichiers entiers ; comptes rendus courts.

**Autonomie**
- Trancher seul les questions techniques courantes ; décisions structurantes dans `docs/02` §6 (journal).
- **Quand demander** : écart au cahier des charges, changement de périmètre, dépense, sécurité ou données, décision difficile à défaire, acteur ou étape du circuit du Ministère non écrits.
- **Jamais seul** : fusionner dans `main`, toucher un secret (créer, lire, modifier une vraie valeur), supprimer des données, engager une dépense, ajouter un service externe ou une dépendance hors stack.

**Git** : une branche et une PR par story (`us-xx.y-<sujet>`, `fix/…`, `tech/…`), Conventional Commits en français avec l'ID de story ; **piles de 3 PR au plus** (base indiquée dans la PR), recette intermédiaire après la première pile ; Claude pousse sa branche et ouvre la PR, puis enchaîne sans attendre la fusion.

**Contrôles**
- À chaque story : lint et tests **des modules touchés**, corrigés jusqu'au vert ; relire son diff ; **contre-épreuve** (une erreur volontaire fait échouer un test, puis l'annuler).
- **Avant chaque push**, dès qu'un **texte partagé** (messages, notifications, erreurs), un **composant commun** (`packages/ui`) ou le **thème Keycloak** est touché : **suite complète du back et toutes les specs E2E** (`pnpm dev` arrêté : `pnpm verifier:complet` ; puis services démarrés : `pnpm e2e`) ; un écran mobile garde de la marge (contrôle à 320 px). Serveurs lancés pour un test : arrêtés après (L-17).
- Pipeline complet en CI (E2E et test de fumée compris) ; il **ne bloque jamais le travail** : un échec se corrige sur la branche concernée.
- Hooks (`docs/05` §9) : corriger les erreurs signalées, ne jamais désactiver un hook.

**Modèle et abonnement**
- Sonnet pour le travail courant ; **Opus pour le code difficile** (signature, paiement, RLS, règles spatiales) : le signaler au moment de basculer (`/model`).
- Prévenir quand la fenêtre de 5 h approche de sa fin (avertissement de limite, ou environ 4 h de travail), en indiquant où reprendre.
- Une remarque du porteur qui revient : la classer dans `docs/09-lecons-recette.md` et lui donner une protection (test, lint, skill), plutôt qu'une ligne de plus ici.
