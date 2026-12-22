-- v0.48: the SRM portal for Host Admins (sosmn.org/srm). Spec: docs/SRM-PORTAL.md
-- Host Admins assigned to a seeker (one or more), by email (the team is kept by email)
CREATE TABLE IF NOT EXISTS user_hosts (
  user_id     TEXT NOT NULL,
  host_email  TEXT NOT NULL,
  assigned_by TEXT,
  assigned_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, host_email)
);
CREATE INDEX IF NOT EXISTS user_hosts_host ON user_hosts (host_email);
-- The days someone used sosmn.org or Copilot (one row a day per app; no times, nothing about what they did)
CREATE TABLE IF NOT EXISTS user_days (
  user_id TEXT NOT NULL,
  day     TEXT NOT NULL,            -- YYYY-MM-DD in the center's time zone
  app     TEXT NOT NULL,            -- site | copilot
  PRIMARY KEY (user_id, day, app)
);
CREATE INDEX IF NOT EXISTS user_days_day ON user_days (day);
-- The contact log: who reached out to whom, when and how (email | text | whatsapp)
CREATE TABLE IF NOT EXISTS contacts (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  TEXT NOT NULL,
  by_email TEXT NOT NULL,
  via      TEXT NOT NULL,
  kind     TEXT,                    -- the follow-up it answered, if any
  at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS contacts_user ON contacts (user_id, at);
-- Follow-ups already marked done with how they were sent (v0.47) go into the contact log
INSERT INTO contacts (user_id, by_email, via, kind, at) SELECT user_id, by_email, via, kind, at FROM followups WHERE via IS NOT NULL AND by_email IS NOT NULL;
