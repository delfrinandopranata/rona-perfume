-- Things in a store that are broken: what it is, who repairs it and by when, and when it worked again.
CREATE TABLE fault(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, thing TEXT NOT NULL CHECK(length(thing) BETWEEN 1 AND 80), wrong TEXT NOT NULL CHECK(length(wrong) BETWEEN 1 AND 300), stops INTEGER NOT NULL CHECK(stops IN (0,1)), staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 repair TEXT CHECK(length(repair) BETWEEN 1 AND 160), ready TEXT, repair_by TEXT REFERENCES staff(id), repair_at INTEGER,
 fixed_by TEXT REFERENCES staff(id), fixed_at INTEGER, CHECK((repair IS NULL)=(ready IS NULL)), CHECK((repair IS NULL)=(repair_at IS NULL)), CHECK((fixed_by IS NULL)=(fixed_at IS NULL)),
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX fault_place ON fault(entity,location,fixed_at);
