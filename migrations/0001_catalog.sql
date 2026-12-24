-- A public demonstration with no accounts, orders, real identifiers or private prices.
CREATE TABLE pilot_offer (
 market TEXT NOT NULL CHECK(market IN ('ID','MY')),
 sku TEXT NOT NULL CHECK(sku IN ('S01','S02','S03','D01','P01','P02')),
 units INTEGER NOT NULL CHECK(typeof(units)='integer' AND units BETWEEN 0 AND 50),
 PRIMARY KEY(market,sku)
);
INSERT INTO pilot_offer(market,sku,units) VALUES
('ID','S01',7),('ID','S02',8),('ID','S03',5),('ID','D01',4),('ID','P01',2),('ID','P02',3),
('MY','S01',4),('MY','S02',6),('MY','S03',2),('MY','D01',5),('MY','P01',3);
