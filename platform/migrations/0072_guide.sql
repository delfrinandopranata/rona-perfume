-- How the team does a job, step by step, for one store or for everybody.
CREATE TABLE guide(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), location TEXT, title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 80), steps TEXT NOT NULL CHECK(length(steps) BETWEEN 1 AND 3000), rev INTEGER NOT NULL DEFAULT 1, staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX guide_place ON guide(entity,location);
