-- Purchase order minimums, delivery schedules and versions. Consignment terms fixed on each lot when it arrives.
ALTER TABLE po_line ADD COLUMN min_units INTEGER NOT NULL DEFAULT 1 CHECK(min_units>0);
ALTER TABLE po_line ADD COLUMN schedule TEXT NOT NULL DEFAULT '[]';
CREATE TABLE po_rev(po TEXT NOT NULL REFERENCES po(id), rev INTEGER NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', person TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(po,rev)) WITHOUT ROWID;
INSERT INTO po_rev(po,rev,state,body,reason,person,at) SELECT p.id,p.rev,p.state,json_object('terms',p.terms,'lines',json((SELECT json_group_array(json_object('sku',l.sku,'ordered',l.ordered,'unit_cost',l.unit_cost,'min_units',1,'schedule',json('[]'))) FROM po_line l WHERE l.po=p.id))),'','system',0 FROM po p;
CREATE TRIGGER po_rev_keep BEFORE UPDATE ON po_rev BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TRIGGER po_rev_keep2 BEFORE DELETE ON po_rev BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
ALTER TABLE lot ADD COLUMN terms TEXT;
ALTER TABLE lot ADD COLUMN commission_bp INTEGER CHECK(commission_bp IS NULL OR commission_bp BETWEEN 1 AND 9999);
ALTER TABLE lot ADD COLUMN return_by INTEGER;
ALTER TABLE consign_item ADD COLUMN gross INTEGER NOT NULL DEFAULT 0;
ALTER TABLE consign_item ADD COLUMN commission INTEGER NOT NULL DEFAULT 0;
ALTER TABLE consign_statement ADD COLUMN gross INTEGER NOT NULL DEFAULT 0;
ALTER TABLE consign_statement ADD COLUMN commission INTEGER NOT NULL DEFAULT 0;
