-- Leçon de recette L-02 (docs/09-lecons-recette.md) : libellés anglais des événements de
-- notification alignés sur le lexique (« request » pour une demande, « duties » pour les droits),
-- comme dans l'application et les modèles d'e-mails. V16 est fusionnée, d'où cette mise à jour.
UPDATE notification_evenement SET libelle_en = 'Request submitted' WHERE modele = 'DEMANDE_DEPOSEE';
UPDATE notification_evenement SET libelle_en = 'Favourable decision, duties due'
 WHERE modele = 'DECISION_DROITS';
UPDATE notification_evenement SET libelle_en = 'Request rejected' WHERE modele = 'DEMANDE_REJETEE';
