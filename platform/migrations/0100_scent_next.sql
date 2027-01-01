-- A change of a fragrance that is on sale. It waits here until someone publishes it, so the shop and the till keep the approved words until then.
CREATE TABLE scent_next(
 scent TEXT PRIMARY KEY REFERENCES scent(id), id TEXT NOT NULL UNIQUE, data TEXT NOT NULL CHECK(json_valid(data)), staff TEXT NOT NULL, at INTEGER NOT NULL
) WITHOUT ROWID;
