-- v0.32: SMiLE for Families, phase 1 (School for Meditation & Life Skills Education — working name).
-- Families register children (5–17) for the children's program; a SMiLE Coordinator approves once a calendar year.
-- Spec: docs/SMILE-FAMILIES.md (project doc SMILE-FAMILIES.md). Health and care details are seen only by SMiLE Coordinators.

-- SMiLE Coordinators (like seva_coordinators): run admin.sosmn.org/smile
CREATE TABLE IF NOT EXISTS smile_coordinators (
  email     TEXT PRIMARY KEY,
  added_by  TEXT,
  added_at  INTEGER NOT NULL
);

-- A family: its parents and guardians are in smile_guardians
CREATE TABLE IF NOT EXISTS smile_families (
  id                  TEXT PRIMARY KEY,
  emergency_name      TEXT NOT NULL DEFAULT '',
  emergency_relation  TEXT NOT NULL DEFAULT '',
  emergency_phone     TEXT NOT NULL DEFAULT '',
  created_by          TEXT,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL
);

-- Parents and designated guardians. An invited guardian joins when they sign in with that email.
CREATE TABLE IF NOT EXISTS smile_guardians (
  family_id   TEXT NOT NULL REFERENCES smile_families(id),
  email       TEXT NOT NULL,                 -- lower case
  user_id     TEXT,                          -- set once they sign in
  name        TEXT NOT NULL DEFAULT '',
  relation    TEXT NOT NULL DEFAULT '',      -- e.g. Mother, Father, Grandparent
  role        TEXT NOT NULL DEFAULT 'guardian' CHECK (role IN ('parent', 'guardian')),
  status      TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active')),
  invited_by  TEXT,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (family_id, email)
);
CREATE INDEX IF NOT EXISTS idx_smile_guardians_user ON smile_guardians(user_id);
CREATE INDEX IF NOT EXISTS idx_smile_guardians_email ON smile_guardians(email);

-- Children. birth_ym = YYYY-MM (enough to suggest a group). Health and care fields are cleared when archived.
CREATE TABLE IF NOT EXISTS smile_children (
  id                    TEXT PRIMARY KEY,
  family_id             TEXT NOT NULL REFERENCES smile_families(id),
  first_name            TEXT NOT NULL,
  last_name             TEXT NOT NULL DEFAULT '',
  birth_ym              TEXT NOT NULL,
  group_override        TEXT,              -- juniors / seniors / teens / senior_teens (set by a coordinator)
  allergies             TEXT NOT NULL DEFAULT '',
  care_needs            TEXT NOT NULL DEFAULT '',
  teacher_notes         TEXT NOT NULL DEFAULT '',
  initiated             INTEGER NOT NULL DEFAULT 0,     -- counting and reporting only
  photo_ok              INTEGER NOT NULL DEFAULT 0,     -- featured in photos only with a parent's OK; never named
  status                TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'withdraw_requested', 'withdrawn', 'archived')),
  withdraw_reason       TEXT NOT NULL DEFAULT '',
  withdraw_requested_at INTEGER,
  withdraw_requested_by TEXT,
  withdrawn_at          INTEGER,           -- the coordinator approved; the record is deleted after the grace period
  withdrawn_by          TEXT,
  delete_after          INTEGER,
  last_active_at        INTEGER,           -- last registration or event; 12 months after this the record is archived
  created_by            TEXT,
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_smile_children_family ON smile_children(family_id);

-- Agreements and training, per person: guidelines (version, each year), orientation (once), annual training (each year)
CREATE TABLE IF NOT EXISTS smile_consents (
  user_id     TEXT NOT NULL,
  family_id   TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('guidelines', 'orientation', 'training')),
  year        INTEGER NOT NULL,             -- calendar year
  version     INTEGER NOT NULL DEFAULT 0,   -- guidelines version / module id's version
  ref         TEXT NOT NULL DEFAULT '',     -- module id for orientation and training
  at          INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, year, ref)
);

-- Annual registration (calendar year): approved once a year by a coordinator; one-event sign-ups are then automatic
CREATE TABLE IF NOT EXISTS smile_registrations (
  id           TEXT PRIMARY KEY,
  child_id     TEXT NOT NULL REFERENCES smile_children(id),
  year         INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'info_needed', 'declined', 'withdrawn')),
  note         TEXT NOT NULL DEFAULT '',      -- from the coordinator to the parents
  submitted_by TEXT,
  submitted_at INTEGER NOT NULL,
  decided_by   TEXT,
  decided_at   INTEGER,
  notified_at  INTEGER,                       -- the coordinator emailed the parents
  UNIQUE (child_id, year)
);

-- Children coming to an event's children's program
CREATE TABLE IF NOT EXISTS smile_event_children (
  event_id   TEXT NOT NULL REFERENCES events(id),
  child_id   TEXT NOT NULL REFERENCES smile_children(id),
  status     TEXT NOT NULL DEFAULT 'going' CHECK (status IN ('going', 'not_going')),
  by_user    TEXT,
  at         INTEGER NOT NULL,
  PRIMARY KEY (event_id, child_id)
);

-- Guidelines (versions) and parents' orientation and training modules: written and published by coordinators
CREATE TABLE IF NOT EXISTS smile_docs (
  id            TEXT PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('guidelines', 'orientation', 'training')),
  title         TEXT NOT NULL,
  body          TEXT NOT NULL DEFAULT '',     -- plain text with simple markdown
  version       INTEGER NOT NULL DEFAULT 1,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'retired')),
  sort          INTEGER NOT NULL DEFAULT 100,
  published_at  INTEGER,
  updated_by    TEXT,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

-- Events with a children's program, and for which groups
ALTER TABLE events ADD COLUMN children_program INTEGER NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN children_groups TEXT NOT NULL DEFAULT 'juniors,seniors,teens,senior_teens';

-- Placeholders: the guidelines draft (for organizational review) and parents' training modules (content to come)
INSERT OR IGNORE INTO smile_docs (id, kind, title, body, version, status, sort, created_at, updated_at) VALUES
 ('smile-guidelines', 'guidelines', 'Guidelines for Parents and Children', 'DRAFT for organizational review. The text is in docs/SMILE-FAMILIES.md, section 9. A SMiLE Coordinator pastes the approved text here and publishes it.', 1, 'draft', 1, 1796700000000, 1796700000000),
 ('smile-orientation', 'orientation', 'Parents'' orientation', 'Placeholder: the orientation for parents (what SMiLE is, SKDR, staying on site, pick-up, safety). Content to come.', 1, 'published', 1, 1796700000000, 1796700000000),
 ('smile-training', 'training', 'Annual refresher for parents', 'Placeholder: this year''s refresher for parents. Content to come.', 1, 'published', 2, 1796700000000, 1796700000000);
