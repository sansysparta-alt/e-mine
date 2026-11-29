-- Leçon de recette L-02 (docs/09-lecons-recette.md) : en anglais, les droits (2e paiement) sont des
-- « duties », comme dans l'application et les modèles d'e-mails ; « fees » désigne les frais de
-- dossier. (« Application » → « Request » est déjà repris par V22.) Libellés figés par trigger
-- (V21) : reprise ponctuelle, comme V22.
ALTER TABLE notification_evenement DISABLE TRIGGER USER;
UPDATE notification_evenement SET libelle_en = 'Favourable decision, duties due'
 WHERE modele = 'DECISION_DROITS';
ALTER TABLE notification_evenement ENABLE TRIGGER USER;
