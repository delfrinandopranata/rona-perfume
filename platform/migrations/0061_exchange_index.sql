-- The sale that replaced a returned item is found from its return. Only exchanges take a place in this index.
CREATE INDEX orders_exchange ON orders(exchange_of) WHERE exchange_of IS NOT NULL;
