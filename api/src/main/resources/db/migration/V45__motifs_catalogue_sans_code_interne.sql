-- e-mine · V45 — Motifs des versions publiées par V44 : sans référence interne au projet
-- (« décisions L7 », « US-02.11, B1c »), que l'administrateur et le Ministre ne connaissent pas
-- (charte T1, T6 ; relecture de la PR B1). Le motif est figé par trigger : reprise encadrée comme
-- V22 et V41.
ALTER TABLE version_document DISABLE TRIGGER USER;
UPDATE version_document
   SET motif = replace(replace(motif, ' (décisions L7 du 30/11/2026)', ''),
                       ' (US-02.11, B1c)', '')
 WHERE motif LIKE '%(décisions L7 du 30/11/2026)%' OR motif LIKE '%(US-02.11, B1c)%';
ALTER TABLE version_document ENABLE TRIGGER USER;
