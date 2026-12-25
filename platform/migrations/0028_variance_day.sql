-- The business day a difference belongs to: the day of the till or of the payout, not the moment it was noticed.
ALTER TABLE variance ADD COLUMN day TEXT NOT NULL DEFAULT '';
UPDATE variance SET day=COALESCE((SELECT day FROM shift WHERE id=variance.ref),'') WHERE kind='till';
UPDATE variance SET day=COALESCE((SELECT max(s.day) FROM statement s WHERE s.entity=variance.entity AND (variance.ref=s.connection||':'||s.ext OR substr(variance.ref,1,length(s.connection||':'||s.ext||':'))=s.connection||':'||s.ext||':')),'') WHERE kind IN ('statement_net','statement_line');
UPDATE variance SET day=strftime('%Y-%m-%d',at/1000+25200,'unixepoch') WHERE day='';
