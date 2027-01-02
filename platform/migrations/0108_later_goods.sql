-- Goods can come after the last bill of their order. The order then waits for a bill again, since the first of them came.
UPDATE po SET unbilled=(SELECT min(l.received_at) FROM lot l WHERE l.po=po.id AND l.ownership<>'consignment' AND l.received_at>(SELECT max(i.at) FROM supplier_invoice i WHERE i.entity=po.entity AND i.supplier=po.supplier AND i.po=po.id AND i.amount>0))
 WHERE unbilled IS NULL AND EXISTS(SELECT 1 FROM supplier_invoice i WHERE i.entity=po.entity AND i.supplier=po.supplier AND i.po=po.id AND i.amount>0);
