# e-mine · MINE-GUINÉE 360° — Analyse du cahier des charges

> Date : 20/11/2026 · Sources (dossier `_client/`, exclu de Git) : `e-mine_Application_de_gestion.pptx` (122 diapositives), `e-mine_web.pptx` (51 diapositives), `e-mine_schema.sql` (PostgreSQL 16, 1 238 lignes), `e-mine_requetes_metier.sql` (10 requêtes).

## 1. Le projet en une phrase

Une plateforme du Ministère des Mines et de la Géologie de Guinée en **deux faces sur une seule base de données** :

| Face | Public | Contenu |
|---|---|---|
| **e-mine web** (site public) | Investisseurs, citoyens, ONG, demandeurs | 9 menus : Accueil, Cadastre, Investir, e-Services, Appels d'offres, Actualités, Transparence, Academy, Contact + espace connecté |
| **Application de gestion** | 16 profils (agents, directions, Ministre, opérateurs, PME…) | 13 modules, dont le module pivot **E-DEMANDES** |

Le cœur : **demander en ligne l'un des 15 documents du Ministère, payer (TrésorPay ou virement), suivre, recevoir un PDF signé (HSM) avec QR vérifiable publiquement**, le cadastre étant tenu dans **ArcGIS Enterprise**.

## 2. Périmètre fonctionnel

### 2.1 Les 13 modules

| # | Module | Rôle | Couvert par le schéma SQL ? |
|---|---|---|---|
| 01 | TITRA-LINK | Titres, octroi, registre | Oui : `titre`, `titre_substance` |
| 02 | GEO-DATA | Couches ArcGIS, échantillons, campagnes | Partiel (`controle_spatial`, réf. `arcgis_globalid`) |
| 03 | FISCA-MINE | Redevances, recouvrement, rapprochement | Partiel : paiements e-Services oui ; déclarations de volumes / redevances non |
| 04 | LOGI-TRACK | Production, exportations | Non |
| 05 | INSPECT | Inspections, non-conformités, mode hors ligne | Non |
| 06 | ENVIRO-RSE | Plaintes, FODEL, RSE | Non |
| 07 | IMPACT | Contenu local, PME, appels d'offres | Non |
| 08 | GUICHET UNIQUE | Réception, recevabilité | Oui : via `demande`, `piece_jointe` |
| 09 | TUTELLE | SOGUIPAMI, ANAIM, BNE | Non |
| 10 | BRIGADE | Signalements, saisies, révocation | Partiel : révocation seulement (`document_delivre.statut`) |
| 11 | DECISION | Validation, signature | Oui : `avis_decision`, `document_delivre` |
| 12 | ADMIN & ACADEMY | Utilisateurs, workflows, catalogue, site public | Partiel : admin oui ; Academy et CMS non |
| 13 | **E-DEMANDES** | Demande, paiement, renouvellement, délivrance | Oui, **complet** |

Transverse (présent dans le schéma) : `profil`/`permission`, `notification`, `message`, `annonce`, `journal_audit` (partitionné, non modifiable), compteurs de numérotation, transitions de statut contrôlées par trigger, RLS sur `demande` et `paiement`.

**Constat : le schéma fourni couvre très bien E-DEMANDES et le socle transverse, mais ~7 modules sur 13 n'ont aucune table.** Ce n'est pas un défaut : c'est le bon point de départ pour un MVP.

### 2.2 E-DEMANDES — le cœur, très bien spécifié

- **Catalogue de 15 documents** en 5 familles / 5 workflows paramétrables (titres miniers ; artisanal & comptoirs ; export & expertise ; attestations ; contenu local), délais 2 à 60 j, tarifs versionnés validés par le Ministre.
- **Cycle de vie** : brouillon → déposée → recevable → en instruction → avis rendu → décision → droits payés → délivrée → archivée (+ complément requis, rejetée). Transitions imposées par `transition_statut` + trigger.
- **Deux paiements par dossier** : frais de dossier (condition de recevabilité), droits (condition de délivrance). Référence `PAY-AAAA-NNNNNN`, reçu `REC-AAAA-NNNNNN` avec QR.
- **TrésorPay** : initiation → redirection → notification signée HMAC-SHA256 → confirmation serveur à serveur, idempotence, polling 30 s × 15 min, 10 statuts de paiement, 3 essais/jour.
- **Virement** : coordonnées + justificatif (5 Mo), import relevé CSV/MT940, rapprochement automatique avec 7 cas (conforme, inférieur, supérieur, inconnu, doublon, tardif, retour bancaire).
- **Contrôles spatiaux** : géométrie valide, superficie max par type, non-chevauchement (tolérance 0,01 ha), zones réservées → codes GEO-OK / GEO-001…005, 5 s max, file de reprise 1/5/15 min.
- **Renouvellement** : alertes J-180 / J-90 / J-30, dossier pré-rempli, suspension automatique à l'échéance.
- **Délivrance** : signature HSM, QR, registre, révocation → « NON VALIDE » immédiat.
- **API** documentée (9 endpoints paiement + endpoints publics titres/vérification), erreurs `{code, message, details}`, catalogue d'erreurs AUTH/PERM/VAL/DEM/PAY/GEO/DOC/SYS.

### 2.3 Exigences non fonctionnelles (chiffrées)

