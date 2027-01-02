-- The start page also asks for supplies whose order never came, so it has to find everything that is short, ordered or not.
CREATE INDEX store_supply_need ON store_supply(entity) WHERE level<>'enough';
