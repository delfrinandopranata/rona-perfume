-- The share that a marketplace had before it was lowered because stock went down. It stays until the shop has it back or a person chooses another number.
ALTER TABLE allocation ADD COLUMN was INTEGER CHECK(was IS NULL OR was>0);
CREATE INDEX allocation_was ON allocation(entity) WHERE was IS NOT NULL;
