# CLAUDE.md — e-mine (MINE-GUINÉE 360°)

Plateforme du Ministère des Mines et de la Géologie de Guinée : un **site public** (9 menus) et une **application de gestion** (17 profils, 13 modules) sur **une seule base PostgreSQL**. Cœur : le module **E-DEMANDES** — demander en ligne l'un des 15 documents du Ministère, payer (TrésorPay ou virement), suivre, recevoir un PDF signé avec QR vérifiable publiquement.

Langue du projet : **français** (documents, interface, commits, échanges). Interface bilingue FR/EN.

## État du projet

- **Où on en est** : `docs/08-reprise.md` (PR à fusionner, étapes sur le poste, points ouverts), tenu à jour par la skill `fin-de-sprint`.
- Dernier lot : **N1 — conformité aux documents du 30/11** (08-09/12/2026 : délais cibles et pièces #174, notifications #175 #176 #177, complément #178, cloche #179, dépendances #180) ; migrations V1 à V71 ; recette du lot N1 faite le 10/12/2026 avec l'alerte virement déclaré (US-07.9, #184) et les finitions (#183, #186) ; reste la recette du lot 7 (A2 #154, A3 #155). Bilan `docs/03` §10 (« Lot N1 — Bilan »), règles du décret ↔ écran ↔ test `docs/10`. Périmètre V1 : `docs/07` §9 ; décisions V1 du porteur : `docs/01` §3. Pour une story de la V1, sa version allégée dans `docs/07` fait foi.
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
| `docs/10-regles-du-decret.md` | Règles du décret D/2014/012 et décisions L7 : écran qui les montre, test qui les protège |
| `docs/13-deploiement.md` | Déploiement de test sur un serveur (`compose.prod.yaml`, images Docker, étapes restantes) |
| `docs/12-ecarts-note-30-11.md` | Écarts avec les documents du 30/11/2026, questions ouvertes, ordre des lots (**local, hors Git**) |
| `docs/adr/` | Décisions d'architecture (à créer, liste dans `docs/05` §6) |
| `_client/` | Originaux du Ministère (2 `.pptx`, 2 `.sql`) — **exclus de Git, lecture seule** |

`_client/` : ne jamais modifier, renommer, déplacer ni versionner. Le schéma est copié en `api/src/main/resources/db/migration/V1__schema_initial.sql` au Sprint 0 ; on adapte **cette copie** (US-00.2), jamais l'original.

## Décisions à respecter (demander avant de les remettre en cause)

- **Priorité des sources (08/12/2026, provisoire : réponses non signées)** : **décret et Code minier, puis cahier des charges** (dont la note du 30/11/2026 et les deux maquettes, `_client/v1.0-2026-11-30/`), **puis décisions du projet** ; les décisions du 27/11 ne priment plus. Remplace la formule « la note fait foi partout » donnée plus tôt le même jour. Écarts, questions ouvertes et ordre des lots : `docs/12-ecarts-note-30-11.md` (local, hors Git) ; décisions du porteur : `docs/01` §3. Tant qu'un écart n'est pas livré ou une question tranchée, le code garde la règle en vigueur.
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
- **Base** : ne jamais modifier une migration fusionnée ou déjà appliquée, même non fusionnée (nouvelle `V<n>__…`, ajoutée au registre `scripts/outillage/empreintes-migrations.json`, L-22) ; connexion `emine_app` ; `SET LOCAL emine.user_id / emine.interne / emine.ip` à chaque transaction (posé par `TransactionManagerAvecContexte`) : **tout accès aux données se fait dans une transaction**, sinon la RLS ne montre rien ; vues sur `demande`/`paiement` en `security_invoker` ; tests SQL avec Testcontainers (jamais H2) ; pas de suppression physique (`deleted_at`) ; code jOOQ généré non modifié.
- **Tables gardées par trigger** (libellés figés, versions gouvernées) : une reprise par migration encadre son `UPDATE` de `ALTER TABLE … DISABLE TRIGGER USER` / `ENABLE TRIGGER USER` (modèle : V22, V41).
- **Noms des DTO** : uniques dans toute l'API (springdoc les fusionne par nom simple dans l'OpenAPI) ; préfixer par le domaine (`DecisionEcartDto`, `PageJournalEncaissementsDto`).
- **Écrans** (apps/app, apps/web, packages/ui, thème Keycloak, e-mails, PDF) : la **charte des écrans** (skill `ecran`, § 3) s'applique ; **charger la skill `ecran`** avant d'écrire (socle commun, composants, revue avant la PR, tableau de relecture avant la recette). En bref : Server Components par défaut, aucun jeton dans le navigateur, chaque texte en FR et EN, composants et formats de `packages/ui`.
- **Git** : branches `us-04.3-paiement-tresorpay`, `fix/…`, `tech/…` ; Conventional Commits en français avec l'ID de story (`feat(paiement): redirection TrésorPay (US-04.3)`) ; une PR par story.

