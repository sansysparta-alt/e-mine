-- Lot 6-ter (porteur, 29/11/2026) : le profil s'appelle « Investisseur », et non « Investisseur
-- extérieur » (l'investisseur peut être guinéen ; une personne morale déclarera son organisation
-- au lot 7, US-01.9). Libellé seul : le code INVESTISSEUR et les droits ne changent pas.
UPDATE profil SET libelle = 'Investisseur' WHERE code = 'INVESTISSEUR';
