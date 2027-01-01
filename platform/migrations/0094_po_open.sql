-- Open purchase orders by company. The work list looks for them at every visit, and closed ones only grow in number.
CREATE INDEX po_open ON po(entity) WHERE state='open';