## Charte des écrans

Une seule charte pour **tout écran** (site, connexion Keycloak, application, e-mails, PDF), avec un code par règle (I, N, F, B, T, D, S, L, Q) et les exigences R1–R11 et E1–E10 du porteur : **skill `ecran`, § 3**, à charger avant d'écrire un écran.
Elle fait foi pour la relecture comme pour le sous-agent `relecteur-ecrans` ; `packages/ui/src/skill-ecran.test.ts` vérifie qu'elle reprend R1–R11 et E1–E10.
Avant chaque recette : tableau de relecture règle par règle (skill `ecran`, § 6).

## Règles impératives

1. **Dépôt public** : aucun secret, clé, certificat ou mot de passe réel dans le code, les tests, les commits ou les messages. Secrets dans `.env` (exclu) ; toute nouvelle variable va dans `.env.example` avec une valeur fictive.
2. **Rien de `_client/` dans Git** (ni fichier, ni copie, ni long extrait). Seule la migration issue du schéma est versionnée.
3. **Aucune vraie donnée** : noms fictifs, e-mails `.test`, `+224` fictifs, IBAN `GN00 0000 …`, géométries inventées, pas de logo officiel.
4. **Git** : branche, commit, push de la branche de story et PR sont faits par Claude (voir Méthode). **Jamais** : push sur `main`, fusion dans `main`, réécriture d'historique (`--force`, `rebase`, `reset --hard`, `--amend` sur une branche poussée), création de dépôt ou de release.
5. Toujours passer par les **ports** pour ArcGIS, TrésorPay, HSM, SMS et e-mail.
6. Respecter la **Definition of Done** (`docs/04` §4). Couverture **≥ 80 %** sur `paiement` et `cadastre`.
7. Écart au cahier des charges ou règle métier floue : voir « Quand demander » ci-dessous ; noter la décision dans le document concerné.

## Méthode de travail (sprint autonome)

**Feu vert par sprint.** Le porteur lance un sprint ou un lot (`/sprint <id>`, skill `sprint`) : ce feu vert couvre **toutes ses stories**. Claude est **chef d'orchestre** : toutes les questions au début, en une fois ; puis **une PR, un sous-agent `codeur` à mémoire vide** (le « clear interne » : le contexte principal reste petit), relu par `relecteur-ecrans` et `relecteur-conformite`, contrôlé et poussé par l'`executant`, sans interrompre le porteur sauf blocage réel. `.passation.md` (local, hors Git, réinjecté par le hook `SessionStart`) sert à reprendre si la session s'arrête. Déroulé : skill `sprint` ; clôture : skill `fin-de-sprint` ; écrans : skill `ecran`.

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

**Fusion** : une PR vers `main` qui ne touche que `docs/` est fusionnée automatiquement par GitHub quand la CI obligatoire (back, front, E2E, Gitleaks) est verte ; toute autre PR attend la recette et la fusion du porteur (étiquette `fusion-manuelle` pour garder une PR de documentation à la main ; `docs/02` §6, 02/12/2026).

