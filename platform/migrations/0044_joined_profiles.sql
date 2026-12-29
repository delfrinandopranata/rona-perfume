-- The profiles joined into one, found without reading every customer.
CREATE INDEX customer_joined ON customer(merged_into) WHERE merged_into IS NOT NULL;
-- Points of people erased before this version. Nobody can use them, so they stop counting as owed.
INSERT INTO points(entity,customer,delta,kind,ref,at) SELECT p.entity,p.customer,-sum(p.delta),'expired','erase:'||p.customer,max(p.at) FROM points p JOIN customer c ON c.id=p.customer WHERE c.state='erased' GROUP BY p.entity,p.customer HAVING sum(p.delta)<>0;
