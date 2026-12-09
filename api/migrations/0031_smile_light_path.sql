-- v0.34: SMiLE phase 3 — The Light Path. Spec: docs/SMILE-FAMILIES.md, section 6.

-- The 13 levels, Spark to Sun (names and descriptions editable by the SMiLE Coordinator)
CREATE TABLE IF NOT EXISTS smile_levels (
  n            INTEGER PRIMARY KEY,           -- 1..13
  name         TEXT NOT NULL,
  phase        TEXT NOT NULL,                 -- Kindle (1–4), Shine (5–8), Illuminate (9–13)
  ideal_age    INTEGER NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  updated_at   INTEGER
);
INSERT OR IGNORE INTO smile_levels (n, name, phase, ideal_age) VALUES
  (1, 'Spark', 'Kindle', 5), (2, 'Ember', 'Kindle', 6), (3, 'Glow', 'Kindle', 7), (4, 'Candle', 'Kindle', 8),
  (5, 'Diya', 'Shine', 9), (6, 'Lamp', 'Shine', 10), (7, 'Lantern', 'Shine', 11), (8, 'Torch', 'Shine', 12),
  (9, 'Beacon', 'Illuminate', 13), (10, 'Star', 'Illuminate', 14), (11, 'Moon', 'Illuminate', 15), (12, 'Dawn', 'Illuminate', 16), (13, 'Sun', 'Illuminate', 17);

-- Milestones for each level and pillar (the SMiLE Coordinator fills these in)
CREATE TABLE IF NOT EXISTS smile_milestones (
  id          TEXT PRIMARY KEY,
  level       INTEGER NOT NULL REFERENCES smile_levels(n),
  pillar      TEXT NOT NULL CHECK (pillar IN ('spirit', 'self', 'values', 'seva')),
  text        TEXT NOT NULL,
  sort        INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,     -- 0 = removed (kept so ticks already given stay in the history)
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_smile_milestones_level ON smile_milestones(level, pillar, sort);

-- A child's level (NULL = not set yet: the SMiLE Coordinator sets each child's starting level)
ALTER TABLE smile_children ADD COLUMN level INTEGER;
ALTER TABLE smile_children ADD COLUMN level_since INTEGER;

-- Milestones a teacher has ticked for a child
CREATE TABLE IF NOT EXISTS smile_child_milestones (
  child_id      TEXT NOT NULL REFERENCES smile_children(id),
  milestone_id  TEXT NOT NULL REFERENCES smile_milestones(id),
  by_user       TEXT,
  at            INTEGER NOT NULL,
  PRIMARY KEY (child_id, milestone_id)
);

-- Starting levels and moves up: planned for the Diwali ceremony (or now, for older starters in levels 1–8), with the mentor conversation
CREATE TABLE IF NOT EXISTS smile_level_moves (
  id            TEXT PRIMARY KEY,
  child_id      TEXT NOT NULL REFERENCES smile_children(id),
  from_level    INTEGER,                      -- NULL for a starting level
  to_level      INTEGER NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('start', 'ceremony', 'now')),
  status        TEXT NOT NULL CHECK (status IN ('planned', 'done', 'cancelled')),
  mentor_note   TEXT NOT NULL DEFAULT '',     -- the short mentor conversation
  reflection    TEXT NOT NULL DEFAULT '',     -- the child's own reflection
  award         TEXT NOT NULL DEFAULT '',     -- pin, pendant or card
  pinned_by     TEXT,                         -- "passing the light": an Illuminate child (levels 9–13) who pins a Kindle child
  decided_by    TEXT,
  decided_at    INTEGER NOT NULL,
  done_at       INTEGER
);
CREATE INDEX IF NOT EXISTS idx_smile_level_moves_child ON smile_level_moves(child_id);
CREATE INDEX IF NOT EXISTS idx_smile_level_moves_status ON smile_level_moves(status);
