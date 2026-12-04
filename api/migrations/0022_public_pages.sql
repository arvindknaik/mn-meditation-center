-- v0.28: public event pages (sosmn.org/public/...): RSVP and check-in with an email, no sign-in.

-- Where an RSVP or check-in came from: NULL = the main site / Copilot / admin, 'public' = the public event pages
ALTER TABLE rsvps ADD COLUMN source TEXT;
ALTER TABLE checkins ADD COLUMN source TEXT;

-- A simple limit on how often one device can send the public forms (the address is stored only as a one-way hash, and kept 1 hour)
CREATE TABLE IF NOT EXISTS public_hits (
  k   TEXT NOT NULL,
  at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_public_hits ON public_hits(k, at);
