-- How many people walked into a store in one hour. The hour is counted since 1970, so it means the same in every time zone. Nothing about the people is kept.
CREATE TABLE footfall(
 entity TEXT NOT NULL, location TEXT NOT NULL, hour INTEGER NOT NULL, n INTEGER NOT NULL CHECK(n BETWEEN 0 AND 9999),
 PRIMARY KEY(entity,location,hour), FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
