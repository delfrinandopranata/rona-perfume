-- How a guest says a store visit was: one to five, and what could be better. No words of their own, so nothing personal is kept.
ALTER TABLE booking ADD COLUMN felt INTEGER CHECK(felt IS NULL OR felt BETWEEN 1 AND 5);
ALTER TABLE booking ADD COLUMN better TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(better));
