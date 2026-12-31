-- A note can ask its readers to confirm that they have read it. Each person confirms once.
ALTER TABLE team_note ADD COLUMN confirm INTEGER NOT NULL DEFAULT 0 CHECK(confirm IN (0,1));
CREATE TABLE note_seen(
 note TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 PRIMARY KEY(note,staff)
) WITHOUT ROWID;
