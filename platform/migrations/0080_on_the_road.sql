-- Goods that left for another store or warehouse, by day. A sale never writes here.
CREATE INDEX movement_sent ON movement(entity,at) WHERE to_bucket='transit';