| Domaine | Exigence |
|---|---|
| Disponibilité | 99,5 % / mois |
| Performance | Pages ≤ 3 s (p95, 4G) ; API ≤ 800 ms ; carte ≤ 3 s ; Lighthouse ≥ 90 |
| Capacité | 2 000 utilisateurs simultanés ; 500 dépôts / jour |
| Sécurité | TLS 1.2+, AES-256 au repos, 2FA SMS (code 6 chiffres, 5 min, 3 essais), mdp 12 car., blocage 15 min après 5 échecs, OWASP Top 10, secrets en coffre |
| Sauvegarde | Quotidienne, 30 j, RPO 24 h, RTO 4 h, test trimestriel |
| Conservation | Actes et paiements 10 ans ; journaux techniques 12 mois |
| Accessibilité / i18n | WCAG AA, FR/EN sur toutes les pages, mobile-first 320→1920 px, hors-ligne partiel |
| Recette | Couverture ≥ 80 % sur règles paiement et spatiales ; E2E dépôt → paiement → décision → délivrance |

### 2.4 Intégrations externes

| Système | État annoncé | Impact développement |
|---|---|---|
| ArcGIS Enterprise (licence propre, SAML) | À déployer | **Bloquant** pour cadastre et non-chevauchement → prévoir un **simulateur** (PostGIS) en dev |
| TrésorPay | À raccorder ; format fixé par convention avec le Trésor | **Bloquant** → simulateur obligatoire (prévu par la spec) |
| Banques (relevés CSV/MT940) | À raccorder | Parseur + jeux de test |
| HSM (signature) | Non précisé | Signature logicielle en dev, interface remplaçable |
| SMS / e-mail | À raccorder | Passerelle abstraite, Mailpit/console en dev |
| Alphorm (SSO Academy) | À raccorder | Hors MVP |

## 3. Incohérences et points à clarifier avec le Ministère

Classées par impact sur le développement.

### Bloquants pour la modélisation

1. **Les profils ne correspondent pas entre le site et l'application.**
   Site (diapo 38) : 15 profils — Ministre, SG, Dir. Cadastre, Dir. Titres, Instructeur, Agent cadastre, **Comptable, Juriste**, Demandeur, Titulaire, Investisseur, Société civile, Webmaster, Administrateur, **Auditeur**.
   Application (diapo 11) : 16 profils — Admin technique, Guichet unique, Agent DNM, Inspecteur, Géologue, Resp. fiscal, Directeur, Ministre/SG, Investisseur, Société minière, Communauté locale, PME, Tutelle, Brigade, Apprenant, Webmaster.
   La diapo « Cohérence » affirme pourtant qu'ils sont identiques. → **Retenir la liste de l'application (16)**, qui est celle du schéma et de la matrice des droits ; le rôle `emine_auditeur` du SQL reste à rattacher.

2. **6 codes documents sur 15 ont un libellé différent** entre site (diapo 19) et application (diapo 14) :

   | Code | Site web | Application (à retenir) |
   |---|---|---|
   | COR | Correction d'un titre | Carte d'orpailleur |
   | CEX | Certificat d'exportation | Certificat d'expertise (BNE) |
   | KIM | Certificat Kimberley | Certificat de conformité export (diamant) |
   | EXC | Attestation d'exclusivité | Extrait de cadastre / non-chevauchement |
   | CCC | Certificat de conformité | Copie certifiée conforme de titre |
   | ARF | Attestation de régularité fiscale | Attestation de situation des redevances |

3. **Format du numéro de demande `DEM-AAAA-NNN` (3 chiffres, « extensible à 4 »)** incompatible avec 500 dépôts/jour (~180 000/an). → Proposer `DEM-AAAA-NNNNNN` comme les paiements.

### Règles métier contradictoires

4. **Signataire Ministre** : le catalogue (diapo 14) fait signer PRC, PRE, PEX, CES par le Ministre ; la diapo 33 dit « seuls PEX et cessions remontent au Ministre ». → **Tranché par le Ministère le 27/11/2026** (V1-8).
5. **Ordre contrôle / paiement** : le site place « Contrôle de recevabilité » *avant* le paiement des frais ; l'application fait des frais payés la *condition* de recevabilité (et le schéma suit l'application).
6. **Nombre de statuts** : « 9 statuts » partout, le schéma en a 11 (`complement_requis`, `rejetee` en plus), la frise de suivi du site en montre 6. → Clarifier ce qu'on affiche à l'usager (6 étapes) vs les statuts techniques (11).
7. **Formulaire de demande** : 4 sections (diapo 20) vs 6 sections (diapo 49).
8. **Devise** : « montants entiers en GNF, devise fixe » pour les paiements, mais les redevances FISCA-MINE sont en **USD** (diapo 47). → Redevances = multi-devise, hors E-DEMANDES. **Retenu** : GNF entiers pour E-DEMANDES ; redevances multi-devises (USD/GNF) traitées au lot 5 (E13).
9. **Statut titre** : le site affiche « Valide », le schéma utilise `actif`.
10. **2FA** : « double authentification SMS » pour tous (site) vs « des agents » (application). → **Tranché le 27/11/2026** (V1-10) : code par e-mail, profils internes.
11. **Academy** : réservée aux cadres du Ministère (profil Apprenant) ou ouverte aux titulaires et jeunes talents (site) ?

