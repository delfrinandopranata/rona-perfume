-- One sealed seller grant per shop. Storefronts that share a provider shop share its grant, so only one renewal can run.
CREATE TABLE channel_grant(
 entity TEXT NOT NULL REFERENCES entity(id), namespace TEXT NOT NULL, shop TEXT NOT NULL, sealed TEXT NOT NULL, vendor_ref TEXT NOT NULL DEFAULT '',
 access_until INTEGER NOT NULL, refresh_until INTEGER NOT NULL, renewed INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1, lease TEXT, lease_until INTEGER, PRIMARY KEY(entity,namespace,shop)
) WITHOUT ROWID;
