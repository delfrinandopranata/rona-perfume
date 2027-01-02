-- Who rejected a lot, when and why. It stands where a hold keeps the same facts, and a rejection ends the hold.
UPDATE lot SET held_at=(SELECT a.at FROM audit a WHERE a.entity=lot.entity AND a.object=lot.id AND a.op IN ('lot.reject','lot.miscount') ORDER BY a.seq DESC LIMIT 1),
  held_by=(SELECT a.person FROM audit a WHERE a.entity=lot.entity AND a.object=lot.id AND a.op IN ('lot.reject','lot.miscount') ORDER BY a.seq DESC LIMIT 1),
  held_why=COALESCE((SELECT a.reason FROM audit a WHERE a.entity=lot.entity AND a.object=lot.id AND a.op IN ('lot.reject','lot.miscount') ORDER BY a.seq DESC LIMIT 1),'')
  WHERE state='rejected';
