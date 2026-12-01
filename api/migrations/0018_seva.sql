-- v0.27: Seva Portal, phase 1 (teams and people). See the project doc SOSMN-SEVA.md.
-- Center → Satsang (optional) → Team. Team coordinators (TC), members (TM) and temporary helpers (TH).
-- People join only by invitation from a coordinator. Up to 3 teams as a member (TC counts), 5 in all with helper spots;
-- the Seva Coordinator or an admin can make exceptions.

-- Seva Coordinators: run the portal day to day (appointed by the owner/admins). Not an admin-site role.
CREATE TABLE IF NOT EXISTS seva_coordinators (
  email     TEXT PRIMARY KEY,
  added_by  TEXT,
  added_at  INTEGER NOT NULL
);

-- Satsangs (Indian, English, Spanish…). A team with no satsang belongs to the center.
CREATE TABLE IF NOT EXISTS seva_satsangs (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  priority    INTEGER NOT NULL DEFAULT 100,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS seva_teams (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  satsang_id    TEXT REFERENCES seva_satsangs(id),     -- NULL = center level
  kind          TEXT NOT NULL DEFAULT 'team' CHECK (kind IN ('inreach', 'outreach', 'team')),
  description   TEXT NOT NULL DEFAULT '',
  requirements  TEXT NOT NULL DEFAULT '[]',             -- JSON [{key: initiate|adult|background|training, label}]
  folder_url    TEXT NOT NULL DEFAULT '',               -- the team's SharePoint folder (phase 3)
  active        INTEGER NOT NULL DEFAULT 1,
  priority      INTEGER NOT NULL DEFAULT 100,
  created_by    TEXT,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

-- Who is on which team. Rows are kept after someone leaves (status 'removed', with the note why) for the history.
CREATE TABLE IF NOT EXISTS seva_members (
  team_id       TEXT NOT NULL REFERENCES seva_teams(id),
  user_id       TEXT NOT NULL REFERENCES users(id),
  role          TEXT NOT NULL CHECK (role IN ('tc', 'tm', 'th')),   -- team coordinator | team member | temporary helper
  role_name     TEXT NOT NULL DEFAULT '',                          -- optional, e.g. "Server"
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  until         INTEGER,                                           -- temporary helper: the spot ends on its own after this
  ready         TEXT NOT NULL DEFAULT '{}',                        -- JSON {requirementKey: {at, by}}: ticked by the TC
  joined_at     INTEGER NOT NULL,
  added_by      TEXT,
  removed_at    INTEGER,
  removed_by    TEXT,
  removed_note  TEXT,
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_seva_members_user ON seva_members(user_id, status);

-- Invitations: a personal link the TC sends by email or WhatsApp. Works only for the invited person; 30 days.
CREATE TABLE IF NOT EXISTS seva_invites (
  id            TEXT PRIMARY KEY,                       -- the token in the link
  team_id       TEXT NOT NULL REFERENCES seva_teams(id),
  user_id       TEXT,                                   -- invited person (or by email, below, if they haven't signed in yet)
  email         TEXT,
  name          TEXT NOT NULL DEFAULT '',
  role_name     TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'declined', 'cancelled')),
  created_by    TEXT,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  responded_at  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_seva_invites_team ON seva_invites(team_id, status);

-- "I'd like to help with this seva"
CREATE TABLE IF NOT EXISTS seva_interest (
  team_id     TEXT NOT NULL REFERENCES seva_teams(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  note        TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (team_id, user_id)
);

-- Exceptions to the 3 / 5 rule, per person (set by the Seva Coordinator or an admin, with a note)
CREATE TABLE IF NOT EXISTS seva_limits (
  user_id     TEXT PRIMARY KEY REFERENCES users(id),
  max_member  INTEGER NOT NULL DEFAULT 3,
  max_total   INTEGER NOT NULL DEFAULT 5,
  note        TEXT NOT NULL DEFAULT '',
  set_by      TEXT,
  set_at      INTEGER NOT NULL
);

-- Starting structure (names can be changed in the portal)
INSERT OR IGNORE INTO seva_satsangs (id, name, priority, created_at) VALUES
  ('indian', 'Indian Satsang', 10, strftime('%s','now') * 1000),
  ('english', 'English Satsang', 20, strftime('%s','now') * 1000),
  ('spanish', 'Spanish Satsang', 30, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO seva_teams (id, name, satsang_id, kind, description, priority, created_at, updated_at) VALUES
  ('center-inreach', 'Center Inreach', NULL, 'inreach', 'Caring for our own sangat: welcoming, staying in touch, and supporting members of the center.', 10, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('center-outreach', 'Center Outreach', NULL, 'outreach', 'Sharing meditation with the wider community: programs, fairs, libraries, schools and partners.', 20, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('indian-inreach', 'Indian Satsang Inreach', 'indian', 'inreach', '', 10, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('indian-outreach', 'Indian Satsang Outreach', 'indian', 'outreach', '', 20, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('english-inreach', 'English Satsang Inreach', 'english', 'inreach', '', 10, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('english-outreach', 'English Satsang Outreach', 'english', 'outreach', '', 20, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('spanish-inreach', 'Spanish Satsang Inreach', 'spanish', 'inreach', '', 10, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('spanish-outreach', 'Spanish Satsang Outreach', 'spanish', 'outreach', '', 20, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('langar', 'Langar', NULL, 'team', 'Preparing and serving vegetarian meals (langar) at center programs.', 30, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('operations', 'Operations', NULL, 'team', 'Keeping the center ready: setup, cleanup, supplies and upkeep.', 40, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('first-aid', 'First Aid', NULL, 'team', 'First aid cover during programs.', 50, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('safety', 'Safety', NULL, 'team', 'Parking, traffic and safe movement during programs.', 60, strftime('%s','now') * 1000, strftime('%s','now') * 1000),
  ('security', 'Security', NULL, 'team', 'Keeping the center and everyone in it secure.', 70, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
UPDATE seva_teams SET requirements = '[{"key":"training","label":"First aid / CPR training"},{"key":"adult","label":"Adults only (or a parent''s OK)"}]' WHERE id = 'first-aid' AND requirements = '[]';
UPDATE seva_teams SET requirements = '[{"key":"adult","label":"Adults only (or a parent''s OK)"},{"key":"background","label":"Background check"}]' WHERE id = 'security' AND requirements = '[]';
