-- Local SQLite harness only. For D1 use a server-prepared atomic batch with statement guards.
CREATE TABLE listing(
 market TEXT, provider TEXT, shop TEXT, origin TEXT, listing TEXT, sku TEXT NOT NULL,
 PRIMARY KEY(market,provider,shop,origin,listing)
) WITHOUT ROWID;
CREATE TABLE balance(
 market TEXT, sku TEXT, free INTEGER NOT NULL CHECK(free>=0), held INTEGER NOT NULL CHECK(held>=0),
 PRIMARY KEY(market,sku)
) WITHOUT ROWID;
CREATE TABLE receipt(
 market TEXT, provider TEXT, shop TEXT, order_id TEXT, line_id TEXT,
 origin TEXT NOT NULL, sku TEXT NOT NULL, units INTEGER NOT NULL CHECK(units>0),
 fingerprint TEXT NOT NULL, PRIMARY KEY(market,provider,shop,order_id,line_id)
) WITHOUT ROWID;
CREATE TABLE events(seq INTEGER PRIMARY KEY,market TEXT,sku TEXT,units INTEGER);
CREATE TRIGGER reserve AFTER INSERT ON receipt BEGIN
 UPDATE balance SET free=free-new.units,held=held+new.units
 WHERE market=new.market AND sku=new.sku AND free>=new.units;
 SELECT CASE WHEN changes()<>1 THEN RAISE(ABORT,'STOCK') END;
 INSERT INTO events(market,sku,units) VALUES(new.market,new.sku,new.units);
END;
INSERT INTO balance VALUES ('ID','S01',7,0),('MY','S01',4,0);
INSERT INTO listing VALUES
 ('ID','shopee','alpha','shopee','I1','S01'),
 ('MY','shopee','beta','shopee','M1','S01'),
 ('ID','lazada','alpha','lazada','I2','S01'),
 ('MY','lazada','beta','lazada','M2','S01'),
 ('ID','tt-id','alpha','tokopedia','I3','S01'),
 ('ID','tt-id','alpha','tiktok','I4','S01'),
 ('MY','tt-my','beta','tiktok','M4','S01'),
 ('ID','blibli','alpha','blibli','I5','S01');
