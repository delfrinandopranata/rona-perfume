-- When each person started and stopped work. The day is that of the store's own clock at the start. A correction keeps the first times beside the new ones.
CREATE TABLE attendance(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff(id), day TEXT NOT NULL, came INTEGER NOT NULL, left_at INTEGER CHECK(left_at>came),
 first_came INTEGER, first_left INTEGER, fixed_by TEXT REFERENCES staff(id), fixed_at INTEGER,
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX attendance_place ON attendance(entity,location,day);
CREATE INDEX attendance_staff ON attendance(staff,came);
CREATE INDEX attendance_open ON attendance(entity,came) WHERE left_at IS NULL;
