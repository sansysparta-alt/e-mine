# Parcours de démonstration

Un seul parcours, une dizaine d'étapes, du dépôt d'une demande au document vérifié par le public. Il reprend, étape pour étape, le test `tests/e2e/specs/parcours-complet.spec.ts` (US-07.4) ; chaque étape a été relue contre ce test, le seed (`db/seed/01-personas.sql`) et les textes de l'interface (`apps/app/messages/fr.json`).

## Avant de commencer

- Services démarrés : `pnpm infra:up`, puis `pnpm dev` (API 8080, site 3000, application 3001, simulateur TrésorPay 8090). Mailpit (`http://localhost:8025`) montre les e-mails et SMS simulés.
- Personas : `pnpm db:seed` (puis `pnpm db:demo` pour l'activité de démonstration). Tous les comptes ont le **mot de passe commun lu dans la variable `DEMO_PASSWORD` du fichier `.env`** (non versionné) ; l'identifiant est l'e-mail.
- **Code de connexion** (US-01.8) : le Guichet (Camara), le Directeur national, le Ministre (Soumah) et le Secrétaire général (Touré) saisissent, après leur mot de passe, un code à 8 chiffres reçu par e-mail et lu dans Mailpit (valable 5 minutes, 3 essais). Pour une démonstration sans code : `DOUBLE_AUTH_ACTIVE=false` dans `.env`, puis `pnpm infra:keycloak:reset`.
- Signature : `pnpm signature:certificat` une fois (certificat de démonstration, exclu de Git) ; `SIGNATURE_MODE=pkcs12`.
- **Relevé d'exemple** : `RELEVE_EXEMPLE_ACTIF=false` par défaut (`.env.example`, `application.yaml`), donc en recette et en production. Ne le mettre à `true` dans `.env` (puis redémarrer l'API) que pour l'étape 4 bis ; **le remettre à `false` juste après**.
- Pour repartir d'un état propre : voir « Remise à l'état de départ » en fin de document.

## Les comptes (seed)

| Rôle dans le parcours | Persona | E-mail |
|---|---|---|
| Demandeur (Horizon Invest) | Fodé Bangoura, investisseur | `f.bangoura@horizon-invest.test` |
| Guichet unique (CPDM) | Aïcha Camara | `a.camara@e-mine.test` |
| Direction nationale des Mines | Nènè Sow | `n.sow@e-mine.test` |
| Géologue | Moussa Keïta | `m.keita@e-mine.test` |
| Secrétaire général | Saran Touré | `s.toure@e-mine.test` |
| Ministre (signataire du PR) | Ibrahima Soumah | `i.soumah@e-mine.test` |
| Responsable fiscal | Mariama Diallo | `m.diallo@e-mine.test` |
| Administrateur technique | Ousmane Bah | `o.bah@e-mine.test` |

L'application est sur `http://localhost:3001` (connexion Keycloak), le site public sur `http://localhost:3000`.

## Le parcours

