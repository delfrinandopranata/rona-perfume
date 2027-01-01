-- When a parcel came into the state it is in. Until now only the day of packing was kept, so a parcel that stands still looked like any other.
ALTER TABLE parcel ADD COLUMN moved_at INTEGER;
UPDATE parcel SET moved_at=COALESCE((SELECT a.at FROM audit a WHERE a.entity=parcel.entity AND a.object=parcel.id AND a.op='parcel.update' ORDER BY a.seq DESC LIMIT 1),at) WHERE state NOT IN ('cancelled','delivered');
