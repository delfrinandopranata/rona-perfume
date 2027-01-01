-- Money that has to go back to the customer of an order and that nobody has asked a refund for: a paid order that was cancelled, units taken off, goods brought back. `owing_at` is when it began. The server keeps both with each step that changes them.
ALTER TABLE orders ADD COLUMN owing INTEGER NOT NULL DEFAULT 0 CHECK(owing>=0);
ALTER TABLE orders ADD COLUMN owing_at INTEGER;
UPDATE orders SET owing=max(0,min(
  COALESCE((SELECT sum(t.amount) FROM tender t WHERE t.order_id=orders.id AND t.state='confirmed'),0)-COALESCE((SELECT sum(f.amount) FROM refund f WHERE f.order_id=orders.id AND f.state<>'failed'),0),
  max(0,CASE WHEN state IN ('cancelled','expired') THEN COALESCE((SELECT sum(t.amount) FROM tender t WHERE t.order_id=orders.id AND t.state='confirmed'),0) ELSE COALESCE((SELECT sum(l.net-l.net*(l.qty-l.cancelled)/l.qty) FROM order_line l WHERE l.order_id=orders.id),0) END-COALESCE((SELECT sum(f.amount) FROM refund f WHERE f.order_id=orders.id AND f.rma IS NULL AND f.state<>'failed'),0))
  +COALESCE((SELECT sum(max(0,r.value-COALESCE((SELECT sum(f.amount) FROM refund f WHERE f.order_id=r.order_id AND f.rma=r.id AND f.state<>'failed'),0))) FROM rma r WHERE r.order_id=orders.id AND r.state IN ('received','closed')),0)))
 WHERE pay NOT IN ('external','unpaid') AND (state IN ('cancelled','expired') OR id IN (SELECT order_id FROM rma WHERE state IN ('received','closed')) OR id IN (SELECT order_id FROM order_line WHERE cancelled>0));
UPDATE orders SET owing_at=COALESCE((SELECT max(r.at) FROM rma r WHERE r.order_id=orders.id AND r.state IN ('received','closed')),at) WHERE owing>0;
CREATE INDEX orders_owing ON orders(entity,owing_at) WHERE owing>0;
