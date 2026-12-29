-- Consigned lots by the last day they can go back to their supplier, so the start page finds the next ones without reading every lot.
CREATE INDEX lot_return ON lot(entity,return_by) WHERE return_by IS NOT NULL;
