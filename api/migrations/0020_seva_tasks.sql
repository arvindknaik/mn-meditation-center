-- v0.27: job roles for team coordinators only, and seva tasks (created and assigned by team coordinators in the Seva Portal).
-- See the project doc SOSMN-SEVA.md.

ALTER TABLE seva_roles ADD COLUMN tc_only INTEGER NOT NULL DEFAULT 0;   -- 1 = only a team coordinator can have this job role

-- A task on a date (often made from a typical task), for a team
CREATE TABLE IF NOT EXISTS seva_tasks (
  id           TEXT PRIMARY KEY,
  team_id      TEXT NOT NULL REFERENCES seva_teams(id),
  template_id  TEXT,                            -- the typical task it was made from (if any)
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  task_date    TEXT NOT NULL,                   -- YYYY-MM-DD (center time)
  task_time    TEXT,                            -- HH:MM (optional)
  minutes      INTEGER NOT NULL DEFAULT 60,     -- estimated time per person
  people       INTEGER NOT NULL DEFAULT 1,      -- how many people it needs
  role_id      TEXT,                            -- job role needed (optional)
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cancelled')),
  created_by   TEXT,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_seva_tasks_team ON seva_tasks(team_id, task_date);

-- Who is assigned. assigned → done (by the person, with the time spent) → confirmed by the team coordinator (hours count),
-- or not_done (the coordinator closed it). 7 days after the date an assigned task shows as Overdue, after 30 days as Not done.
CREATE TABLE IF NOT EXISTS seva_task_people (
  task_id       TEXT NOT NULL REFERENCES seva_tasks(id),
  user_id       TEXT NOT NULL REFERENCES users(id),
  status        TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'done', 'confirmed', 'not_done')),
  minutes       INTEGER,                        -- time spent (the estimate unless changed)
  note          TEXT NOT NULL DEFAULT '',
  assigned_by   TEXT,
  assigned_at   INTEGER NOT NULL,
  done_at       INTEGER,
  confirmed_by  TEXT,
  confirmed_at  INTEGER,
  PRIMARY KEY (task_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_seva_task_people_user ON seva_task_people(user_id, status);
