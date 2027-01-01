-- What the team has to know about one order. Notes leave with the personal data of their order.
CREATE TABLE order_note(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), order_id TEXT NOT NULL REFERENCES orders(id), text TEXT NOT NULL CHECK(length(text) BETWEEN 1 AND 300), staff TEXT NOT NULL, at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX order_note_order ON order_note(order_id,at);
CREATE INDEX order_note_old ON order_note(entity,at);
