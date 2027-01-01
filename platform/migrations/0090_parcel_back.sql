-- The parcel whose goods came back or got lost before the customer had them. It stays empty for goods that a customer brings back.
ALTER TABLE rma ADD COLUMN parcel TEXT;
