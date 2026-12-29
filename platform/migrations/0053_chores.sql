-- What a store does every day when it opens and closes, and who ticked it off on which day. A task that is taken off keeps its last day, so earlier days still add up.
CREATE TABLE chore(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, part TEXT NOT NULL CHECK(part IN ('open','close')), task TEXT NOT NULL CHECK(length(task) BETWEEN 1 AND 160), since TEXT NOT NULL, ended TEXT, staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX chore_place ON chore(entity,location);
CREATE TABLE chore_tick(
 entity TEXT NOT NULL, location TEXT NOT NULL, day TEXT NOT NULL, chore TEXT NOT NULL REFERENCES chore(id), staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 PRIMARY KEY(entity,location,day,chore)
) WITHOUT ROWID;
