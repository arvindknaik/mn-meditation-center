-- v0.48: one person, several accounts; contact notes. Spec: docs/SRM-PORTAL.md (v0.48 additions)
-- A sign-in that was merged into another account: signing in with it lands in the main account
CREATE TABLE IF NOT EXISTS user_aliases (
  alias_id  TEXT PRIMARY KEY,        -- the merged account's id (google:…, microsoft:…)
  user_id   TEXT NOT NULL,           -- the main account
  email     TEXT,
  merged_at INTEGER NOT NULL,
  merged_by TEXT
);
CREATE INDEX IF NOT EXISTS user_aliases_user ON user_aliases (user_id);
-- "Not the same person": pairs a Super Admin looked at in Possible duplicates
CREATE TABLE IF NOT EXISTS dup_dismissed (
  a  TEXT NOT NULL,
  b  TEXT NOT NULL,
  at INTEGER NOT NULL,
  by_email TEXT,
  PRIMARY KEY (a, b)
);
-- What a contact was about (optional, up to 140 characters; the seeker's Host Admins and admins see it)
ALTER TABLE contacts ADD COLUMN note TEXT;
