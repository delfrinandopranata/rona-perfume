-- When guests would come if a store received visitors then. Only counts for each day, so nobody can be found in it.
CREATE TABLE slot_wish(entity TEXT NOT NULL REFERENCES entity(id), location TEXT NOT NULL REFERENCES location(id), day TEXT NOT NULL,
  part TEXT NOT NULL CHECK(part IN ('week_am','week_pm','week_eve','end_am','end_pm','end_eve')), n INTEGER NOT NULL CHECK(n>0), PRIMARY KEY(entity,location,day,part)) WITHOUT ROWID;