| # | Persona | URL | Ce qu'on doit voir |
|---|---|---|---|
| 1 | Bangoura, puis Camara | `/organisation` (Bangoura : joindre « Statuts » et « Extrait du RCCM ») ; `/organisations` (Camara : ouvrir Horizon, « Vérifier l'organisation », « Confirmer la vérification ») | Pièces jointes ; le bouton de vérification disparaît une fois l'organisation vérifiée. Sans les deux pièces, le dépôt d'une personne morale est refusé (L7-Q12). |
| 2 | Bangoura | `/demandes/nouvelle` : choisir le permis de recherche (code PRE), « Enregistrer et continuer », joindre les 3 pièces (Programme de travaux, Capacités financières, Périmètre), cocher la déclaration sur l'honneur, « Déposer ma demande » | Fiche `DEM-AAAA-NNNNNN` ; frise « Suivi de la demande » : étape « Paiement des frais » avec « à vous d'agir ». |
| 3 | Bangoura | `/demandes/<id>` : « Payer les frais de dossier », TrésorPay, « avec TrésorPay » ; sur le simulateur (`localhost:8090/payer/…`), « Payer » | « Paiement confirmé », reçu `REC-AAAA-NNNNNN` ; le dossier passe au guichet. |
| 4 | Bangoura (variante), Diallo | Même fiche : choisir « Virement bancaire », déclarer le virement avec le justificatif ; Diallo : `/releves`, importer un relevé | Coordonnées du compte fictif et référence `PAY-AAAA-NNNNNN` valable 7 jours ; paiement « en cours de vérification » jusqu'au relevé. **4 bis** : avec `RELEVE_EXEMPLE_ACTIF=true`, « Télécharger un relevé d'exemple » (une ligne conforme par virement déclaré en attente), puis « Importer et rapprocher » : le paiement passe à payé. Remettre ensuite la variable à `false`. |
| 5 | Camara | `/a-traiter` (action « À examiner »), puis `/demandes/<id>?file=a-examiner` : cocher les deux vérifications, « Déclarer recevable » | « Demande … déclarée recevable : elle part à l'instruction technique ». |
| 6 | Sow, puis Keïta | Cloche, puis `/a-traiter?groupe=avis-a-rendre` ; fiche : « Favorable », motivation, « Enregistrer mon avis » | « Avis enregistré pour la demande … » ; chacun voit « Avis à rendre » dans sa file. |
| 7 | Camara, puis Touré | Camara : `/demandes/<id>` enregistre l'avis du Comité technique des titres et du Service juridique (date, motif, copie signée) ; Touré : `/demandes/<id>?file=au-parapheur`, « Transmettre au signataire » (ou « Renvoyer au service instructeur » avec motif) | Titre « Avis des instances consultées (2/2) » ; « Demande … transmise au signataire ». Raccourci : `pnpm db:demo` crée deux dossiers de Kadiatou Sylla (PR et AECT) déjà à cette étape. |
| 8 | Soumah, puis Bangoura | Soumah : `/demandes/<id>?file=tout`, « Décision favorable », « Enregistrer la décision… », « Confirmer la décision » ; Bangoura : « Payer les droits » (6 000 000 GNF pour le PR) | « Avis techniques (2/2) » affichés au Ministre ; « Décision favorable enregistrée… » ; paiement des droits confirmé. |
| 9 | Soumah | `/demandes/<id>?file=a-signer`, « Signer et délivrer… » puis « Signer et délivrer » | « Document PR-AAAA-NNNN signé et délivré pour la demande … ». Le signataire est celui du catalogue (D4), pas un nom codé. |
| 10 | Bangoura, puis un visiteur sans compte | `/demandes/<id>` : « Voir le document » (lecteur PDF, « Page 1 sur N »), lien « Page de vérification » ; puis `http://localhost:3000/verifier/<code>` dans une fenêtre privée | Statut « Valide » ; PDF signé avec QR ; la page publique affiche « Document authentique » sans le nom du demandeur. |
| 11 | Bah, puis Soumah | **Date d'effet (US-02.15).** Bah : `/catalogue`, une fiche (ex. CCC), « Proposer une modification », changer le délai cible, remplir « Date d'effet » à une **date future**, motif, « Soumettre au Ministre » ; Soumah : « modifications à valider », la fiche, « Valider », « Confirmer la validation » | Après validation : carte « Version N programmée — S'appliquera le JJ/MM/AAAA » ; la **fiche en vigueur ne change pas** avant cette date, puis la version programmée s'applique d'elle-même : effective à la date d'effet à la lecture, et la tâche horaire (db-scheduler) aligne ensuite l'état de la fiche ; les demandes déjà déposées gardent la fiche de leur dépôt. La date d'effet ne peut pas précéder le jour de la validation. |

Option (bonus) : la Brigade (`a.conde@e-mine.test`) signale le document dans `/controle-documents` ; le Ministre le révoque depuis `/signalements` ; la page publique affiche alors « NON VALIDE ».

Règles du décret montrées par ce parcours et tests qui les protègent : `docs/10-regles-du-decret.md` (date d'effet : `TarifsTest`, `catalogue.test.tsx`, `catalogue.spec.ts`).

## Remise à l'état de départ

Le script travaille **uniquement** sur la base dédiée `emine_demo` ; il refuse toute autre base, dont `emine`, et toute valeur de `DEMO_DB` qui ne finit pas par `_demo`. Il demande de taper le nom de la base (`--oui` pour un script). Rien d'autre n'est supprimé ; Keycloak n'est pas touché.

1. `pnpm db:demo:reset` : supprime puis recrée `emine_demo` (rôles, extensions et schéma d'après `db/bootstrap`). PostgreSQL doit tourner (`pnpm infra:up`).
2. Démarrer l'API avec `DB_URL=jdbc:postgresql://localhost:5432/emine_demo` : Flyway applique les migrations au démarrage. Puis l'arrêter.
3. `pnpm db:demo:reset -- --charger` : recharge `db/seed` puis `db/demo` dans `emine_demo`.
4. Redémarrer l'API sur `emine_demo` pour la démonstration ; revenir à la base `emine` en retirant `DB_URL`.

Les comptes Keycloak du realm sont ceux de la base de développement (mêmes identifiants `keycloak_id` que le seed) : aucune remise à zéro de Keycloak n'est nécessaire.

## Limites connues

- **L7-Q13** (`docs/01`) : la liste des documents réservés aux personnes morales est **provisoire**, en attente de la confirmation du responsable du cahier des charges. Aujourd'hui, un demandeur sans organisation déclarée dépose sans statuts ni extrait RCCM, quel que soit le document ; seul le PESI impose l'organisation (L7-Q11). Pas de test sur ce point.
- Durées de validité du PR, du CM et de l'AR « à confirmer » (pages 11 à 56 du décret manquantes) ; délai interne de la CPDM : valeur provisoire.
- Format réel du relevé bancaire et convention TrésorPay : à obtenir de la banque et du Trésor ; TrésorPay, SMS et signature sont simulés (D5).
- Les avis des instances sans compte (Comité technique, Service juridique) sont saisis par l'agent ; rien n'est inventé par le système.
