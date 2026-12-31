-- What an owner or manager looks at when they check a store, and what they found on each day. A check keeps the words of its points, so a later change of the list leaves it as it was.
CREATE TABLE check_point(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL REFERENCES entity(id), point TEXT NOT NULL CHECK(length(point) BETWEEN 1 AND 160), staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX check_point_entity ON check_point(entity);
CREATE TABLE store_check(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, location TEXT NOT NULL, day TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL, fine INTEGER NOT NULL, points INTEGER NOT NULL CHECK(points>0 AND fine BETWEEN 0 AND points), marks TEXT NOT NULL CHECK(json_valid(marks)),
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX store_check_place ON store_check(entity,location,at);
