-- Since when goods of an order are here without any bill from the supplier. It is empty once a bill is recorded.
ALTER TABLE po ADD COLUMN unbilled INTEGER;
CREATE INDEX po_unbilled ON po(entity) WHERE unbilled IS NOT NULL;
UPDATE po SET unbilled=(SELECT min(l.received_at) FROM lot l WHERE l.po=po.id AND l.ownership<>'consignment') WHERE NOT EXISTS(SELECT 1 FROM supplier_invoice i WHERE i.entity=po.entity AND i.supplier=po.supplier AND i.po=po.id AND i.amount>0);
