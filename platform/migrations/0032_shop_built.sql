-- When the kept product list was last read in full, until when it may be brought up to date by stock alone, and the last stock movement it knows.
ALTER TABLE shop_page ADD COLUMN built TEXT NOT NULL DEFAULT '';
