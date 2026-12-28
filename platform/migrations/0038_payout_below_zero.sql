-- A payout paper below zero, or one lowered after its money came in, is taken off a later payout or drawn from the bank account.
-- bank_match holds only money that arrived, so what a bank line took off stands here.
CREATE TABLE bank_offset(bank TEXT NOT NULL REFERENCES bank_entry(id), target TEXT NOT NULL REFERENCES statement(id), amount INTEGER NOT NULL CHECK(amount>0), PRIMARY KEY(bank,target)) WITHOUT ROWID;
CREATE INDEX bank_offset_target ON bank_offset(target);
