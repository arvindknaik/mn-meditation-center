-- v0.27: seva set-up in the admin site (Seva tab). See the project doc SOSMN-SEVA.md.
-- Teams: initiates only, open to new members, required trainings (renewed every 12 months by default).
-- Job roles per team, and task templates (for every event of a series, repeating by date, or one-time).

ALTER TABLE seva_teams ADD COLUMN initiate_only INTEGER NOT NULL DEFAULT 0;
ALTER TABLE seva_teams ADD COLUMN open_status TEXT NOT NULL DEFAULT 'open';   -- open | invite (by invitation only) | full (full for now)
ALTER TABLE seva_teams ADD COLUMN trainings TEXT NOT NULL DEFAULT '[]';       -- JSON [{id, name, renewMonths}]

-- Background checks aren't part of the process yet; "Training" becomes a list of named trainings
UPDATE seva_teams SET requirements = '[{"key":"adult","label":"Adults only (or a parent''s OK)"}]',
  trainings = '[{"id":"first-aid-cpr","name":"First aid / CPR","renewMonths":12}]' WHERE id = 'first-aid';
UPDATE seva_teams SET requirements = '[{"key":"adult","label":"Adults only (or a parent''s OK)"}]' WHERE id = 'security';
UPDATE seva_teams SET initiate_only = 1 WHERE requirements LIKE '%"initiate"%';
UPDATE seva_teams SET requirements = '[]' WHERE requirements NOT LIKE '%"adult"%';

-- Job roles on a team (e.g. Server, Cook). min_status: who can be a member in this role.
CREATE TABLE IF NOT EXISTS seva_roles (
  id           TEXT PRIMARY KEY,
  team_id      TEXT NOT NULL REFERENCES seva_teams(id),
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  min_status   TEXT NOT NULL DEFAULT 'satsangi' CHECK (min_status IN ('satsangi', 'initiate')),
  needed       INTEGER NOT NULL DEFAULT 0,      -- how many people the team needs in this role (0 = not set)
  open_signup  INTEGER NOT NULL DEFAULT 0,      -- 1 = members can sign up for it in the portal
  priority     INTEGER NOT NULL DEFAULT 100,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_seva_roles_team ON seva_roles(team_id);

-- Task templates: what a team typically does
--   event  = for every event of a series (e.g. Langar for each Sunday satsang)
--   repeat = by date: daily, weekly, monthly, quarterly or yearly (between optional start and end dates)
--   once   = one-time, on a date
CREATE TABLE IF NOT EXISTS seva_task_templates (
  id           TEXT PRIMARY KEY,
  team_id      TEXT NOT NULL REFERENCES seva_teams(id),
  kind         TEXT NOT NULL CHECK (kind IN ('event', 'repeat', 'once')),
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  minutes      INTEGER NOT NULL DEFAULT 60,     -- estimated time per person
  people       INTEGER NOT NULL DEFAULT 1,      -- how many people it needs
  role_id      TEXT REFERENCES seva_roles(id),
  series_id    TEXT,                            -- event: the series it goes with
  offset_min   INTEGER NOT NULL DEFAULT 0,      -- event: start this many minutes before (-) or after (+) the event starts
  every        TEXT CHECK (every IN ('daily', 'weekly', 'monthly', 'quarterly', 'yearly')),   -- repeat
  start_date   TEXT,                            -- repeat: from (YYYY-MM-DD); once: the date
  end_date     TEXT,                            -- repeat: until (optional)
  active       INTEGER NOT NULL DEFAULT 1,
  created_by   TEXT,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_seva_templates_team ON seva_task_templates(team_id, kind);

-- The root folder for seva documents (one subfolder per team). Changeable in admin → Seva → Settings.
INSERT OR IGNORE INTO settings (center_id, key, value, updated_at) VALUES ('mpls', 'sevaRootFolder',
  '"https://scienceofspirituality-my.sharepoint.com/:f:/g/personal/anaik_sos_org/IgDK_2RSV7pYSJ7p2Ypb4oXiAQ6NR7InsaHxo0oPbb7HZxk?e=qVIivx"', strftime('%s','now') * 1000);
