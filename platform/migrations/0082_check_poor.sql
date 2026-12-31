-- What the last check of a store found that needs work, until somebody has put it right. The next check of the store starts this list again.
CREATE TABLE check_poor(
 entity TEXT NOT NULL, location TEXT NOT NULL, id TEXT NOT NULL, point TEXT NOT NULL, note TEXT NOT NULL, at INTEGER NOT NULL, times INTEGER NOT NULL DEFAULT 1 CHECK(times>0), staff TEXT REFERENCES staff(id), righted INTEGER,
 PRIMARY KEY(entity,location,id), FOREIGN KEY(entity,location) REFERENCES location(entity,id), CHECK((staff IS NULL)=(righted IS NULL))
) WITHOUT ROWID;
CREATE INDEX check_poor_open ON check_poor(entity,location) WHERE righted IS NULL;