**Git** : une branche et une PR par story (`us-xx.y-<sujet>`, `fix/…`, `tech/…`), Conventional Commits en français avec l'ID de story ; **piles de 3 PR au plus** (base indiquée dans la PR ; une story indépendante ouvre une autre pile depuis `main`), **numéros de migration Flyway réservés par PR** dès la préparation du lot, correction d'une PR propagée aux PR empilées par `git merge` de la branche parente (jamais de `rebase`) ; Claude pousse sa branche et ouvre la PR, puis enchaîne sans attendre la fusion.

**Compte rendu de PR** (modèle `.github/pull_request_template.md`) : trois lignes, reprises telles quelles dans la réponse au porteur : 1) ce qui change ; 2) ce qui est déjà vérifié par les tests et la CI ; 3) ce que le porteur doit contrôler dans le navigateur, avec le compte et l'URL, ou « rien à contrôler ». Les détails techniques vont dans le corps de la PR ou `docs/03`, jamais dans la réponse.

**Contrôles**
- À chaque story : lint et tests **des modules touchés**, corrigés jusqu'au vert ; relire son diff ; **contre-épreuve** (une erreur volontaire fait échouer un test, puis l'annuler).
- **Avant chaque push**, dès qu'un **texte partagé** (messages, notifications, erreurs), un **composant commun** (`packages/ui`) ou le **thème Keycloak** est touché : **suite complète du back et toutes les specs E2E** (`pnpm dev` arrêté : `pnpm verifier:complet` ; puis services démarrés : `pnpm e2e`) ; un écran mobile garde de la marge (contrôle à 320 px). Serveurs lancés pour un test : arrêtés après (L-17).
- **Barrière locale** avant chaque push (ci-dessus) ; **deux tentatives de correction au plus** par échec, puis arrêt et explication au porteur.
- **Ne pas attendre les tests** : relectures (écrans, conformité) et barrière locale se lancent **en parallèle** sur le même commit ; les tests longs tournent en arrière-plan pendant qu'on prépare la PR suivante. Deux voies : **légère** (lint, types, Vitest), toujours parallèle ; **lourde** (`mvnw verify`, `verifier:complet`, `e2e`), **une seule à la fois** (ports, Docker, Testcontainers). Le résultat n'est exigé qu'au push de la PR concernée. Relectures **proportionnées** : conformité seulement si le diff touche une règle métier, un libellé de document, un workflow, un tarif, un délai ou un signataire ; écrans seulement si une capture existe ; aucune pour un `fix/` purement technique ou une PR `docs/`.
- Pipeline complet en CI (E2E et test de fumée compris), **suivi en arrière-plan** ; il **ne bloque pas la PR suivante** : un échec se corrige sur sa branche, avec la même limite de deux tentatives.
- Hooks (`docs/05` §9) : corriger les erreurs signalées, ne jamais désactiver un hook.

**Modèle et abonnement**
- `sonnet` (Sonnet 5.5) pour le chef d'orchestre. `/fast` n'existe que sur Opus : il bascule la session sur **Opus 5.5 rapide** (plus cher), à réserver par le porteur aux moments où la vitesse compte (`/fast off` puis `/model sonnet` pour revenir) ; Opus normal (`/model opus`) pour préparer un gros lot. Sous-agents `codeur` choisis par PR dans le plan : **Haiku** (textes FR/EN, `fix/` de finition, docs), **Sonnet** par défaut, **Opus pour le code difficile** (signature, paiement, RLS, règles spatiales) ; `executant` en Haiku ; relecteurs en Sonnet.
- **Arrêt propre vers 80-85 % de la fenêtre de 5 h** (avertissement de limite, ou environ 4 h de travail) : branche poussée, point d'étape dans `docs/03` et `.passation.md`.
- Une remarque du porteur qui revient : la classer dans `docs/09-lecons-recette.md` et lui donner une protection (test, lint, skill), plutôt qu'une ligne de plus ici.
