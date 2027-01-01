-- When goods left for another place. Until now only the stock ledger knew it, so the work list could not tell a fresh transfer from a lost one.
ALTER TABLE transfer ADD COLUMN sent_at INTEGER;
UPDATE transfer SET sent_at=(SELECT min(m.at) FROM movement m INDEXED BY movement_ref WHERE m.entity=transfer.entity AND m.ref=transfer.id AND m.to_bucket='transit') WHERE state='sent';
