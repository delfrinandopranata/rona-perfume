-- A supplier invoice is a bill until a bank line pays it. An amount of 0 means that it was withdrawn.
ALTER TABLE supplier_invoice ADD COLUMN id TEXT NOT NULL DEFAULT '';
ALTER TABLE supplier_invoice ADD COLUMN due TEXT;
ALTER TABLE supplier_invoice ADD COLUMN at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE supplier_invoice ADD COLUMN paid TEXT;
UPDATE supplier_invoice SET id='si_'||lower(hex(randomblob(12))),at=CAST(strftime('%s','now') AS INTEGER)*1000;
CREATE UNIQUE INDEX supplier_invoice_id ON supplier_invoice(id);
CREATE INDEX supplier_invoice_open ON supplier_invoice(entity,due) WHERE paid IS NULL AND amount>0;
