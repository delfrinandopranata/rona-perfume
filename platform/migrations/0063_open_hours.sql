-- When a store is open. A day is a weekday (0 is Monday) or one date, which goes before its weekday. Without hours the store is closed.
CREATE TABLE open_hours(
 entity TEXT NOT NULL, location TEXT NOT NULL, day TEXT NOT NULL CHECK(length(day) IN (1,10)), begins TEXT, until TEXT, staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 CHECK((begins IS NULL)=(until IS NULL)), CHECK(begins IS NULL OR until>begins), PRIMARY KEY(entity,location,day), FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
