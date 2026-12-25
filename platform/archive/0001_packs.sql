-- The second database. It holds finished packs of old records, each with the digest that the main database wrote down for it.
CREATE TABLE pack(id INTEGER PRIMARY KEY, entity TEXT NOT NULL, kind TEXT NOT NULL, lo INTEGER, hi INTEGER, first TEXT NOT NULL, last TEXT NOT NULL, n INTEGER NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
-- Which packs mention a lot, an object, a request, or an account in a month. The key is a short number, so two names can share one: the reader checks the rows.
CREATE TABLE find(kind TEXT NOT NULL, h INTEGER NOT NULL, pack INTEGER NOT NULL, PRIMARY KEY(kind,h,pack)) WITHOUT ROWID;
CREATE INDEX find_pack ON find(pack);
