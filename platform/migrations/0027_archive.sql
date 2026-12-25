-- Stock movements, bookkeeping entries of closed months and the sealed audit trail can move to a second free database, a pack at a time.
-- Nothing moves until an owner turns it on. A row can only be removed inside the step that opens its pack, after the copy was read back and compared.
CREATE TABLE archive_pack(
 id INTEGER PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), kind TEXT NOT NULL CHECK(kind IN ('movement','journal','audit')), lo TEXT NOT NULL, hi TEXT NOT NULL, n INTEGER NOT NULL CHECK(n>0), digest TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('writing','open','done','failed')), ids TEXT, bytes INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL
);
CREATE UNIQUE INDEX archive_busy ON archive_pack(entity) WHERE state<>'done';
CREATE INDEX archive_open ON archive_pack(kind) WHERE state='open';
-- How far each kind was looked through. Rows behind the mark that are still here stay here for a reason.
CREATE TABLE archive_mark(entity TEXT NOT NULL, kind TEXT NOT NULL, upto TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY(entity,kind)) WITHOUT ROWID;
-- What the archived movements add up to, so that stock can still be proven from its movements.
CREATE TABLE movement_carried(entity TEXT NOT NULL, lot TEXT NOT NULL, location TEXT NOT NULL, bucket TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY(entity,lot,location,bucket)) WITHOUT ROWID;
-- The name and day of every archived entry stay, so that nothing is booked a second time.
CREATE TABLE journal_gone(entity TEXT NOT NULL, ref TEXT NOT NULL, day TEXT NOT NULL, pack INTEGER NOT NULL, PRIMARY KEY(entity,ref)) WITHOUT ROWID;
CREATE VIEW journal_ref AS SELECT entity,ref,day FROM journal UNION ALL SELECT entity,ref,day FROM journal_gone;
CREATE TRIGGER journal_once BEFORE INSERT ON journal WHEN EXISTS(SELECT 1 FROM journal_gone WHERE entity=new.entity AND ref=new.ref) BEGIN SELECT RAISE(ABORT,'UNIQUE constraint failed: journal_gone.ref'); END;
DROP TRIGGER movement_keep2;
CREATE TRIGGER movement_keep2 BEFORE DELETE ON movement WHEN NOT EXISTS(SELECT 1 FROM archive_pack WHERE state='open' AND kind='movement' AND entity=old.entity AND old.seq BETWEEN CAST(lo AS INTEGER) AND CAST(hi AS INTEGER)) BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
DROP TRIGGER audit_keep2;
CREATE TRIGGER audit_keep2 BEFORE DELETE ON audit WHEN NOT EXISTS(SELECT 1 FROM archive_pack WHERE state='open' AND kind='audit' AND entity=old.entity AND old.seq BETWEEN CAST(lo AS INTEGER) AND CAST(hi AS INTEGER)) BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
DROP TRIGGER journal_keep2;
CREATE TRIGGER journal_keep2 BEFORE DELETE ON journal WHEN NOT EXISTS(SELECT 1 FROM archive_pack WHERE state='open' AND kind='journal' AND entity=old.entity AND old.day||'|'||old.id BETWEEN lo AND hi) BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
DROP TRIGGER journal_line_keep2;
CREATE TRIGGER journal_line_keep2 BEFORE DELETE ON journal_line WHEN NOT EXISTS(SELECT 1 FROM archive_pack p JOIN journal j ON j.id=old.journal AND j.entity=p.entity WHERE p.state='open' AND p.kind='journal' AND j.day||'|'||j.id BETWEEN p.lo AND p.hi) BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
