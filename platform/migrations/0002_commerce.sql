CREATE TABLE customer(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', contact_hash TEXT, contact_enc TEXT, contact_kind TEXT, verified INTEGER NOT NULL DEFAULT 0,
 token_hash TEXT, lang INTEGER NOT NULL DEFAULT 2, state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','erased','merged')), merged_into TEXT, at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX customer_contact ON customer(entity,contact_hash);
CREATE UNIQUE INDEX customer_token ON customer(token_hash) WHERE token_hash IS NOT NULL;
CREATE TABLE consent(seq INTEGER PRIMARY KEY, entity TEXT NOT NULL, customer TEXT NOT NULL REFERENCES customer(id), purpose TEXT NOT NULL CHECK(purpose IN ('marketing','reminder','journal','attribution')), channel TEXT NOT NULL CHECK(channel IN ('email','sms','whatsapp','none')), state TEXT NOT NULL CHECK(state IN ('granted','withdrawn')), policy TEXT NOT NULL, lang INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX consent_customer ON consent(customer,purpose,channel,seq);
CREATE TABLE suppression(entity TEXT NOT NULL, contact_hash TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(entity,contact_hash)) WITHOUT ROWID;

CREATE TABLE quote(id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, channel TEXT NOT NULL, fulfil TEXT NOT NULL, body TEXT NOT NULL, total INTEGER NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','used')), at INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX quote_expiry ON quote(expires);
CREATE TABLE orders(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), number TEXT NOT NULL, channel TEXT NOT NULL, origin TEXT NOT NULL, location TEXT NOT NULL, fulfil TEXT NOT NULL CHECK(fulfil IN ('pickup','delivery','counter','marketplace')),
 day TEXT NOT NULL, currency TEXT NOT NULL, total INTEGER NOT NULL CHECK(total>=0), tax INTEGER NOT NULL DEFAULT 0, fee INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL CHECK(state IN ('open','held','cancelled','expired','done')),
 pay TEXT NOT NULL CHECK(pay IN ('unpaid','part','paid','review','external')), customer TEXT, lookup_hash TEXT, ready_at INTEGER, expires INTEGER, version INTEGER NOT NULL DEFAULT 1, gift TEXT, person TEXT NOT NULL, exchange_of TEXT, at INTEGER NOT NULL,
 UNIQUE(entity,number), FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX orders_open ON orders(entity,state,at);
CREATE INDEX orders_day ON orders(entity,day);
CREATE INDEX orders_lookup ON orders(lookup_hash);
CREATE TABLE order_line(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, order_id TEXT NOT NULL REFERENCES orders(id), sku TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0), cancelled INTEGER NOT NULL DEFAULT 0, fulfilled INTEGER NOT NULL DEFAULT 0, returned INTEGER NOT NULL DEFAULT 0,
 unit INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0, net INTEGER NOT NULL CHECK(net>=0), tax INTEGER NOT NULL DEFAULT 0, snapshot TEXT NOT NULL,
 CHECK(cancelled>=0 AND fulfilled>=0 AND cancelled+fulfilled<=qty AND returned>=0 AND returned<=fulfilled)
) WITHOUT ROWID;
CREATE INDEX line_order ON order_line(order_id);
CREATE INDEX line_sku ON order_line(entity,sku);
CREATE TABLE hold(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, order_id TEXT NOT NULL, line TEXT NOT NULL REFERENCES order_line(id), lot TEXT NOT NULL, location TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>=0),
 state TEXT NOT NULL CHECK(state IN ('held','picked','released','done')), parcel TEXT
) WITHOUT ROWID;
CREATE INDEX hold_order ON hold(order_id);
CREATE INDEX hold_lot ON hold(entity,lot,state);

CREATE TABLE merchant(id TEXT PRIMARY KEY, entity TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('cash','transfer','qris','duitnow')), label TEXT NOT NULL, reference TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('active','paused'))) WITHOUT ROWID;
CREATE TRIGGER merchant_market BEFORE INSERT ON merchant WHEN (new.kind='qris' AND (SELECT market FROM entity WHERE id=new.entity)<>'ID') OR (new.kind='duitnow' AND (SELECT market FROM entity WHERE id=new.entity)<>'MY') BEGIN SELECT RAISE(ABORT,'MARKET'); END;
CREATE TABLE tender(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, order_id TEXT, merchant TEXT NOT NULL REFERENCES merchant(id), kind TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), currency TEXT NOT NULL,
 reference TEXT, state TEXT NOT NULL CHECK(state IN ('confirmed','review')), note TEXT NOT NULL DEFAULT '', shift TEXT, day TEXT NOT NULL, person TEXT NOT NULL, at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE UNIQUE INDEX tender_ref ON tender(entity,merchant,reference) WHERE reference IS NOT NULL;
