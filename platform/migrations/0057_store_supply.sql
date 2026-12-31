-- What a store uses up besides its goods, such as bags and paper: how much is left, and whether more is ordered.
CREATE TABLE store_supply(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, thing TEXT NOT NULL CHECK(length(thing) BETWEEN 1 AND 80), level TEXT NOT NULL CHECK(level IN ('enough','low','out')), staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 ordered_by TEXT REFERENCES staff(id), ordered_at INTEGER, CHECK((ordered_by IS NULL)=(ordered_at IS NULL)), CHECK(level<>'enough' OR ordered_at IS NULL),
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX store_supply_place ON store_supply(entity,location);
-- The start page asks only for what still waits for somebody.
CREATE INDEX store_supply_short ON store_supply(entity) WHERE level<>'enough' AND ordered_at IS NULL;
CREATE INDEX fault_open ON fault(entity) WHERE fixed_at IS NULL;
