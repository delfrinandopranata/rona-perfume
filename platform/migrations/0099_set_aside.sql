-- Units that wait for a decision, for the work list. The first two indexes hold only what is open or dated, so goods that left long ago are not read.
CREATE INDEX stock_aside ON stock(entity) WHERE bucket IN ('damaged','quarantine','exception') AND qty>0;
CREATE INDEX lot_ends ON lot(entity,expiry) WHERE state='released' AND expiry IS NOT NULL;
-- The open return that a unit belongs to. Without it each unit in quarantine reads all open returns of the company.
CREATE INDEX rma_lot ON rma(lot) WHERE state='received';
-- Papers that came back to whoever wrote them. Looking for each kind in each state cost a read even when nothing was there.
CREATE INDEX doc_returned ON doc(entity,editor) WHERE state IN ('draft','rejected','suspended');
