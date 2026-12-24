-- What was in a tax document at the moment a person filed it. Later handovers, returns or edits never change it.
CREATE TABLE filing_packet(doc TEXT PRIMARY KEY REFERENCES doc(id), entity TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
CREATE TRIGGER filing_packet_keep BEFORE UPDATE ON filing_packet BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
-- The unit price of a trade parcel. It follows the tier of the units reserved, and stays put once the parcel is sent.
-- Empty on older parcels, which keep the price of their quote line.
ALTER TABLE trade_parcel ADD COLUMN unit INTEGER;
-- Proof that the recipient has the parcel: who signed, or the courier's reference. Never an address.
ALTER TABLE trade_parcel ADD COLUMN delivered TEXT;
ALTER TABLE trade_parcel ADD COLUMN delivered_at INTEGER;
