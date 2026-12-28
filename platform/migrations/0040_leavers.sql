-- A manager can count a till that someone left open, so a shift names who counted it. Empty on the shifts of before: their cashier did.
ALTER TABLE shift ADD COLUMN closer TEXT;
-- A new sign-in link ends the earlier ones of that person.
CREATE INDEX invite_staff ON invite(staff) WHERE used=0;
