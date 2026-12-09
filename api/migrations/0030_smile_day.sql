-- v0.33: SMiLE phase 2 — on the day. Spec: docs/SMILE-FAMILIES.md, section 5.

-- Children Team members (teachers and helpers): see and check in their groups on the day
CREATE TABLE IF NOT EXISTS smile_team (
  email      TEXT PRIMARY KEY,                 -- lower case
  groups     TEXT NOT NULL DEFAULT 'juniors,seniors,teens,senior_teens',
  added_by   TEXT,
  added_at   INTEGER NOT NULL
);

-- Attendance at a program's children's session: check-in, check-out (to a named guardian, or the teen themself)
CREATE TABLE IF NOT EXISTS smile_attendance (
  event_id        TEXT NOT NULL REFERENCES events(id),
  child_id        TEXT NOT NULL REFERENCES smile_children(id),
  checked_in_at   INTEGER NOT NULL,
  checked_in_by   TEXT,                       -- user id (a teacher, a coordinator, or the teen)
  self            INTEGER NOT NULL DEFAULT 0, -- a teen (16–17) checked themself in
  unapproved      INTEGER NOT NULL DEFAULT 0, -- not approved for the program year: flagged for the coordinator
  checked_out_at  INTEGER,
  checked_out_by  TEXT,
  picked_up_by    TEXT,                       -- the guardian's email (or 'self' for a teen)
  picked_up_name  TEXT,
  PRIMARY KEY (event_id, child_id)
);
CREATE INDEX IF NOT EXISTS idx_smile_attendance_child ON smile_attendance(child_id);

-- Parents' notices for one program: not coming (excused), arriving late, leaving early
ALTER TABLE smile_event_children ADD COLUMN notice TEXT NOT NULL DEFAULT '';
ALTER TABLE smile_event_children ADD COLUMN notice_note TEXT NOT NULL DEFAULT '';

-- A senior teen's (16–17) own sosmn.org account, linked by a parent, for self check-in
ALTER TABLE smile_children ADD COLUMN teen_email TEXT;
ALTER TABLE smile_children ADD COLUMN teen_user_id TEXT;
