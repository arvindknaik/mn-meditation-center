-- v0.27: people added by email before they sign in, primary culture, and seva role start date + acceptance.
-- See the project doc SOSMN-SEVA.md.

-- Primary culture (optional): english (native English speakers) | indian | spanish | other. Chosen by the person, an admin can correct it.
ALTER TABLE users ADD COLUMN culture TEXT;

-- Seva: when someone starts in their role (set by the Seva Coordinator; may be in the past or the future; empty = the day they were added)
ALTER TABLE seva_members ADD COLUMN start_date TEXT;
-- When the person read the team and job role (descriptions, trainings) in the Seva Portal and accepted it
ALTER TABLE seva_members ADD COLUMN accepted_at INTEGER;
