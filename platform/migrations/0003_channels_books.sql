CREATE TABLE connection(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), route TEXT NOT NULL, provider TEXT NOT NULL, origin TEXT NOT NULL, namespace TEXT NOT NULL, shop TEXT NOT NULL, location TEXT NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('disabled','fixture','read','shadow','limited','monitored','paused')), ops TEXT NOT NULL DEFAULT '[]', grant_state TEXT NOT NULL DEFAULT 'none' CHECK(grant_state IN ('none','verified','expired','revoked')), grant_expires INTEGER,
 pool TEXT NOT NULL, owner TEXT NOT NULL DEFAULT '', cursor TEXT NOT NULL DEFAULT '', last_ok INTEGER, last_try INTEGER, last_error TEXT NOT NULL DEFAULT '', tested INTEGER, version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(route,shop), FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX connection_entity ON connection(entity);
CREATE TABLE oauth_state(hash TEXT PRIMARY KEY, connection TEXT NOT NULL, staff TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
CREATE TABLE listing(
 connection TEXT NOT NULL REFERENCES connection(id), entity TEXT NOT NULL, item TEXT NOT NULL, variation TEXT NOT NULL DEFAULT '', sku TEXT, title TEXT NOT NULL DEFAULT '', volume_ul INTEGER, price INTEGER, locked INTEGER NOT NULL DEFAULT 0, pickup_point TEXT NOT NULL DEFAULT '',
 state TEXT NOT NULL CHECK(state IN ('mapped','review','delisted')), remote_qty INTEGER, remote_at INTEGER, PRIMARY KEY(connection,item,variation)
) WITHOUT ROWID;
CREATE INDEX listing_sku ON listing(entity,sku);
CREATE TABLE ext_line(
 entity TEXT NOT NULL, namespace TEXT NOT NULL, shop TEXT NOT NULL, ext_order TEXT NOT NULL, ext_line TEXT NOT NULL, connection TEXT NOT NULL, origin TEXT NOT NULL, order_id TEXT NOT NULL, line TEXT NOT NULL,
 fingerprint TEXT NOT NULL, revision INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('accepted','cancelled')), attribution TEXT NOT NULL DEFAULT 'unknown', deadline INTEGER, PRIMARY KEY(entity,namespace,shop,ext_order,ext_line)
) WITHOUT ROWID;
CREATE INDEX ext_order ON ext_line(order_id);
CREATE TABLE order_alias(entity TEXT NOT NULL, namespace TEXT NOT NULL, shop TEXT NOT NULL, alias TEXT NOT NULL, canonical TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('verified','review')), PRIMARY KEY(entity,namespace,shop,alias)) WITHOUT ROWID;
CREATE TABLE inbox(connection TEXT NOT NULL, event TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, revision INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('new','done','stale','review')), at INTEGER NOT NULL, PRIMARY KEY(connection,event)) WITHOUT ROWID;
CREATE TABLE import_batch(id TEXT PRIMARY KEY, entity TEXT NOT NULL, connection TEXT NOT NULL, kind TEXT NOT NULL, digest TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('staged','applied','rejected')), rows INTEGER NOT NULL, person TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
CREATE UNIQUE INDEX import_digest ON import_batch(entity,connection,kind,digest) WHERE state<>'rejected';
CREATE TABLE import_row(batch TEXT NOT NULL REFERENCES import_batch(id), n INTEGER NOT NULL, grp TEXT NOT NULL, body TEXT NOT NULL, verdict TEXT NOT NULL, outcome TEXT NOT NULL DEFAULT '', PRIMARY KEY(batch,n)) WITHOUT ROWID;
CREATE TABLE outbox(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, connection TEXT NOT NULL, op TEXT NOT NULL, ref TEXT NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('queued','leased','unknown','confirmed','blocked','dead','manual')), attempts INTEGER NOT NULL DEFAULT 0,
 lease TEXT, lease_until INTEGER, next_at INTEGER NOT NULL, receipt TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, UNIQUE(connection,op,ref)
) WITHOUT ROWID;
CREATE INDEX outbox_due ON outbox(state,next_at);

