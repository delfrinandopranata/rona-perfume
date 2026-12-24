-- One mark shared by every audit row of the same request, from the first ask through approval to the change itself.
ALTER TABLE audit ADD COLUMN correlation TEXT;
CREATE INDEX audit_correlation ON audit(entity,correlation) WHERE correlation IS NOT NULL;
