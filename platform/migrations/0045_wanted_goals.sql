-- A product that a customer asked for at a till and could not get. Nothing here says who asked.
CREATE TABLE wanted(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, shift TEXT NOT NULL REFERENCES shift(id), location TEXT NOT NULL, sku TEXT NOT NULL REFERENCES sku(id),
 qty INTEGER NOT NULL CHECK(qty>0), at INTEGER NOT NULL, FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX wanted_at ON wanted(entity,at);
-- What a store wants to sell in one month, tax included, in whole rupiah or sen.
CREATE TABLE goal(
 entity TEXT NOT NULL, location TEXT NOT NULL, ym TEXT NOT NULL CHECK(ym GLOB '20[0-9][0-9]-[01][0-9]'), amount INTEGER NOT NULL CHECK(amount>0), person TEXT NOT NULL, at INTEGER NOT NULL,
 PRIMARY KEY(entity,ym,location), FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
