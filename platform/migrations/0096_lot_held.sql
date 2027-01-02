-- When a lot was put on hold, by whom and why. Until now only the audit trail knew, and nobody was told that the lot waits.
ALTER TABLE lot ADD COLUMN held_at INTEGER;
ALTER TABLE lot ADD COLUMN held_by TEXT;
ALTER TABLE lot ADD COLUMN held_why TEXT NOT NULL DEFAULT '';
UPDATE lot SET held_at=COALESCE((SELECT a.at FROM audit a WHERE a.entity=lot.entity AND a.object=lot.id AND a.op='lot.hold' ORDER BY a.seq DESC LIMIT 1),(SELECT max(m.at) FROM movement m WHERE m.entity=lot.entity AND m.ref=lot.id AND m.reason='hold')),
  held_by=COALESCE((SELECT a.person FROM audit a WHERE a.entity=lot.entity AND a.object=lot.id AND a.op='lot.hold' ORDER BY a.seq DESC LIMIT 1),(SELECT m.person FROM movement m WHERE m.entity=lot.entity AND m.ref=lot.id AND m.reason='hold' ORDER BY m.seq DESC LIMIT 1)),
  held_why=COALESCE((SELECT a.reason FROM audit a WHERE a.entity=lot.entity AND a.object=lot.id AND a.op='lot.hold' ORDER BY a.seq DESC LIMIT 1),'')
  WHERE state='held';
CREATE INDEX lot_held ON lot(entity) WHERE state='held';
