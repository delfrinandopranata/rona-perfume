-- Somebody can offer hours of their own to the colleagues of the store. Whoever takes them gets them once the store's lead agrees.
ALTER TABLE roster ADD COLUMN offered_at INTEGER;
ALTER TABLE roster ADD COLUMN taker TEXT REFERENCES staff(id);
ALTER TABLE roster ADD COLUMN taken_at INTEGER;
CREATE INDEX roster_offered ON roster(entity,location,day) WHERE offered_at IS NOT NULL;
CREATE INDEX roster_taken ON roster(entity,day) WHERE taker IS NOT NULL;
