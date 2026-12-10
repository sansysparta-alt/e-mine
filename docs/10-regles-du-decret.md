# Règles du décret D/2014/012 et décisions L7 : où elles vivent dans l'application

_Tableau établi à la clôture du lot 7 (05/12/2026, C3c). Chaque règle renvoie à l'écran qui la montre et au test qui la protège. Source des décisions : `docs/01` §3 (L7-Q2 à Q13). Une règle sans test en face est dite « sans test » : elle figure alors aux points ouverts de `docs/03` §10._

| Règle | Décision | Écran (qui la voit) | Test |
|---|---|---|---|
| 16 fiches du décret en 4 catégories, explosifs en 4 fiches par signataire | L7-Q2 | `/catalogue` (administrateur, Ministre) ; catalogue public du site | `CatalogueTest`, `FichesDocumentsTest`, `liste-catalogue.test.tsx` (site), `vitrine.spec.ts` |
| Sigle officiel affiché partout, codes techniques jamais renommés | L7-Q4 | listes, fiche de la demande, document délivré, vérification publique | `CatalogueTest`, `CircuitDecretTest`, `RegleFicheTest`, `DelivranceTest`, `JournalEncaissementsTest`, `journal.test.tsx` |
| Numérotation `<SIGLE>-AAAA-NNNN` pour les nouveaux documents, anciens inchangés | L7-Q4 | document délivré, vérification publique | `MigrationsTest` (V49) |
| Fiches hors décret : PEX et CAR retirées, demandes en cours à leur terme | L7-Q5 | `/catalogue`, listes des demandes (libellé de la fiche du dépôt, #164) | `CatalogueTest`, `listes.test.tsx` |
| Durée de validité gouvernée, « expiré » après la date de fin | L7-Q6 | fiche du catalogue, document délivré, vérification publique | `RegleValiditeTest`, `VerificationPubliqueTest`, `catalogue.test.tsx` |
| Date d'effet propre à chaque fiche, version « programmée » appliquée le jour venu | US-02.15 | formulaire et fiche du catalogue (carte « Version programmée ») | `TarifsTest`, `catalogue.test.tsx`, `catalogue.spec.ts` |
| Délais légaux par gouvernance seulement | L7-Q7 | `/workflows`, `/parametres` (administrateur, Ministre) | `WorkflowsTest`, `ParametresTest`, `workflow.test.tsx`, `parametres.test.tsx` |
| Référence du texte obligatoire pour un délai légal | L7-Q7 | `/parametres` | **sans test** : la source n'est contrôlée que pour les jours fériés (`ParametresTest`, `droits-feries.test.tsx`) |
| Délais internes réglés par le responsable du service, somme ≤ délai légal | L7-Q7 | `/delais-internes` (Directeur national des Mines, agent CPDM désigné) | `DelaisInternesTest`, `DelaisInternesApiTest`, `delais-internes.test.tsx` |
| Jours ouvrables et calendrier des jours fériés | L7-Q7 | `/parametres` (jours fériés) | `DelaisDroitsTest`, `ParametresTest`, `droits-feries.test.tsx` |
| Avis des instances sans compte enregistrés par le service instructeur, copie jointe | L7-Q8 | fiche de la demande, bloc des avis (CPDM, DNM) | `CircuitDecretTest`, `RegleCircuitInstancesTest`, `circuit-instances.test.tsx` |
| Avis conforme défavorable du Comité technique : rejet motivé seulement | L7-Q8 | décision du signataire | `CircuitDecretTest`, `prise-decision.test.tsx` |
| Parapheur du Secrétaire général avant la décision du Ministre ou du Président | L7-Q8 | file du Secrétaire général | `CircuitDecretTest`, `parcours-complet.spec.ts` |
| Titres signés par le Président : Conseil des ministres et décret enregistrés par la CPDM | L7-Q8 | fiche de la demande (CPDM) | `TitrePresidentielTest`, `RegleTitrePresidentielTest`, `titre-presidentiel.test.tsx`, `titre-par-decret.test.tsx` |
| Copie de l'AR portée au registre de la CPDM | L7-Q3 | `/registres` | `RegistresTest`, `tableau-registre.test.tsx` |
| Récépissé et registres CPDM et DNM | L7-Q3 | `/registres`, document délivré | `RegistresTest` |
| Actes signés publiés en notice seulement, jamais d'explosifs ni de substances chimiques, jamais de personne physique | L7-Q9 | `/actes-publies` du site | `ActesPublicsTest` (prouve l'absence de donnée personnelle), `liste-actes.test.tsx`, `vitrine.spec.ts` |
| Virement déclaré : le Responsable fiscal est prévenu sans attendre, par une seule notification groupée, sans décision automatique ni signal de retard | US-07.9 (porteur, 09/12/2026) | cloche et /notifications, carte « Virements à rapprocher » du tableau de bord fiscal | `VirementsARapprocherTest`, `journal.test.tsx`, `cible.test.ts` |
| Droit fixe sous 15 jours ouvrables : rappel puis signalement, jamais de décision automatique | L7-Q10 | accueil de l'usager, file du guichet | `DelaisDroitsTest`, `ParcoursDroitsTest`, `rejet-paiement-depasse.test.tsx` |
| Rejet motivé par la CPDM après le délai | L7-Q10 | fiche de la demande (guichet) | `DelaisDroitsTest`, `rejet-paiement-depasse.test.tsx` |
| PESI : actionnaires obligatoires, la CPDM confirme le contrôle | L7-Q11 | « Mon organisation », dépôt | `OrganisationTest`, `organisation.test.tsx` |
| Statuts et extrait RCCM obligatoires au dépôt d'une personne morale, pièce manquante nommée | L7-Q12 | dépôt, « Mon organisation » | `OrganisationTest`, `depot-demande.test.tsx`, `parcours-complet.spec.ts` |
| Documents réservés aux personnes morales | L7-Q13 | — | **sans test** : liste provisoire, en attente de confirmation du responsable du cahier des charges |