CREATE TABLE statement(id TEXT PRIMARY KEY, entity TEXT NOT NULL, connection TEXT NOT NULL, ext TEXT NOT NULL, rev INTEGER NOT NULL, digest TEXT NOT NULL, currency TEXT NOT NULL, net INTEGER NOT NULL, declared INTEGER NOT NULL, day TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('current','superseded')), UNIQUE(entity,connection,ext,rev), UNIQUE(entity,connection,ext,digest)) WITHOUT ROWID;
CREATE TABLE statement_line(statement TEXT NOT NULL REFERENCES statement(id), n INTEGER NOT NULL, ext_order TEXT NOT NULL, ext_line TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, amount INTEGER NOT NULL, order_id TEXT, state TEXT NOT NULL CHECK(state IN ('matched','open','explained')), note TEXT NOT NULL DEFAULT '', PRIMARY KEY(statement,n)) WITHOUT ROWID;
CREATE INDEX statement_order ON statement_line(order_id);
CREATE TABLE bank_entry(id TEXT PRIMARY KEY, entity TEXT NOT NULL, account TEXT NOT NULL, reference TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, day TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','matched')), UNIQUE(entity,account,reference)) WITHOUT ROWID;
CREATE TABLE bank_match(bank TEXT NOT NULL REFERENCES bank_entry(id), kind TEXT NOT NULL CHECK(kind IN ('statement','tender')), target TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), PRIMARY KEY(bank,kind,target)) WITHOUT ROWID;
CREATE INDEX bank_target ON bank_match(kind,target);
CREATE TABLE variance(id TEXT PRIMARY KEY, entity TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, owner TEXT NOT NULL DEFAULT '', state TEXT NOT NULL CHECK(state IN ('open','explained')), note TEXT NOT NULL DEFAULT '', due INTEGER, at INTEGER NOT NULL, UNIQUE(entity,kind,ref)) WITHOUT ROWID;
CREATE INDEX variance_open ON variance(entity,state);

CREATE TABLE period(entity TEXT NOT NULL, ym TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','closed')), report TEXT, digest TEXT, at INTEGER NOT NULL, PRIMARY KEY(entity,ym)) WITHOUT ROWID;
CREATE TABLE journal(id TEXT PRIMARY KEY, entity TEXT NOT NULL, day TEXT NOT NULL, ref TEXT NOT NULL, memo TEXT NOT NULL, reverses TEXT, original_ym TEXT, at INTEGER NOT NULL, UNIQUE(entity,ref)) WITHOUT ROWID;
CREATE INDEX journal_day ON journal(entity,day);
CREATE TABLE journal_line(journal TEXT NOT NULL REFERENCES journal(id), n INTEGER NOT NULL, account TEXT NOT NULL, amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount<>0), currency TEXT NOT NULL, PRIMARY KEY(journal,n)) WITHOUT ROWID;
CREATE TRIGGER journal_period BEFORE INSERT ON journal WHEN EXISTS(SELECT 1 FROM period WHERE entity=new.entity AND ym=substr(new.day,1,7) AND state='closed') BEGIN SELECT RAISE(ABORT,'PERIOD_CLOSED'); END;
CREATE TRIGGER journal_currency BEFORE INSERT ON journal_line WHEN new.currency<>(SELECT e.currency FROM entity e JOIN journal j ON j.entity=e.id WHERE j.id=new.journal) BEGIN SELECT RAISE(ABORT,'CURRENCY'); END;
CREATE TRIGGER journal_keep BEFORE UPDATE ON journal BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TRIGGER journal_keep2 BEFORE DELETE ON journal BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TRIGGER journal_line_keep BEFORE UPDATE ON journal_line BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TRIGGER journal_line_keep2 BEFORE DELETE ON journal_line BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;

CREATE TABLE recall(id TEXT PRIMARY KEY, entity TEXT NOT NULL, lot TEXT NOT NULL, reason TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('open','closed')), affected INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE recall_item(recall TEXT NOT NULL REFERENCES recall(id), kind TEXT NOT NULL CHECK(kind IN ('lot','order','transfer','listing','contact')), target TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL CHECK(state IN ('open','resolved','unreachable')), decision TEXT NOT NULL DEFAULT '', person TEXT NOT NULL DEFAULT '', PRIMARY KEY(recall,kind,target)) WITHOUT ROWID;
CREATE TABLE usage_day(day TEXT PRIMARY KEY, requests INTEGER NOT NULL DEFAULT 0, rows_read INTEGER NOT NULL DEFAULT 0, rows_written INTEGER NOT NULL DEFAULT 0, cpu_ms INTEGER NOT NULL DEFAULT 0, db_bytes INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
CREATE TABLE onboarding_row(batch TEXT NOT NULL, n INTEGER NOT NULL, entity TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, verdict TEXT NOT NULL CHECK(verdict IN ('accepted','quarantined','excluded','repeat')), reason TEXT NOT NULL DEFAULT '', PRIMARY KEY(batch,n)) WITHOUT ROWID;
CREATE INDEX onboarding_key ON onboarding_row(entity,kind,key,verdict);
CREATE TABLE trade_parcel(id TEXT PRIMARY KEY, entity TEXT NOT NULL, quote TEXT NOT NULL, recipient_enc TEXT, sku TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0), state TEXT NOT NULL CHECK(state IN ('held','reserved','sent','purged')), problem TEXT NOT NULL DEFAULT '', lot TEXT, location TEXT NOT NULL, purge_at INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX trade_quote ON trade_parcel(quote);
