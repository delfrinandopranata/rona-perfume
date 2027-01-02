-- A bill paid in parts: the bill keeps what is still open, and each part that was paid is a row of its own that names it.
ALTER TABLE supplier_invoice ADD COLUMN part_of TEXT;
CREATE INDEX supplier_invoice_part ON supplier_invoice(part_of) WHERE part_of IS NOT NULL;
