-- Whom a store calls when it needs help: a technician, the building's guard, the carrier's desk.
CREATE TABLE helper(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, helps TEXT NOT NULL CHECK(length(helps) BETWEEN 1 AND 80), name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 80), phone TEXT NOT NULL CHECK(length(phone) BETWEEN 6 AND 24), note TEXT CHECK(length(note) BETWEEN 1 AND 160), staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX helper_place ON helper(entity,location);
