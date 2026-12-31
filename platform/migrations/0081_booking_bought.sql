-- Whether a visit ended in a purchase, as the store noted it. Empty while nobody has said so. No receipt is linked, so a guest's name never leads to what they bought.
ALTER TABLE booking ADD COLUMN bought INTEGER CHECK(bought IN (0,1));
