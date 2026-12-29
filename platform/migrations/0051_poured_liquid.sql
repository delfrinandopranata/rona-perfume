-- Liquid that refills used up, by day. Refills are few, so a sale never writes here.
CREATE INDEX movement_poured ON movement(entity,at) WHERE reason='refill';
