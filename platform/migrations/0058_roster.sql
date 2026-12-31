-- Who works when in a store. The day and the hours are those of the store's own clock.
CREATE TABLE roster(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff(id), day TEXT NOT NULL, begins TEXT NOT NULL, until TEXT NOT NULL CHECK(until>begins), planned_by TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX roster_place ON roster(entity,location,day);
CREATE INDEX roster_staff ON roster(staff,day);
