-- Days on which somebody asks not to work. No reason is asked for or kept.
CREATE TABLE day_off(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff(id), first TEXT NOT NULL, last TEXT NOT NULL CHECK(last>=first), at INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected')), answered_by TEXT REFERENCES staff(id), answered_at INTEGER, CHECK((state='pending')=(answered_at IS NULL)), CHECK((answered_by IS NULL)=(answered_at IS NULL))
) WITHOUT ROWID;
CREATE INDEX day_off_staff ON day_off(staff,last);
CREATE INDEX day_off_last ON day_off(entity,last);
CREATE INDEX day_off_open ON day_off(entity) WHERE state='pending';