CREATE INDEX tender_order ON tender(order_id);
CREATE INDEX tender_shift ON tender(shift);
CREATE TRIGGER tender_ceiling AFTER INSERT ON tender WHEN new.state='confirmed' BEGIN
 SELECT CASE WHEN (SELECT sum(amount) FROM tender WHERE order_id=new.order_id AND state='confirmed')>(SELECT total FROM orders WHERE id=new.order_id) THEN RAISE(ABORT,'OVERPAID') END; END;
CREATE TRIGGER tender_ceiling2 AFTER UPDATE OF state,order_id ON tender WHEN new.state='confirmed' BEGIN
 SELECT CASE WHEN (SELECT sum(amount) FROM tender WHERE order_id=new.order_id AND state='confirmed')>(SELECT total FROM orders WHERE id=new.order_id) THEN RAISE(ABORT,'OVERPAID') END; END;
CREATE TABLE refund(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, order_id TEXT NOT NULL REFERENCES orders(id), tender TEXT NOT NULL REFERENCES tender(id), rma TEXT, amount INTEGER NOT NULL CHECK(amount>0), state TEXT NOT NULL CHECK(state IN ('pending','confirmed','failed')),
 reference TEXT, reason TEXT NOT NULL, shift TEXT, day TEXT NOT NULL, at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX refund_tender ON refund(tender);
CREATE INDEX refund_order ON refund(order_id);
CREATE TRIGGER refund_ceiling AFTER INSERT ON refund BEGIN
 SELECT CASE WHEN (SELECT sum(amount) FROM refund WHERE tender=new.tender AND state<>'failed')>(SELECT amount FROM tender WHERE id=new.tender AND state='confirmed') OR NOT EXISTS(SELECT 1 FROM tender WHERE id=new.tender AND state='confirmed' AND order_id=new.order_id) THEN RAISE(ABORT,'REFUND_CEILING') END; END;
CREATE TABLE rma(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, order_id TEXT NOT NULL, line TEXT NOT NULL REFERENCES order_line(id), lot TEXT, qty INTEGER NOT NULL CHECK(qty>0), reason TEXT NOT NULL, seal TEXT NOT NULL CHECK(seal IN ('sealed','opened','unknown')),
 state TEXT NOT NULL CHECK(state IN ('requested','received','closed','refused')), disposition TEXT, value INTEGER NOT NULL, due INTEGER NOT NULL, at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX rma_line ON rma(line);
CREATE TRIGGER rma_ceiling AFTER INSERT ON rma BEGIN
 SELECT CASE WHEN (SELECT sum(qty) FROM rma WHERE line=new.line AND state<>'refused')>(SELECT fulfilled FROM order_line WHERE id=new.line) THEN RAISE(ABORT,'RETURN_CEILING') END; END;

CREATE TABLE till(id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, name TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE shift(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, till TEXT NOT NULL REFERENCES till(id), location TEXT NOT NULL, staff TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','variance','sealed')), day TEXT NOT NULL,
 float_amount INTEGER NOT NULL CHECK(float_amount>=0), counted INTEGER, expected INTEGER, note TEXT NOT NULL DEFAULT '', opened INTEGER NOT NULL, closed INTEGER
) WITHOUT ROWID;
CREATE UNIQUE INDEX shift_till ON shift(till) WHERE state='open';
CREATE UNIQUE INDEX shift_staff ON shift(staff) WHERE state='open';
CREATE TABLE cash_move(id TEXT PRIMARY KEY, entity TEXT NOT NULL, shift TEXT NOT NULL REFERENCES shift(id), kind TEXT NOT NULL CHECK(kind IN ('drop','paid_out','paid_in','late_adjust')), amount INTEGER NOT NULL, reason TEXT NOT NULL, person TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE basket(id TEXT PRIMARY KEY, entity TEXT NOT NULL, shift TEXT NOT NULL, location TEXT NOT NULL, body TEXT NOT NULL, expires INTEGER NOT NULL) WITHOUT ROWID;

CREATE TABLE parcel(id TEXT PRIMARY KEY, entity TEXT NOT NULL, order_id TEXT NOT NULL, lane TEXT, ext_package TEXT, state TEXT NOT NULL CHECK(state IN ('packed','label_unknown','labelled','accepted','delivered','failed','claim','cancelled')), tracking TEXT, evidence TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX parcel_order ON parcel(order_id);
CREATE TABLE pickup(order_id TEXT PRIMARY KEY, entity TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, used INTEGER NOT NULL DEFAULT 0, method TEXT NOT NULL DEFAULT 'token', note TEXT NOT NULL DEFAULT '') WITHOUT ROWID;

CREATE TABLE benefit(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('discovery','reward')), currency TEXT NOT NULL, value INTEGER NOT NULL CHECK(value>0), code_hash TEXT NOT NULL UNIQUE, own_only INTEGER NOT NULL,
 source_order TEXT NOT NULL, source_line TEXT NOT NULL, unit_no INTEGER NOT NULL, customer TEXT, expires INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('granted','redeemed','void','expired')), used_order TEXT, UNIQUE(source_line,unit_no)
) WITHOUT ROWID;
CREATE INDEX benefit_source ON benefit(source_order);
CREATE INDEX benefit_used ON benefit(used_order);
CREATE TABLE benefit_event(seq INTEGER PRIMARY KEY, benefit TEXT NOT NULL, kind TEXT NOT NULL, order_id TEXT, at INTEGER NOT NULL);
CREATE TABLE points(seq INTEGER PRIMARY KEY, entity TEXT NOT NULL, customer TEXT NOT NULL, delta INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('earned','spent','reversed','expired')), ref TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(kind,ref));
CREATE INDEX points_customer ON points(entity,customer);
CREATE TABLE sample_event(id TEXT PRIMARY KEY, entity TEXT NOT NULL, lot TEXT NOT NULL, ref TEXT NOT NULL, subject TEXT NOT NULL, campaign TEXT NOT NULL DEFAULT '', cost INTEGER NOT NULL, day TEXT NOT NULL) WITHOUT ROWID;
CREATE INDEX sample_subject ON sample_event(entity,subject,day);
CREATE TABLE tester(id TEXT PRIMARY KEY, entity TEXT NOT NULL, lot TEXT NOT NULL, location TEXT NOT NULL, opened INTEGER NOT NULL, check_at INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','disposed')), outcome TEXT NOT NULL DEFAULT '') WITHOUT ROWID;
CREATE TABLE wear_note(id TEXT PRIMARY KEY, entity TEXT NOT NULL, customer TEXT NOT NULL, scent TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', remind_at INTEGER, state TEXT NOT NULL CHECK(state IN ('saved','removed')), UNIQUE(customer,scent)) WITHOUT ROWID;
CREATE TABLE slot(id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, service TEXT NOT NULL CHECK(service IN ('consultation','refill')), starts INTEGER NOT NULL, langs TEXT NOT NULL, operator TEXT NOT NULL, capacity INTEGER NOT NULL CHECK(capacity>0), booked INTEGER NOT NULL DEFAULT 0 CHECK(booked>=0 AND booked<=capacity)) WITHOUT ROWID;
CREATE INDEX slot_time ON slot(entity,service,starts);
CREATE TABLE booking(id TEXT PRIMARY KEY, entity TEXT NOT NULL, slot TEXT NOT NULL REFERENCES slot(id), token_hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('confirmed','cancelled','attended')), at INTEGER NOT NULL) WITHOUT ROWID;
CREATE TRIGGER booking_take AFTER INSERT ON booking BEGIN UPDATE slot SET booked=booked+1 WHERE id=new.slot; END;
CREATE TRIGGER booking_free AFTER UPDATE OF state ON booking WHEN old.state='confirmed' AND new.state='cancelled' BEGIN UPDATE slot SET booked=booked-1 WHERE id=new.slot; END;
CREATE TABLE consign_statement(id TEXT PRIMARY KEY, entity TEXT NOT NULL, supplier TEXT NOT NULL, amount INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('paid')), day TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE consign_item(ref TEXT PRIMARY KEY, entity TEXT NOT NULL, supplier TEXT NOT NULL, lot TEXT NOT NULL, amount INTEGER NOT NULL, statement TEXT REFERENCES consign_statement(id), adjusts TEXT REFERENCES consign_statement(id), at INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX consign_due ON consign_item(entity,supplier,statement);
