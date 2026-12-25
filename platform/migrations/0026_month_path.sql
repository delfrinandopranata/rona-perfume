-- The month path counts open bank lines on several finance screens. The index keeps that to the open ones.
CREATE INDEX bank_open ON bank_entry(entity) WHERE state='open';
