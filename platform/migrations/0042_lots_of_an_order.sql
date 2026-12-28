-- The lots of one purchase order, so that what arrived for it is found without reading every lot.
CREATE INDEX lot_order ON lot(po) WHERE po IS NOT NULL;
