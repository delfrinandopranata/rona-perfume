-- Guests who wait for their turn in a busy store. Each gets a number for the day, and nobody writes down a name.
CREATE TABLE waiting(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL CHECK(n>0), party INTEGER NOT NULL CHECK(party BETWEEN 1 AND 6), want TEXT NOT NULL CHECK(want IN ('advice','gift','order')), at INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','called','served','left')), called_at INTEGER, staff TEXT REFERENCES staff(id), ended_at INTEGER, FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE UNIQUE INDEX waiting_number ON waiting(entity,location,day,n);
