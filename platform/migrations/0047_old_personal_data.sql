-- Orders and visits that still hold a name or an address, by age. The daily tidy finds the old ones here, and each leaves the list once it is clean.
CREATE INDEX orders_private ON orders(entity,at) WHERE COALESCE(json_extract(gift,'$.address'),json_extract(gift,'$.name'),json_extract(gift,'$.to'),NULLIF(json_extract(gift,'$.recipient'),''),NULLIF(json_extract(gift,'$.message'),'')) IS NOT NULL;
CREATE INDEX booking_named ON booking(entity,at) WHERE name<>'';