### Mineurs

12. Domaine : `mines.gov.gn` (site) vs `mines-guinee360.gov.gn` (application).
13. Numérotations hétérogènes dans les maquettes : `DOS-2026-001`, `DEM-2026-046`, `VAL-2026-012`.
14. Taille des pièces : 10 Mo (pièces), 5 Mo (justificatifs et CSV de périmètre) — à garder tel quel mais documenter.
15. Chiffres affichés (1 245 titres, 450 Mds GNF, 38 500 emplois) : données d'exemple à remplacer par des requêtes.

### Délais de traitement et notifications (choix provisoires, paramétrables, à valider)

Le cahier des charges ne fixe que des « délais cibles » de 2 à 60 jours par document et renvoie à des « objectifs de service à confirmer avec le Ministère ». Il ne précise rien d'autre. Choix du porteur du projet du 22/11/2026, **paramétrables** (table `parametre_delai`, V17) :

17. **Jours calendaires ou ouvrés ?** Retenu : **calendaires**, heure de Conakry, **jour de départ inclus** (délivré le jour même = 1 jour). Des jours ouvrés exigeraient un calendrier des jours fériés guinéens tenu à jour chaque année (fêtes mobiles).
18. **Point de départ.** Retenu : le **paiement des frais de dossier** (ou du paiement unique d'une attestation) ; au dépôt pour un document sans frais au barème. Avant le paiement, le Ministère ne peut pas instruire. Paramètre `depart` = `depot` pour revenir au dépôt.
19. **Suspensions.** Retenu : délai **en pause pendant un complément** et **pendant l'attente du paiement des droits** (l'usager doit agir). Chaque pause peut être désactivée.
20. **Fin et mesure.** Fin à la **délivrance**. « Délivré dans le délai » = jours de traitement ≤ délai du catalogue ; **les rejets sont exclus du pourcentage et comptés à part**. L'écran parle de « délai du catalogue », pas de « délai réglementaire ».
21. **Alerte « proche du dépassement ».** Retenu : **20 % du délai restant, 2 jours au moins** (paramétrable).
22. **Canaux des notifications.** Le cahier des charges demande « SMS et e-mail à chaque changement d'étape ». Retenu : SMS, e-mail et notification dans l'application pour chaque événement, **canal par canal paramétrable** (table `notification_evenement`, V16), car chaque SMS a un coût pour le Ministère.

23. **Catalogue administrable.** Le cahier des charges fait approuver « catalogue, pièces, tarifs et délais » par le Ministère, sans dire si l'approbation électronique du Ministre dans e-mine **vaut arrêté** ou si elle suit un arrêté signé à part. Retenu : le Ministre approuve chaque version de fiche dans l'application (motif et date tracés) ; l'arrêté éventuel reste hors plateforme. Une demande garde la **fiche en vigueur à son dépôt** (délai, avis requis, signataire) ; un document **retiré du catalogue** (motif obligatoire, aucune suppression) ne se dépose plus, ses demandes en cours vont à leur terme. À valider.

24. **Double authentification par SMS à la connexion.** Le cahier des charges l'affiche sur l'écran de connexion (site, diapo 38 : « Code SMS à 6 chiffres », « Double authentification par SMS ») et la demande pour les agents (diapo « Sécurité »). Elle n'est pas encore en place (SPI Keycloak prévu, D8) : la page de connexion ne l'annonce donc pas (« Connexion sécurisée · Journal des connexions »). → **Tranché le 27/11/2026** (V1-10) : code à 8 chiffres par e-mail pour les profils internes, sans opérateur SMS.

### Sécurité du schéma fourni (à remonter au Ministère)

16. **Les vues du schéma contournent la RLS.** `v_demande_suivi`, `v_paiement_a_verifier`, `v_encaissement_mensuel` et `v_demande_par_statut` appartiennent à `emine_owner` et sont créées sans `security_invoker` : PostgreSQL y applique donc les droits du propriétaire, pas ceux de l'appelant. Conséquence : le rôle applicatif `emine_app` voit par ces vues **les demandes et paiements de tous les demandeurs**, alors que la RLS les masque sur les tables. Constaté sur `v_demande_suivi` par `RlsTest.lesVuesAppliquentLaRlsDeLAppelant` (sprint J1, US-01.5) ; les trois autres vues ont la même définition de droits. → **Corrigé dans notre copie** par la migration `V4__vues_rls_appelant.sql` (`security_invoker = true`, PostgreSQL 15+). **À signaler au Ministère** : toute autre installation du schéma d'origine (`_client/`) porte la même faille ; toute nouvelle vue sur `demande` ou `paiement` doit être créée en `security_invoker`.

### Décisions retenues (provisoires, à valider par le Ministère)

