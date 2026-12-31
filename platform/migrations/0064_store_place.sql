-- How a customer finds a store: its address, what stands near it, and its phone.
CREATE TABLE store_place(
 entity TEXT NOT NULL, location TEXT NOT NULL, street TEXT NOT NULL CHECK(length(street) BETWEEN 1 AND 200), near TEXT CHECK(length(near)<=160), phone TEXT CHECK(length(phone)<=24), staff TEXT NOT NULL REFERENCES staff(id), at INTEGER NOT NULL,
 PRIMARY KEY(entity,location), FOREIGN KEY(entity,location) REFERENCES location(entity,id)
) WITHOUT ROWID;
