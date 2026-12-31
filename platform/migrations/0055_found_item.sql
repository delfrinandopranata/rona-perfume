-- Things that customers left in a store: what it is, where it is kept, and how it ended. Nothing about the person who lost it is kept.
CREATE TABLE found_item(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, thing TEXT NOT NULL CHECK(length(thing) BETWEEN 1 AND 160), kept TEXT NOT NULL CHECK(length(kept) BETWEEN 1 AND 80), staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 ended TEXT CHECK(ended IN ('returned','police','cleared')), ended_by TEXT REFERENCES staff(id), ended_at INTEGER, CHECK((ended IS NULL)=(ended_at IS NULL)),
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX found_item_place ON found_item(entity,location,ended_at);
