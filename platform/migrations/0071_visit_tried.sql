-- What the guest smelled during a visit, as the adviser noted it. The guest finds these scents again with the visit key.
ALTER TABLE booking ADD COLUMN tried TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(tried));
