-- RONA private operations. Every row is scoped to a seller entity. Money is whole rupiah or sen. Time is UTC ms.
CREATE TABLE entity(
 id TEXT PRIMARY KEY, name TEXT NOT NULL, market TEXT NOT NULL CHECK(market IN ('ID','MY')),
 currency TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','suspended')),
 CHECK((market='ID' AND currency='IDR') OR (market='MY' AND currency='MYR'))
) WITHOUT ROWID;
CREATE TABLE location(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('store','warehouse')), tz TEXT NOT NULL,
 pickup_capacity INTEGER NOT NULL DEFAULT 20 CHECK(pickup_capacity>=0), state TEXT NOT NULL DEFAULT 'active',
 UNIQUE(entity,id)
) WITHOUT ROWID;
CREATE TABLE store_source(
 entity TEXT NOT NULL, store TEXT NOT NULL, warehouse TEXT NOT NULL, PRIMARY KEY(entity,store,warehouse),
 FOREIGN KEY(entity,store) REFERENCES location(entity,id), FOREIGN KEY(entity,warehouse) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE TABLE setting(entity TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(entity,key)) WITHOUT ROWID;
CREATE TABLE counter(entity TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(entity,kind)) WITHOUT ROWID;
-- Launch switches are append-only versions. The highest seq per scope is in force.
CREATE TABLE launch_switch(
 seq INTEGER PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), scope TEXT NOT NULL CHECK(scope IN ('sku','house','channel','capability')),
 target TEXT NOT NULL, channel TEXT NOT NULL DEFAULT '*', state TEXT NOT NULL CHECK(state IN ('open','held')), starts INTEGER NOT NULL,
 reason TEXT NOT NULL CHECK(length(trim(reason))>2), owner TEXT NOT NULL, evidence TEXT NOT NULL DEFAULT '', review_at INTEGER
);
CREATE INDEX switch_scope ON launch_switch(entity,scope,target,channel,seq);
CREATE VIEW held_scope AS SELECT entity,scope,target,channel FROM launch_switch s
 WHERE seq=(SELECT max(seq) FROM launch_switch t WHERE t.entity=s.entity AND t.scope=s.scope AND t.target=s.target AND t.channel=s.channel AND t.starts<=CAST(unixepoch('subsec')*1000 AS INTEGER)) AND state='held';
CREATE TABLE alias(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('barcode','supplier','merchant','external')),
 value TEXT NOT NULL CHECK(typeof(value)='text'), target TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('active','review','retired'))
) WITHOUT ROWID;
CREATE INDEX alias_value ON alias(entity,kind,value);

