-- Which build is live, and what it replaced. The deployment script writes a row, a rollback writes another.
CREATE TABLE release(id INTEGER PRIMARY KEY, version TEXT NOT NULL, worker TEXT NOT NULL, schema TEXT NOT NULL, replaced TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TRIGGER release_append BEFORE UPDATE ON release BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
CREATE TRIGGER release_keep BEFORE DELETE ON release BEGIN SELECT RAISE(ABORT,'APPEND_ONLY'); END;
