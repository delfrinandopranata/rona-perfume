-- Hours that were taken off the record because nobody worked them. The person sees what was there, who took it off and why.
CREATE TABLE attendance_gone(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff(id), day TEXT NOT NULL, came INTEGER NOT NULL, left_at INTEGER,
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 300), gone_by TEXT NOT NULL REFERENCES staff(id), gone_at INTEGER NOT NULL,
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX attendance_gone_place ON attendance_gone(entity,location,day);