| # | Décision | Conséquence |
|---|---|---|
| D1 | La base actuelle est conservée pour le socle et E-DEMANDES ; les tables des autres modules sont créées lot par lot | Le schéma fourni devient la migration initiale |
| D2 | Les 16 profils et les libellés de documents de l'**application** font foi | Règle les points 1 et 2 |
| D3 | Numéro de demande au format **DEM-AAAA-NNNNNN** | Trigger `fn_demande_avant` : `fn_next_numero('DEM', 6)` (la contrainte `^DEM-[0-9]{4}-[0-9]{3,}$` l'accepte déjà) |
| D4 | Les documents signés par le Ministre sont **paramétrables dans le catalogue** | Règle le point 4 : signataire porté par le type de document / l'étape du workflow |
| D5 | ArcGIS, TrésorPay, HSM et SMS sont **simulés** au début, derrière des interfaces remplaçables | Voir [02-stack-technique.md](02-stack-technique.md) |

### Décisions du porteur du projet pour la V1 (lot 4, 25/11/2026)

Choix proposés par défaut et acceptés par le porteur du projet ; ils fixent le périmètre de la V1 et restent à confirmer par le Ministère.

| # | Décision | Conséquence |
|---|---|---|
| V1-1 | **Renouvellement des titres en V2** | Alertes J-180/90/30 et suspension automatique (lot 3) hors V1 |
| V1-2 | **Messagerie, Annonces et Rapports hiérarchiques en V2** | Menus communs du lot 4 non livrés en V1 |
| V1-3 | **Virement bancaire en V1**, à côté de TrésorPay | Rapprochement par le Responsable fiscal |
| V1-4 | **Frais de dossier non remboursés en cas de rejet**, sauf double paiement ou erreur ; règle à rendre **modifiable** par l'Administrateur | Fait au lot 5 (V32) : règle versionnée, proposée par l'administrateur, validée par le Ministre, figée au dépôt ; un double paiement, un excédent ou la somme d'un paiement rejeté sont toujours proposés au remboursement |
| V1-5 | **Comptes gérés dans Keycloak** (D8) | Création, suspension, mot de passe et 2FA côté Keycloak ; la base garde le profil et le titre officiel |
| V1-6 | **Géologue et Inspecteur en V1 pour l'avis technique seulement** | Leurs rubriques métier (cadastre, inspection) arrivent avec leurs lots |
| V1-7 | **Certificats CEX et KIM désactivés au catalogue pour la V1** : ils sont instruits par le BNE, dont le profil arrive en V2 | Migration V26 : nouvelle version de chaque fiche, « non disponible à la demande », motif tracé ; les demandes déjà déposées vont à leur terme |

### Décisions du Ministère (27/11/2026)

Transmises par le porteur du projet après la recette du lot 5. Les modalités d'application (lignes « Retenu ») sont des choix du porteur du projet, acceptés le même jour. Planification : [03 §10](03-product-backlog.md), lots 6 à 8.

| # | Décision | Conséquence |
|---|---|---|
| V1-8 | **Signataires par acte.** Le **Président de la République**, après validation par l'**Assemblée nationale** : PE semi-industriel, PE industriel, concession minière. Le **Ministre** : permis de recherche (arrêté préparé par la CPDM, validé par le Service juridique) ; importation, transport, manutention et stockage d'explosifs ; carrières permanentes. Le **Directeur national des Mines** : achat d'explosifs, construction du dépôt de stockage, carte de boutefeu, carrières temporaires. Toutes les autorisations explosifs et carrières sont **instruites par la DNM** | Règle le point 4. Catalogue restructuré au lot 7 (US-02.11 à 02.13) ; signataire toujours paramétré dans la fiche (D4) |
| V1-9 | **Acteurs sans compte.** Retenu : le **guichet unique (CPDM)** prépare l'arrêté du permis de recherche ; le **Directeur national des Mines** enregistre l'avis du Service juridique, le vote de l'Assemblée nationale et le décret présidentiel (numéro, date, copie du décret signé). Le Président, l'Assemblée et le Service juridique n'ont pas de compte | Les 16 profils (D2) sont conservés ; chaque enregistrement est motivé et tracé |
| V1-10 | **Double authentification par code à 8 chiffres envoyé par e-mail.** Retenu : **profils internes seulement**, code valable **5 minutes**, **3 essais** | Règle les points 10 et 24 ; remplace la 2FA SMS (US-01.3 abandonnée, US-01.8 au lot 8) |
| V1-11 | **Annulation d'un document : seul son signataire peut l'annuler** ; la Brigade signale seulement. Retenu : un document signé par le Président (hors plateforme) n'est jamais annulé par la plateforme, qui **enregistre le décret d'abrogation** | Remplace la règle « directeur ou brigade » de US-06.6 (US-06.8, lot 6) |
| V1-12 | **Durées de validité provisoires, modifiables** : **6 mois** pour les documents signés par le Ministre ou le Directeur, **2 ans** pour ceux signés par le Président. Retenu : il s'agit de la durée du **document délivré** (date de fin portée sur le document, « expiré » à la vérification publique), pas de celle du titre minier | Paramètre de la fiche, soumis à la gouvernance du catalogue (US-02.14, lot 7) |
| V1-13 | **Remboursements proposés par le Responsable fiscal, validés par le Directeur** | Ferme le point ouvert du lot 5 (séparation des tâches) : US-04.18, lot 6 |
| V1-14 | **Nouveaux actes, nouveaux codes.** Retenu : les nouveaux actes reçoivent de **nouveaux codes** ; les codes existants ne sont jamais renommés | **Écart au cahier des charges** (« 15 documents ») : le catalogue en comptera davantage. D2 reste valable pour les libellés existants |

**Encore inconnus** (valeurs provisoires paramétrables, à confirmer par le Ministère) : critère qui distingue le PE semi-industriel du PE industriel, pièces requises, délais et frais des nouveaux actes.

### Décisions du lot 7 : catalogue et circuits selon le décret D/2014/012 (30/11/2026)

Référence confirmée par le Ministère : l'extrait du décret D/2014/012/PRG/SGG (`_client/`, hors Git). Ordre des sources en cas de conflit : décret et Code minier, puis cahier des charges, puis décisions notées ici. Recommandations de Claude acceptées par le porteur le 30/11/2026, avec deux précisions (Q5, Q7). Toutes les valeurs restent paramétrables et versionnées. Ces décisions **remplacent V1-8 et V1-9 pour le circuit des titres présidentiels** (l'Assemblée nationale n'intervient pas ; la CPDM enregistre l'avis de la Commission nationale, le Conseil des ministres et le décret) et **précisent V1-12** (Q6).

