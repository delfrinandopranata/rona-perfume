-- The days of the week on which a store is asked for a task, as digits from 0 for Monday to 6 for Sunday. Nothing means every day.
ALTER TABLE chore ADD COLUMN days TEXT CHECK(days NOT GLOB '*[^0-6]*' AND length(days) BETWEEN 1 AND 6);