-- Identity
CREATE TABLE staff(
 id TEXT PRIMARY KEY, person TEXT NOT NULL, entity TEXT NOT NULL REFERENCES entity(id), handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('invited','active','recovering','suspended')), key_hash TEXT, totp TEXT, totp_last INTEGER NOT NULL DEFAULT 0,
 recovery_hash TEXT, factor_at INTEGER, lang INTEGER NOT NULL DEFAULT 2
) WITHOUT ROWID;
CREATE INDEX staff_entity ON staff(entity);
CREATE TABLE staff_grant(staff TEXT NOT NULL REFERENCES staff(id), role TEXT NOT NULL, location TEXT NOT NULL DEFAULT '*', PRIMARY KEY(staff,role,location)) WITHOUT ROWID;
CREATE TABLE invite(hash TEXT PRIMARY KEY, staff TEXT NOT NULL REFERENCES staff(id), expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
CREATE TABLE session(
 hash TEXT PRIMARY KEY, staff TEXT NOT NULL REFERENCES staff(id), created INTEGER NOT NULL, expires INTEGER NOT NULL, seen INTEGER NOT NULL,
 step_up INTEGER NOT NULL DEFAULT 0, revoked INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE INDEX session_staff ON session(staff);
CREATE TABLE throttle(k TEXT PRIMARY KEY, bucket INTEGER NOT NULL, n INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE idem(scope TEXT NOT NULL, op TEXT NOT NULL, k TEXT NOT NULL, digest TEXT NOT NULL, result TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(scope,op,k)) WITHOUT ROWID;
CREATE TABLE approval(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, op TEXT NOT NULL, object TEXT NOT NULL, digest TEXT NOT NULL, input TEXT NOT NULL, summary TEXT NOT NULL,
 requester TEXT NOT NULL, requester_staff TEXT NOT NULL, approver TEXT, state TEXT NOT NULL CHECK(state IN ('pending','used','rejected','expired')),
 created INTEGER NOT NULL, expires INTEGER NOT NULL, result TEXT,
 CHECK(approver IS NULL OR approver<>requester)
) WITHOUT ROWID;
CREATE INDEX approval_open ON approval(entity,state);
CREATE TABLE audit(
 seq INTEGER PRIMARY KEY, id TEXT NOT NULL, at INTEGER NOT NULL, entity TEXT NOT NULL, person TEXT NOT NULL, op TEXT NOT NULL, object TEXT NOT NULL,
 reason TEXT NOT NULL DEFAULT '', revision INTEGER, detail TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX audit_object ON audit(entity,object,seq);
CREATE TRIGGER audit_keep BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TRIGGER audit_keep2 BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TABLE audit_seal(upto INTEGER PRIMARY KEY, digest TEXT NOT NULL, at INTEGER NOT NULL);

-- Reviewed records: dossiers, claims, rights, briefs, campaigns, cases. Structure and transitions live in server/kinds.ts.
CREATE TABLE doc(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), kind TEXT NOT NULL, subject TEXT NOT NULL DEFAULT '', state TEXT NOT NULL,
 rev INTEGER NOT NULL, live_rev INTEGER, data TEXT NOT NULL CHECK(json_valid(data)), expires INTEGER, editor TEXT NOT NULL, reviewer TEXT, updated INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX doc_kind ON doc(entity,kind,state,subject);
CREATE INDEX doc_subject ON doc(entity,subject,kind);
CREATE TABLE doc_rev(id TEXT NOT NULL REFERENCES doc(id), rev INTEGER NOT NULL, state TEXT NOT NULL, data TEXT NOT NULL, person TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, PRIMARY KEY(id,rev,at,state)) WITHOUT ROWID;

-- Catalogue
CREATE TABLE house(id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('own','partner'))) WITHOUT ROWID;
CREATE TABLE scent(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, house TEXT NOT NULL REFERENCES house(id), name TEXT NOT NULL, slug TEXT NOT NULL, family TEXT NOT NULL CHECK(family IN ('fresh','floral','woody','amber','mixed')),
 concentration TEXT NOT NULL, intensity INTEGER NOT NULL CHECK(intensity BETWEEN 1 AND 5), brightness INTEGER NOT NULL DEFAULT 3, warmth INTEGER NOT NULL DEFAULT 3,
 perfumer TEXT NOT NULL DEFAULT '', occasion TEXT NOT NULL DEFAULT '', rev INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','published','withdrawn')), UNIQUE(entity,slug)
) WITHOUT ROWID;
CREATE TABLE scent_copy(
 scent TEXT NOT NULL REFERENCES scent(id), lang INTEGER NOT NULL CHECK(lang IN (0,1,2)), opening TEXT NOT NULL, heart TEXT NOT NULL, drydown TEXT NOT NULL,
 story TEXT NOT NULL, warning TEXT NOT NULL, synonyms TEXT NOT NULL DEFAULT '', PRIMARY KEY(scent,lang)
) WITHOUT ROWID;
CREATE TABLE sku(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, scent TEXT NOT NULL REFERENCES scent(id), code TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('bottle','partner','vial','kit','tester','refill','packaging')),
 volume_ul INTEGER NOT NULL CHECK(volume_ul>=0), edition TEXT NOT NULL DEFAULT 'standard', tax_class TEXT NOT NULL DEFAULT 'cosmetic', state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','retired')),
 tester_of TEXT, UNIQUE(entity,code), UNIQUE(entity,id)
) WITHOUT ROWID;
CREATE TABLE recipe(entity TEXT NOT NULL, kit TEXT NOT NULL, edition INTEGER NOT NULL, component TEXT NOT NULL, units INTEGER NOT NULL CHECK(units BETWEEN 1 AND 50), PRIMARY KEY(entity,kit,edition,component),
 FOREIGN KEY(entity,kit) REFERENCES sku(entity,id), FOREIGN KEY(entity,component) REFERENCES sku(entity,id)) WITHOUT ROWID;
CREATE TABLE price(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, sku TEXT NOT NULL, location TEXT NOT NULL DEFAULT '*', channel TEXT NOT NULL DEFAULT '*', amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount>0 AND amount<=10000000000),
 currency TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER, state TEXT NOT NULL CHECK(state IN ('approved','retired')), FOREIGN KEY(entity,sku) REFERENCES sku(entity,id)
) WITHOUT ROWID;
CREATE INDEX price_live ON price(entity,sku,state,starts);
CREATE TRIGGER price_currency BEFORE INSERT ON price WHEN new.currency<>(SELECT currency FROM entity WHERE id=new.entity) BEGIN SELECT RAISE(ABORT,'CURRENCY'); END;

-- Supply. qty lives in one bucket at one location. Movements are the only writer.
CREATE TABLE po(id TEXT PRIMARY KEY, entity TEXT NOT NULL, supplier TEXT NOT NULL REFERENCES doc(id), number TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL CHECK(state IN ('open','closed','cancelled')), currency TEXT NOT NULL, terms TEXT NOT NULL DEFAULT '', UNIQUE(entity,number)) WITHOUT ROWID;
CREATE TABLE po_line(po TEXT NOT NULL REFERENCES po(id), sku TEXT NOT NULL, ordered INTEGER NOT NULL CHECK(ordered>0), received INTEGER NOT NULL DEFAULT 0 CHECK(received>=0 AND received<=ordered), unit_cost INTEGER NOT NULL CHECK(unit_cost>=0), PRIMARY KEY(po,sku)) WITHOUT ROWID;
CREATE TABLE supplier_invoice(entity TEXT NOT NULL, supplier TEXT NOT NULL, number TEXT NOT NULL, po TEXT NOT NULL, amount INTEGER NOT NULL, PRIMARY KEY(entity,supplier,number)) WITHOUT ROWID;
CREATE TABLE lot(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, sku TEXT NOT NULL, code TEXT NOT NULL, supplier TEXT NOT NULL DEFAULT '', ownership TEXT NOT NULL CHECK(ownership IN ('own','purchased','consignment')),
 unit_cost INTEGER NOT NULL CHECK(unit_cost>=0), expiry INTEGER, received_at INTEGER NOT NULL, po TEXT,
 state TEXT NOT NULL CHECK(state IN ('quarantine','released','held','recalled','rejected')), rev INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(entity,sku) REFERENCES sku(entity,id), UNIQUE(entity,id)
) WITHOUT ROWID;
CREATE INDEX lot_sku ON lot(entity,sku,state);
CREATE INDEX lot_code ON lot(entity,code);
CREATE TABLE lot_component(parent TEXT NOT NULL REFERENCES lot(id), child TEXT NOT NULL REFERENCES lot(id), units INTEGER NOT NULL CHECK(units>0), PRIMARY KEY(parent,child)) WITHOUT ROWID;
CREATE INDEX lot_child ON lot_component(child);
CREATE TABLE stock(
 entity TEXT NOT NULL, location TEXT NOT NULL, lot TEXT NOT NULL, bucket TEXT NOT NULL CHECK(bucket IN ('available','quarantine','reserved','picked','transit','damaged','tester','recall','sold','consumed','disposed','exception','supplier_return')),
 qty INTEGER NOT NULL CHECK(qty>=0), PRIMARY KEY(entity,lot,location,bucket), FOREIGN KEY(entity,location) REFERENCES location(entity,id), FOREIGN KEY(entity,lot) REFERENCES lot(entity,id)
) WITHOUT ROWID;
CREATE TABLE movement(
 seq INTEGER PRIMARY KEY, entity TEXT NOT NULL, lot TEXT NOT NULL, qty INTEGER NOT NULL CHECK(typeof(qty)='integer' AND qty>0),
 from_loc TEXT, from_bucket TEXT, to_loc TEXT NOT NULL, to_bucket TEXT NOT NULL, reason TEXT NOT NULL, ref TEXT NOT NULL, person TEXT NOT NULL, at INTEGER NOT NULL
);
CREATE INDEX movement_lot ON movement(entity,lot,seq);
CREATE INDEX movement_ref ON movement(entity,ref);
CREATE TRIGGER movement_apply AFTER INSERT ON movement BEGIN
 UPDATE stock SET qty=qty-new.qty WHERE new.from_loc IS NOT NULL AND entity=new.entity AND lot=new.lot AND location=new.from_loc AND bucket=new.from_bucket AND qty>=new.qty;
 SELECT CASE WHEN new.from_loc IS NOT NULL AND changes()<>1 THEN RAISE(ABORT,'STOCK') END;
 INSERT INTO stock(entity,location,lot,bucket,qty) VALUES(new.entity,new.to_loc,new.lot,new.to_bucket,new.qty) ON CONFLICT(entity,lot,location,bucket) DO UPDATE SET qty=qty+excluded.qty;
END;
CREATE TRIGGER movement_keep BEFORE UPDATE ON movement BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TRIGGER movement_keep2 BEFORE DELETE ON movement BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TABLE transfer(id TEXT PRIMARY KEY, entity TEXT NOT NULL, lot TEXT NOT NULL, from_loc TEXT NOT NULL, to_loc TEXT NOT NULL, sent INTEGER NOT NULL, received INTEGER, state TEXT NOT NULL CHECK(state IN ('sent','received','exception'))) WITHOUT ROWID;
CREATE TABLE stock_count(id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, lot TEXT NOT NULL, counted INTEGER NOT NULL CHECK(counted>=0), book INTEGER NOT NULL, person TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','posted','rejected')), at INTEGER NOT NULL) WITHOUT ROWID;
-- Exposure is the most a slice could still sell. A reduction keeps the old exposure until the remote side confirms it.
CREATE TABLE allocation(
 entity TEXT NOT NULL, sku TEXT NOT NULL, location TEXT NOT NULL, slice TEXT NOT NULL, target INTEGER NOT NULL CHECK(target>=0), confirmed INTEGER NOT NULL CHECK(confirmed>=0),
 exposure INTEGER GENERATED ALWAYS AS (max(target,confirmed)) STORED, updated INTEGER NOT NULL, PRIMARY KEY(entity,sku,location,slice)
) WITHOUT ROWID;
CREATE VIEW free_stock AS SELECT s.entity,s.location,l.sku,sum(s.qty) AS qty FROM stock s JOIN lot l ON l.id=s.lot
 WHERE s.bucket='available' AND l.state='released' AND (l.expiry IS NULL OR l.expiry>unixepoch()*1000+2592000000) GROUP BY s.entity,s.location,l.sku;
CREATE TABLE oversell(id TEXT PRIMARY KEY, entity TEXT NOT NULL, sku TEXT NOT NULL, location TEXT NOT NULL, order_id TEXT NOT NULL, qty INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','resolved')), owner TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL) WITHOUT ROWID;
