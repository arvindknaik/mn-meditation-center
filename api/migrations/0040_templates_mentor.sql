-- v0.49: follow-up message templates edited in admin (B-036), and the Host Admin as a seeker's mentor (B-035)
CREATE TABLE IF NOT EXISTS msg_templates (
  kind       TEXT PRIMARY KEY,        -- the follow-up (first_rsvp, getting_started, first_visit, no_show, away1…)
  subject    TEXT NOT NULL,
  body       TEXT NOT NULL,           -- the email
  short      TEXT NOT NULL,           -- the text / WhatsApp version
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);
-- 1 = the mentor came from a Host Admin assignment (it follows the Host Admins); 0/NULL = set by hand (it always wins)
ALTER TABLE users ADD COLUMN mentor_auto INTEGER;
-- Seekers who already have Host Admins but no mentor: their first Host Admin (who has an account) becomes their mentor, once
UPDATE users SET mentor_auto = 1, mentor_id = (
    SELECT u2.id FROM user_hosts h JOIN users u2 ON lower(u2.email) = h.host_email
    WHERE h.user_id = users.id ORDER BY h.assigned_at, h.host_email LIMIT 1)
  WHERE mentor_id IS NULL AND blocked_at IS NULL
    AND COALESCE(category, 'seeker') NOT IN ('friend', 'initiate')   -- friend = Satsangi
    AND EXISTS (SELECT 1 FROM user_hosts h JOIN users u2 ON lower(u2.email) = h.host_email WHERE h.user_id = users.id);
