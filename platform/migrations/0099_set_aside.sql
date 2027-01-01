-- Units that wait for a decision, for the work list. Both indexes hold only what is open or dated, so goods that left long ago are not read.
CREATE INDEX stock_aside ON stock(entity) WHERE bucket IN ('damaged','quarantine','exception') AND qty>0;
CREATE INDEX lot_ends ON lot(entity,expiry) WHERE state='released' AND expiry IS NOT NULL;
