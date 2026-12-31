-- What customers ask for and the company does not sell, how often, and what was decided about it. It names no customer.
CREATE TABLE wish(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), same TEXT NOT NULL, thing TEXT NOT NULL CHECK(length(thing) BETWEEN 1 AND 80), at INTEGER NOT NULL,
 answer TEXT CHECK(answer IN ('here','plan','no')), said TEXT CHECK(length(said)<=120), answered_by TEXT REFERENCES staff(id), answered_at INTEGER,
 CHECK((answer IS NULL)=(answered_at IS NULL) AND (answer IS NULL)=(answered_by IS NULL)), UNIQUE(entity,same)
) WITHOUT ROWID;
CREATE TABLE wish_ask(
 id TEXT PRIMARY KEY, wish TEXT NOT NULL REFERENCES wish(id), entity TEXT NOT NULL, location TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX wish_ask_at ON wish_ask(entity,at);
CREATE INDEX wish_ask_wish ON wish_ask(wish,at);
