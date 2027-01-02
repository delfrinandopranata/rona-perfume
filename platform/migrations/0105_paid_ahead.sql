-- Supplier money on a bank line that names no bill yet, with the note that says what it was for. It is empty for every other line, and once the bills are named.
ALTER TABLE bank_entry ADD COLUMN loose TEXT;
CREATE INDEX bank_loose ON bank_entry(entity) WHERE loose IS NOT NULL;
UPDATE bank_entry SET loose=COALESCE((SELECT j.memo FROM journal j WHERE j.entity=bank_entry.entity AND j.ref>='bank:'||bank_entry.id AND j.ref<'bank:'||bank_entry.id||';' AND j.reverses IS NULL ORDER BY j.at DESC,j.ref DESC LIMIT 1),'')
 WHERE state='matched' AND id NOT IN (SELECT paid FROM supplier_invoice WHERE paid IS NOT NULL) AND (SELECT sum(l.amount) FROM journal j JOIN journal_line l ON l.journal=j.id WHERE j.entity=bank_entry.entity AND j.ref>='bank:'||bank_entry.id AND j.ref<'bank:'||bank_entry.id||';' AND l.account='payable:supplier')<>0;
