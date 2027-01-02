-- The part of a marketplace refund that gives back the price of goods that never left. It is no sales return, so it goes against what the marketplace owes.
ALTER TABLE statement_line ADD COLUMN back INTEGER NOT NULL DEFAULT 0;
