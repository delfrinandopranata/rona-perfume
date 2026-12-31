-- What a kind of running cost may come to in a month. A row holds from its month on, until a later row takes over; 0 ends the budget.
CREATE TABLE cost_budget(entity TEXT NOT NULL REFERENCES entity(id), account TEXT NOT NULL, since TEXT NOT NULL CHECK(length(since)=7), amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount>=0),
  person TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(entity,account,since)) WITHOUT ROWID;
