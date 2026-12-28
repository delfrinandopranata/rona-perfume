-- Trade units that came back or were lost on the way, and deposits given back to trade customers.
ALTER TABLE trade_parcel ADD COLUMN back INTEGER NOT NULL DEFAULT 0;
CREATE TABLE trade_back(id TEXT PRIMARY KEY, entity TEXT NOT NULL, parcel TEXT NOT NULL REFERENCES trade_parcel(id), lot TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0), state TEXT NOT NULL CHECK(state IN ('sealed','opened','lost')), note TEXT NOT NULL, day TEXT NOT NULL, person TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX trade_back_parcel ON trade_back(parcel);
CREATE TABLE trade_refund(id TEXT PRIMARY KEY, entity TEXT NOT NULL, quote TEXT NOT NULL REFERENCES doc(id), amount INTEGER NOT NULL CHECK(amount>0), reason TEXT NOT NULL, day TEXT NOT NULL, person TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX trade_refund_quote ON trade_refund(entity,quote);
