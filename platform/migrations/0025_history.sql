-- Everyday screens must cost the same after years of sales. Measured with platform/tools/load.ts on 50,000 orders and 200,000 stock movements.
CREATE INDEX orders_recent ON orders(entity,at);
CREATE INDEX orders_customer ON orders(customer,at) WHERE customer IS NOT NULL;
CREATE INDEX orders_external ON orders(entity,at) WHERE pay='external';
CREATE INDEX orders_due ON orders(expires) WHERE state='open' AND expires IS NOT NULL;
CREATE INDEX hold_line ON hold(line);
CREATE INDEX approval_recent ON approval(entity,created);
CREATE INDEX customer_recent ON customer(entity,at);
CREATE INDEX rma_recent ON rma(entity,due);
CREATE INDEX shift_recent ON shift(entity,opened);
CREATE INDEX cash_move_shift ON cash_move(shift);
CREATE INDEX lot_recent ON lot(entity,received_at);
CREATE INDEX alias_target ON alias(target);
CREATE INDEX benefit_customer ON benefit(customer) WHERE customer IS NOT NULL;
CREATE INDEX benefit_expiry ON benefit(expires) WHERE state='granted';
CREATE INDEX benefit_redeemed ON benefit(entity) WHERE state='redeemed' AND kind='discovery';
CREATE INDEX journal_original ON journal(entity,original_ym) WHERE original_ym IS NOT NULL;
CREATE INDEX journal_sampling ON journal_line(journal) WHERE account='sampling';
CREATE INDEX tender_trade ON tender(entity) WHERE substr(note,1,6)='trade:';
-- The quantity is left out on purpose. A movement then writes no index row, only the first unit of a lot in a new place does.
CREATE INDEX stock_place ON stock(entity,location,bucket);
-- The same view, read from the lots to their stock, so that one product costs its own lots and not the whole company's stock.
DROP VIEW free_stock;
CREATE VIEW free_stock AS SELECT l.entity,s.location,l.sku,sum(s.qty) AS qty FROM lot l CROSS JOIN stock s ON s.entity=l.entity AND s.lot=l.id
 WHERE s.bucket='available' AND l.state='released' AND (l.expiry IS NULL OR l.expiry>unixepoch()*1000+2592000000) GROUP BY l.entity,s.location,l.sku;
-- Money received outside the till waits here until a bank entry covers it.
ALTER TABLE tender ADD COLUMN banked INTEGER NOT NULL DEFAULT 0;
UPDATE tender SET banked=COALESCE((SELECT sum(amount) FROM bank_match WHERE kind='tender' AND target=tender.id),0);
CREATE INDEX tender_unbanked ON tender(entity,at) WHERE state='confirmed' AND kind NOT IN ('cash','gift_value') AND banked<amount;
CREATE TRIGGER bank_match_tender AFTER INSERT ON bank_match WHEN new.kind='tender' BEGIN UPDATE tender SET banked=banked+new.amount WHERE id=new.target; END;
-- Running totals of records that are only ever added to, or that change state through one column. The triggers are the only writers.
CREATE TABLE running(entity TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('ledger','journal','points','benefit')), key TEXT NOT NULL, period TEXT NOT NULL DEFAULT '', n INTEGER NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY(entity,kind,key,period)) WITHOUT ROWID;
INSERT INTO running(entity,kind,key,period,n,amount) SELECT j.entity,'ledger',l.account,substr(j.day,1,7),count(*),sum(l.amount) FROM journal_line l JOIN journal j ON j.id=l.journal GROUP BY 1,3,4;
INSERT INTO running(entity,kind,key,period,n,amount) SELECT entity,'journal','',substr(day,1,7),count(*),0 FROM journal GROUP BY 1,4;
INSERT INTO running(entity,kind,key,period,n,amount) SELECT entity,'points',kind,'',count(*),sum(delta) FROM points GROUP BY 1,3;
INSERT INTO running(entity,kind,key,period,n,amount) SELECT entity,'benefit',kind||':'||state,'',count(*),sum(value) FROM benefit GROUP BY 1,3;
CREATE TRIGGER journal_line_running AFTER INSERT ON journal_line BEGIN
 INSERT INTO running(entity,kind,key,period,n,amount) SELECT j.entity,'ledger',new.account,substr(j.day,1,7),1,new.amount FROM journal j WHERE j.id=new.journal ON CONFLICT(entity,kind,key,period) DO UPDATE SET n=n+1,amount=amount+excluded.amount;
END;
CREATE TRIGGER journal_running AFTER INSERT ON journal BEGIN
 INSERT INTO running(entity,kind,key,period,n,amount) VALUES(new.entity,'journal','',substr(new.day,1,7),1,0) ON CONFLICT(entity,kind,key,period) DO UPDATE SET n=n+1;
END;
CREATE TRIGGER points_running AFTER INSERT ON points BEGIN
 INSERT INTO running(entity,kind,key,period,n,amount) VALUES(new.entity,'points',new.kind,'',1,new.delta) ON CONFLICT(entity,kind,key,period) DO UPDATE SET n=n+1,amount=amount+excluded.amount;
END;
CREATE TRIGGER benefit_running AFTER INSERT ON benefit BEGIN
 INSERT INTO running(entity,kind,key,period,n,amount) VALUES(new.entity,'benefit',new.kind||':'||new.state,'',1,new.value) ON CONFLICT(entity,kind,key,period) DO UPDATE SET n=n+1,amount=amount+excluded.amount;
END;
CREATE TRIGGER benefit_running2 AFTER UPDATE OF state ON benefit WHEN new.state<>old.state BEGIN
 UPDATE running SET n=n-1,amount=amount-old.value WHERE entity=old.entity AND kind='benefit' AND key=old.kind||':'||old.state AND period='';
 INSERT INTO running(entity,kind,key,period,n,amount) VALUES(new.entity,'benefit',new.kind||':'||new.state,'',1,new.value) ON CONFLICT(entity,kind,key,period) DO UPDATE SET n=n+1,amount=amount+excluded.amount;
END;
-- One finished copy of the shop's product list for each market. It can be deleted at any time.
CREATE TABLE shop_page(market TEXT PRIMARY KEY, entity TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL) WITHOUT ROWID;
