-- The start page asks every minute what is still open. These indexes hold open rows only, so closed history is never read for it.
CREATE INDEX rma_open ON rma(entity) WHERE state IN ('requested','received');
CREATE INDEX refund_open ON refund(entity) WHERE state='pending';
CREATE INDEX transfer_open ON transfer(entity) WHERE state<>'received';
CREATE INDEX tender_review ON tender(entity) WHERE state='review';
CREATE INDEX shift_unsealed ON shift(entity) WHERE state<>'sealed';
CREATE INDEX parcel_open ON parcel(entity) WHERE state NOT IN ('cancelled','delivered');
CREATE INDEX count_open ON stock_count(entity) WHERE state='open';
CREATE INDEX tester_open ON tester(entity) WHERE state='open';
CREATE INDEX lot_quarantine ON lot(entity) WHERE state='quarantine';
CREATE INDEX oversell_open ON oversell(entity) WHERE state='open';
CREATE INDEX recall_item_open ON recall_item(recall) WHERE state='open';
CREATE INDEX outbox_stuck ON outbox(entity) WHERE state IN ('unknown','blocked','dead','manual');
CREATE INDEX inbox_held ON inbox(connection) WHERE state IN ('new','review');
CREATE INDEX trade_parcel_open ON trade_parcel(entity) WHERE state IN ('held','reserved');
CREATE INDEX booking_slot ON booking(slot);
