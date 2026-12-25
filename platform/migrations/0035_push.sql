-- Phones and tablets that asked to be told of a new order while they sleep. Additive: the older Worker never reads these tables.
-- One key pair signs the messages of the whole site. The private half and the day's signed passes are sealed with APP_KEY.
CREATE TABLE push_key(id INTEGER PRIMARY KEY CHECK(id=1), public TEXT NOT NULL, private_enc TEXT NOT NULL, passes_enc TEXT, at INTEGER NOT NULL);
-- A device belongs to the session that asked. `told` is the newest marketplace order it knows, and `due` is set while a message still has to go out.
CREATE TABLE push_device(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), staff TEXT NOT NULL REFERENCES staff(id), session TEXT NOT NULL, address_enc TEXT NOT NULL,
 told INTEGER NOT NULL, due INTEGER NOT NULL DEFAULT 0, fails INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL
) WITHOUT ROWID;
