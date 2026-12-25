-- The last order of one product is found without reading every order.
CREATE INDEX po_line_sku ON po_line(sku);
