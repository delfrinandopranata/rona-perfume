-- A short note from an owner or manager to the people of one store, or to everyone when no place is named. It shows until its last day.
CREATE TABLE team_note(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT, text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 300), until TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX team_note_until ON team_note(entity,until);
