-- A task for one day, given to everybody in a store or to one person. The daily checklist holds what comes back every day.
CREATE TABLE errand(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, task TEXT NOT NULL CHECK(length(task) BETWEEN 1 AND 300), due TEXT NOT NULL, staff TEXT REFERENCES staff(id), given_by TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 done_by TEXT REFERENCES staff(id), done_at INTEGER, FOREIGN KEY(entity,location) REFERENCES location(entity,id), CHECK((done_by IS NULL)=(done_at IS NULL))
) WITHOUT ROWID;
CREATE INDEX errand_place ON errand(entity,location,done_at);
CREATE INDEX errand_open ON errand(entity,due) WHERE done_at IS NULL;
