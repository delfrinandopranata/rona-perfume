-- How many people come with one booking. Each of them takes a place, so the two triggers that count places take the whole party.
ALTER TABLE booking ADD COLUMN party INTEGER NOT NULL DEFAULT 1 CHECK(party BETWEEN 1 AND 4);
DROP TRIGGER booking_take;
CREATE TRIGGER booking_take AFTER INSERT ON booking BEGIN UPDATE slot SET booked=booked+new.party WHERE id=new.slot; END;
DROP TRIGGER booking_free;
CREATE TRIGGER booking_free AFTER UPDATE OF state ON booking WHEN old.state='confirmed' AND new.state='cancelled' BEGIN UPDATE slot SET booked=booked-old.party WHERE id=new.slot; END;
