-- What a guest wants to smell on a store visit, as a list of scents. The adviser reads it before the guest comes.
ALTER TABLE booking ADD COLUMN smell TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(smell));
