-- Units that were thrown away or lost, by day. They are few, so a sale never writes here.
CREATE INDEX movement_lost ON movement(entity,at) WHERE to_bucket='disposed';
