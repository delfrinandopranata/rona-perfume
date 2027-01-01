-- Working hours that somebody else gave a person, took from them or did not let them take over. A line goes once the person has read it or its day is over.
CREATE TABLE roster_news(
 id TEXT PRIMARY KEY, entity TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff(id), location TEXT NOT NULL, day TEXT NOT NULL, begins TEXT NOT NULL, until TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('added','removed','refused')), at INTEGER NOT NULL,
 FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
CREATE INDEX roster_news_staff ON roster_news(staff,day);
CREATE INDEX roster_news_place ON roster_news(entity,location,day);
