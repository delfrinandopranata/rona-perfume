-- Digital gift value. What a holder can still spend is the sum of its entries, and it can never go below zero.
CREATE TABLE gift_value(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), approval TEXT NOT NULL REFERENCES doc(id), tender TEXT NOT NULL UNIQUE REFERENCES tender(id), location TEXT NOT NULL, shift TEXT NOT NULL REFERENCES shift(id),
 currency TEXT NOT NULL, value INTEGER NOT NULL CHECK(typeof(value)='integer' AND value>0), code_hash TEXT NOT NULL UNIQUE, expires INTEGER, at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX gift_value_entity ON gift_value(entity,at);
CREATE TABLE gift_value_entry(
 seq INTEGER PRIMARY KEY, gift TEXT NOT NULL REFERENCES gift_value(id), kind TEXT NOT NULL CHECK(kind IN ('sold','used','returned','cancelled')), amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount<>0 AND (amount>0)=(kind IN ('sold','returned'))),
 ref TEXT NOT NULL, person TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(kind,ref)
);
CREATE INDEX gift_value_entry_gift ON gift_value_entry(gift);
CREATE TRIGGER gift_value_floor AFTER INSERT ON gift_value_entry BEGIN
 SELECT CASE WHEN (SELECT sum(amount) FROM gift_value_entry WHERE gift=new.gift) NOT BETWEEN 0 AND (SELECT value FROM gift_value WHERE id=new.gift) THEN RAISE(ABORT,'GIFT_BALANCE') END; END;
CREATE TRIGGER gift_value_keep BEFORE UPDATE ON gift_value_entry BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TRIGGER gift_value_keep2 BEFORE DELETE ON gift_value_entry BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
