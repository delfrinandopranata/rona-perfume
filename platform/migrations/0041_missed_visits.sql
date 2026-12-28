-- A guest who stayed away. The booking is cancelled, so its place is free again, and it says why.
ALTER TABLE booking ADD COLUMN missed INTEGER NOT NULL DEFAULT 0 CHECK(missed IN (0,1));
