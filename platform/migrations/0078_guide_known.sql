-- Who said that they know how to do what a guide describes, and in which version of it.
CREATE TABLE guide_known(
 guide TEXT NOT NULL, staff TEXT NOT NULL REFERENCES staff(id), rev INTEGER NOT NULL, at INTEGER NOT NULL,
 PRIMARY KEY(guide,staff)
) WITHOUT ROWID;