| # | Décision | Conséquence |
|---|---|---|
| L7-Q2 | **Explosifs civils : une famille de 4 fiches**, une par signataire (D4) : importation, transport, manutention et stockage (Ministre) ; achat ; construction du dépôt de stockage ; carte de boutefeu (Directeur national des Mines) | 13 titres du décret → 16 fiches |
| L7-Q3 | **Copie de l'AR** : l'AR est délivrée et enregistrée par la DNM ; sa copie est portée automatiquement au registre de la CPDM, sans fiche à part | Registres (B3) |
| L7-Q4 | **Sigle officiel** dans la fiche versionnée, affiché partout (PR, AR, PESI, AECP…) ; les codes techniques à 3 lettres restent et ne sont jamais renommés (V1-14) ; nouveaux documents numérotés avec le sigle (`PESI-2026-0001`), documents déjà délivrés inchangés | B1 |
| L7-Q5 | **Fiches hors décret** : PRE devient PR, PRC devient AR, AEA passe à la DNM (nouvelles versions) ; PEX retirée (remplacée par PEI, PESI, CM) et CAR retirée (remplacée par AECP, AECT), par une nouvelle version motivée, les demandes en cours vont à leur terme ; **COR gardée** dans « Autres services du Ministère » (elle ne remplace pas la carte de prospecteur ; pas de retrait sans confirmation du Ministère) ; CES, AGC, AEX, ARF, CCC, EXC, PME gardées dans « Autres services du Ministère » ; CEX et KIM restent désactivées (V1-7) | B1 |
| L7-Q6 | **Durée de validité d'un titre = durée du titre** : PEI 15 ans, PESI 5 ans ; PR, CM et AR « à confirmer » (pages 11 à 56 du décret manquantes) ; 6 mois pour les autres documents ; toutes gouvernées | Précise V1-12 (US-02.14) |
| L7-Q7 | **Délais légaux** modifiables seulement par le circuit de gouvernance (administrateur, Ministre), avec la référence du texte obligatoire. **Délais internes** réglés par le responsable du service, appliqués aux nouveaux dossiers, tracés, leur somme ne dépassant jamais le délai légal : le Directeur national des Mines pour la DNM ; pour la CPDM, **pas de nouveau profil** : l'administrateur attribue à un agent CPDM désigné le droit de régler les délais internes de la CPDM (valeur provisoire, à confirmer par le Ministère). **Calendrier des jours fériés** tenu par l'administrateur (délais en jours ouvrables du décret) | B3 |
| L7-Q8 | **Acteurs sans compte** (Comité technique des titres, Commission nationale des Mines, Service juridique, Conseil des ministres) : le service instructeur enregistre leurs avis avec une copie jointe ; le Secrétaire général vérifie leur présence avant le parapheur ; l'avis du Service juridique pour le PR est enregistré par la CPDM. L'avis du Comité technique est un **avis conforme** : défavorable, il n'ouvre que le rejet motivé | B2 |
| L7-Q9 | **Publication des actes signés** : notice seulement (type, numéro, société titulaire, substance, préfecture, date) avec un lien vers la vérification publique, sans le PDF signé ; **aucune publication** des explosifs (AEXP) ni des substances chimiques (AUSC) ; aucun nom de personne physique (carte de prospecteur, AEA individuelle) | C2 |
| L7-Q10 | **Droit fixe à payer sous 15 jours ouvrables** : aucune décision automatique ; rappel à l'usager 5 jours ouvrables avant l'échéance, puis dossier signalé « Délai de paiement dépassé » ; la CPDM prononce le rejet motivé | B3 |
| L7-Q11 | **Capitaux 100 % guinéens (PESI)** : actionnaires de l'organisation (nom, nationalité, part en %), obligatoires pour un PESI ; la CPDM confirme le contrôle, la plateforme ne décide pas | C1 (US-01.9) |
| L7-Q12 | **Pièces de l'organisation obligatoires au dépôt (décision du porteur, 04/12/2026)** : statuts et extrait RCCM pour tout dépôt d'une personne morale (répartition du capital en plus pour un PESI). Aucun blocage pendant la saisie : au dépôt, l'écran nomme la pièce manquante avec un lien vers « Mon organisation », comme pour une organisation non vérifiée (DEM-004, `details.manques` : `statutsOrganisation`, `extraitRccmOrganisation`). Un demandeur sans organisation déclarée n'est pas traité comme une personne morale (sauf PESI) | C1 (US-01.9) |
| L7-Q13 | **Documents réservés aux personnes morales : liste provisoire (décision du porteur, 05/12/2026), à confirmer par le responsable du cahier des charges.** **Écart constaté aujourd'hui** : un demandeur sans organisation déclarée dépose sans statuts ni extrait RCCM (L7-Q12 ne s'applique qu'à une organisation déclarée), quel que soit le document ; seul le PESI impose l'organisation (L7-Q11). **Liste retenue, provisoire** : **A. organisation exigée, source ferme** : PESI (L7-Q11) ; AGC et PME (V1, pièces clés « RCCM, attestation fiscale »). **B. organisation exigée, recommandation sans texte** : PEI et CM (décret D/2014/012, feuille 3 : capacités techniques et financières évaluées par le Comité technique des titres, qui suppose une société sans l'écrire) ; EXI et EXD (activité d'entreprise ; aucun texte). **C. sans organisation** : CP (carte personnelle ; L7-Q9 la cite comme portant un nom de personne physique, source ferme) ; COR et EXB (cartes personnelles : déduction, recommandation). **D. libre** (organisation exigée seulement si le demandeur déclare agir pour une société, décret feuille 3 : pièces de société « obligatoire (si société) », source ferme) : PR, AR, ARC, AECP, AECT, AERM, AUS, AEA (L7-Q9 prévoit une AEA individuelle), EXA, CES, AEX, EXC, CCC, ARF ; AUS, AERM et AEX laissés libres par choix du porteur. **À confirmer** : toute la classe B ; COR et EXB (classe C) ; AUS, AERM, AEX ; et l'ensemble de la liste, car les pages 11 à 56 du décret manquent (L7-Q6). Ne change rien au dépôt tant que la story n'est pas livrée : champ « demandeur » (exigée, libre, personne physique) sur la fiche versionnée, donc gouverné (administrateur, Ministre, date d'effet), valeurs provisoires | Story séparée, après la PR 156 (US-01.9) |
| L7-SC | **Secrétariat central** (enregistre les dépôts adressés à la CPDM pour le Ministre) : rôle confié à la CPDM, qui enregistre le dépôt au nom du Secrétariat central, sans nouveau profil | B3 |
| L7-SUP | **Superficie maximale du PR** : 500 km² (bauxite et fer), 100 km² (autres substances) ; la troisième catégorie de **16 km²** est marquée « à confirmer » et n'est pas appliquée | C1 |
| L7-A2 | **Réponses du porteur du 02/12/2026 (titres par décret)** : (1) le document délivré est une **notice d’enregistrement** citant le numéro et la date du décret, **copie du décret jointe**, avec QR, scellée par le **cachet électronique de la plateforme**, jamais au nom du Président ; (2) le **Secrétaire général** transmet le dossier pour le Conseil des ministres (il ne signe rien) ; (3) l’avis du **Service juridique** est enregistré par le service instructeur avec sa copie ; (4) l’**abrogation** est un décret enregistré par la **CPDM** (numéro, date, motif, copie), jamais une révocation par la plateforme | US-02.12 (A2) |

Hors V1 (notés dans `docs/03`) : convention minière (Cour suprême, ratification par l'Assemblée), cartographie et chevauchements, bornage, dépenses minimales, renouvellement et rétrocession, rapports périodiques, caution de réhabilitation.

Restent ouverts : points 5 à 9, 11 à 15, et 17 à 23 (choix provisoires appliqués et paramétrables). Point 16 : corrigé de notre côté (V4), à porter à la connaissance du Ministère. Décisions D6 à D10 (stack, forge, Keycloak, hébergement, méthode) : voir [02-stack-technique.md §5](02-stack-technique.md).

## 4. Risques

| Risque | Probabilité | Parade |
|---|---|---|
| Taille du périmètre (13 modules × 16 profils × 2 faces) | Certaine | Livrer par **tranches verticales**, E-DEMANDES d'abord |
| ArcGIS non disponible au démarrage | Élevée | Port `CadastreGateway` + implémentation PostGIS en dev/test |
| Convention TrésorPay non signée | Élevée | Simulateur TrésorPay (HMAC, notifications, échecs) dès le sprint 1 |
| HSM non fourni | Moyenne | Port `SignatureService`, signature logicielle PAdES en dev |
| Données métier contradictoires (§3) | Certaine | Atelier de validation avant de figer le catalogue |
| Connectivité terrain (inspecteurs, mobile 3G) | Moyenne | PWA + hors-ligne limité aux écrans prévus |
| **Licence jOOQ** : l'édition open source (gratuite) ne prend officiellement en charge que la dernière version de PostgreSQL ; avec PostgreSQL 16 (imposé), jOOQ émet un avertissement de dialecte | Moyenne | **V1 : édition gratuite acceptée** par le porteur du projet (20/11/2026), fonctionnement vérifié par les tests Testcontainers. **Décision à prendre avant la production** : licence commerciale jOOQ (dépense) ou montée de version de PostgreSQL (à faire valider par le Ministère, le cahier des charges impose la 16) |
| Faille RLS des vues du schéma fourni (§3, point 16) | Certaine (constatée) | Corrigée par `V4` ; `RlsTest` empêche toute régression ; vues futures en `security_invoker` ; signalement au Ministère |

## 5. Recommandation : découpage en lots

| Lot | Contenu | Valeur |
|---|---|---|
| **Lot 0 — Socle** | Monorepo, Docker (PostgreSQL 16 + schéma fourni), auth (JWT + 2FA SMS simulé), profils/permissions, journal d'audit, i18n FR/EN, design system « Bleu Souverain », CI | Fondations |
| **Lot 1 — E-DEMANDES MVP** | Catalogue, dépôt + pièces, workflow & transitions, paiement TrésorPay **simulé** + virement + rapprochement, avis/décision, délivrance PDF + QR, vérification publique `/verifier/{code}`, notifications | **Le parcours complet de bout en bout** |
| Lot 2 — Cadastre | Passerelle ArcGIS (simulateur PostGIS → vrai ArcGIS), contrôles GEO-001…005, carte publique, fiche titre, open data | Transparence |
| Lot 3 — Renouvellement & site public | Alertes J-180/90/30, suspension auto, menus publics (Accueil, Transparence, Actualités, Contact), CMS Webmaster | Site institutionnel |
| Lot 4 — Espaces métier | 16 tableaux de bord, messagerie, annonces, rapports hiérarchiques | Pilotage |
| Lot 5+ — Modules restants | FISCA-MINE (redevances), INSPECT (hors ligne), IMPACT/AO, ENVIRO-RSE, BRIGADE, TUTELLE, LOGI-TRACK, Academy | Couverture complète |

Le schéma SQL fourni est directement exploitable pour les lots 0 et 1 ; les modules des lots 5+ demanderont de nouvelles tables.

## 6. Choix techniques à arrêter

Recherche faite dans les deux présentations : **aucun langage ni framework de développement n'est cité** (ni React, Angular, Vue, Java/Spring, Node, Python, PHP, .NET…). Ce qui est imposé concerne les données, les interfaces et les intégrations :

| Couche | Imposé par le cahier des charges | Laissé libre |
|---|---|---|
| Base de données | **PostgreSQL 16** (schéma fourni : citext, pg_trgm, pgcrypto, RLS, partitions) | — |
| SIG | **ArcGIS Enterprise** Standard (Portal, Server, Data Store, Web Adaptor), géodatabase sur PostgreSQL, WGS 84 / UTM 28N-29N, **API JavaScript ArcGIS** côté carte | Extension PostGIS en dev (non prévue, à proposer) |
| API | **REST JSON**, documentée **OpenAPI 3**, dates ISO 8601 UTC, erreurs `{code, message, details}` | Langage et framework back-end |
| Authentification | **JWT** (usagers), **SAML 2.0** vers ArcGIS, jeton ArcGIS 60 min jamais exposé au navigateur, 2FA SMS | Fournisseur d'identité (maison ou Keycloak…) |
| Paiement | TrésorPay avec **HMAC-SHA256**, relevés **CSV / MT940** | Implémentation du connecteur |
| Cartographie publique | **WMS 1.3, WFS 2.0, GeoJSON** | — |
| Signature | **HSM** + horodatage qualifié, QR, **pas de blockchain** | Format de signature PDF (PAdES conseillé) |
| Front | Responsive 320→1920 px, WCAG AA, Lighthouse ≥ 90, FR/EN, hors-ligne partiel (→ PWA), polices Cambria / Calibri | Framework front-end |
| Environnements | dev, recette, pré-production, production ; simulateur TrésorPay en dev | Hébergement, conteneurs, CI/CD |

→ Le choix du langage back-end, du framework front-end et de l'outillage (Docker, CI) est **à proposer par l'équipe** et à faire valider ; il sera traité après le product backlog.

## 7. Adaptations du schéma fourni (à signaler au Ministère)

Le schéma d'origine (`_client/`) n'est jamais modifié : chaque adaptation est une migration Flyway de notre copie, prouvée par un test.

| Migration | Adaptation | Raison | Test |
|---|---|---|---|
| V2 | Numéro de demande sur 6 chiffres (`DEM-AAAA-NNNNNN`) | Décision D3 | `MigrationsTest` |
| V3 | `utilisateur.keycloak_id` ; mot de passe géré par Keycloak | Décision D8 | `MigrationsTest` |
| V4 | Vues sur `demande`/`paiement` en `security_invoker` | Faille : ces vues contournaient la RLS (§3, point 16) | `RlsTest` |
| V5 | Numéro de demande attribué au dépôt, plus à la création du brouillon | Pas de trou dans la numérotation officielle | `MigrationsTest`, `DepotTest` |
| V6 | RLS sur `piece_jointe` | Faille : les pièces d'un usager étaient lisibles par un autre | `RlsTest` |
| V7 | `demande.declaration_honneur_le` | La déclaration sur l'honneur du dépôt n'était pas conservée | `DepotTest` |
| V8 | Le paiement des frais ne rend plus la demande recevable ; la recevabilité est déclarée par l'agent du guichet, et refusée par la base tant que les frais ne sont pas payés (DEM-006) | La recevabilité exige l'examen des pièces : le paiement est une condition, pas un déclencheur | `RecevabiliteTest` |
| V9 | Transitions recevable → décision et recevable → rejetée (sans avis technique obligatoire en V1) ; `type_document.signataire_profil_id` : profil qui décide et signe chaque document | Le signataire (D4) devient une donnée exploitable ; démonstration sans avis technique | `DecisionTest` |
| V10 | Numéro du document délivré `<CODE>-AAAA-NNNN` attribué par la base (trigger) et contrôlé | Le schéma fourni rend le numéro obligatoire sans le calculer | `MigrationsTest` |
| V11 | `passage_dossier` : un agent qui passe un dossier dans le traitement en série en donne le motif ; journal inaltérable (ni modification ni suppression), réservé aux profils internes, audité ; signalé « Bloqué » aux décideurs au 3e passage à la même étape | Rien ne doit rester sans trace ; un dossier que tout le monde évite doit remonter | `PassageTest` |
| V12 | `complement` : complément demandé par l'agent (motif, pièces attendues), réponse sous 5 jours posée par la base, relance automatique à J+3 (`fn_relancer_complements`), aucun rejet automatique ; retour à l'étape d'origine (`complement_requis → en_instruction`) et clôture motivée (`complement_requis → rejetee`) ; délai du catalogue suspendu pendant le complément (`fn_jours_suspendus`) ; RLS (l'usager ne voit et ne répond qu'à ses compléments) | Le schéma fourni ne prévoyait qu'un retour au dépôt, sans délai de réponse ni historique | `ComplementTest`, `RegleComplementTest`, `TachesPlanifieesTest` |
| V13 | `type_document_avis` : profils qui rendent un avis technique motivé, par document du catalogue (déduits de « instruit par ») ; profil de l'auteur conservé sur l'avis, un avis par profil, motif obligatoire ; la base refuse la décision tant qu'un avis requis manque (`fn_avis_manquants`) ; transition `avis_rendu → rejetee` | Les avis requis sont une donnée du catalogue, jamais codée en dur (même esprit que D4) | `AvisTest` |
| V14 | `piece_jointe.remplacee_le` / `remplacee_par` : une pièce envoyée en réponse à un complément remplace la pièce de même type ; l'ancienne reste consultable comme version précédente | Traçabilité des pièces, sans suppression physique | `ComplementTest` |
| V15 | Boîte d'envoi des notifications : essais, prochain essai, erreur, lecture ; RLS sur `notification` (le destinataire seul) ; table `scheduled_tasks` (db-scheduler) | Aucune notification perdue ; les notifications sont des données personnelles | `EnvoiNotificationsTest`, `PlanificateurTest` |
| V16 | `notification_evenement` (canaux par événement) et `fn_notifier` ; notification à chaque changement d'étape ; paiement à vérifier, remboursé, référence expirant à J-2 | Cahier des charges : « SMS et e-mail à chaque changement d'étape » ; coût des SMS (§3, point 22) | `EvenementsNotificationsTest` |
| V17 | `parametre_delai` et `fn_jours_traitement` : règle unique et paramétrable des délais (départ, pauses, seuil) | Le cahier des charges ne fixe pas ces règles (§3, points 17 à 21) | `DelaisTest`, `DansLeDelaiTest` |
| V18 | `version_document` : fiches des documents versionnées, proposées par l'administrateur, approuvées par le Ministre (droit `VALIDER_CATALOGUE`), appliquées par la base ; `titre_signataire` ; fiche en vigueur au dépôt figée sur la demande (`version_document_id`, `delai_jours`, `signataire_profil_id`) ; avis requis de la demande selon sa version (`fn_avis_requis`) ; l'application n'écrit plus la fiche directement | Cahier des charges : « paramétrés par l'Administrateur et approuvés par le Ministère » ; une approbation ne change pas les règles d'un dossier en cours | `FichesDocumentsTest` |
| V19 | Barème dans la version de fiche (`frais_dossier_gnf`, `droits_gnf`, `attestation_gnf`, `tarifs_date_effet`) ; à l'approbation, une version de `tarif` par montant changé, à sa date d'effet (au plus tôt le jour de l'approbation), au nom du Ministre ; un tarif approuvé à venir est remplacé (désactivé) par une approbation plus récente ; objets payés inchangés ; l'application n'écrit plus `tarif` | Cahier des charges : « tarifs versionnés, date d'entrée en vigueur, validation du Ministre avant publication » | `TarifsTest` |
| V20 | `version_workflow` et étapes versionnées (`workflow_etape.version`) ; modification par la seule fonction `fn_modifier_workflow` (droit `PARAMETRER` contrôlé en base, motif obligatoire, version refusée si rien ne change) ; `demande.workflow_version` (colonne du schéma fourni) posée au dépôt et figée ; audit des tables des workflows | Cahier des charges : « étapes, délais et paiements paramétrables par workflow » ; un changement n'affecte pas les demandes en cours | `WorkflowsTest` |
| V21 | Règle des délais (`parametre_delai`) et canaux des notifications (`notification_evenement`) modifiables par le seul administrateur (contrôle en base, `fn_parametre_controle`), audités ; au moins un canal par événement ; libellés des événements figés | Choix provisoires du porteur (points 17 à 22) réglables depuis l'application ; l'usager reste toujours informé | `ParametresTest` |
