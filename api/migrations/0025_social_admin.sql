-- v0.31: a Social Admin role (News tab only) on the center team. SQLite can't change a CHECK, so the table is rebuilt (same as 0016).
CREATE TABLE staff_new (
  email     TEXT PRIMARY KEY,
  role      TEXT NOT NULL CHECK (role IN ('admin', 'host', 'comms', 'social')),
  added_by  TEXT,
  added_at  INTEGER NOT NULL
);
INSERT INTO staff_new (email, role, added_by, added_at) SELECT email, role, added_by, added_at FROM staff;
DROP TABLE staff;
ALTER TABLE staff_new RENAME TO staff;
