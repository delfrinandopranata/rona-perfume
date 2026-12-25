-- A visit time can be withdrawn. Its row stays, because bookings point at it.
ALTER TABLE slot ADD COLUMN state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','withdrawn'));
