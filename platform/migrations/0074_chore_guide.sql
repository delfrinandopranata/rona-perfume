-- The guide that explains a task. It is no foreign key: a guide can be removed, and the task then stands without one.
ALTER TABLE chore ADD COLUMN guide TEXT;
