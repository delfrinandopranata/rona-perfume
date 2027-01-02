-- Whether the person has read the answer to their request for days off: 0 not yet, 1 yes. Empty while there is no answer, and for answers from before this.
ALTER TABLE day_off ADD COLUMN told INTEGER CHECK(told IN (0,1));
CREATE INDEX day_off_told ON day_off(staff) WHERE told=0;
