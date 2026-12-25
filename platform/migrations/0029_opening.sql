-- What an accepted opening row became: the product or the lot. Empty until someone creates it.
ALTER TABLE onboarding_row ADD COLUMN made TEXT NOT NULL DEFAULT '';
