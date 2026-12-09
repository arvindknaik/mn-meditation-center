-- Meditation Copilot — events database (Cloudflare D1 / SQLite).
-- Kept to standard SQL so it can move to Azure SQL / Postgres later with minor changes.
-- Times are stored as epoch milliseconds (INTEGER, UTC).
--
-- This file is the complete current schema, for reference (e.g. when moving to Azure).
-- To create or upgrade the live database, apply the files in migrations/ in order:
--   npm run db:remote     (= wrangler d1 migrations apply meditation-copilot --remote)

CREATE TABLE IF NOT EXISTS centers (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  timezone    TEXT NOT NULL DEFAULT 'America/Chicago',
  address     TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,            -- '<provider>:<subject id>'
  provider      TEXT NOT NULL,               -- 'google' | 'microsoft'
  email         TEXT,
  name          TEXT,
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL,
  phone         TEXT,                        -- optional, E.164 (+16125551234)
  sms_ok        INTEGER NOT NULL DEFAULT 0,  -- agreed to text reminders
  sms_consent_at INTEGER,                    -- when they agreed (cleared if withdrawn)
  contact_ack_at INTEGER,                    -- when they confirmed contact details and saw the notice
  category      TEXT NOT NULL DEFAULT 'seeker', -- 'seeker' | 'friend' | 'initiate' (seeker/initiate self-declared; friend set by an admin)
  category_at   INTEGER,
  blocked_at    INTEGER,                     -- set while blocked from events
  block_reason  TEXT                         -- admins only
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

CREATE TABLE IF NOT EXISTS series (
  id          TEXT PRIMARY KEY,
  center_id   TEXT NOT NULL REFERENCES centers(id),
  freq        TEXT NOT NULL CHECK (freq IN ('weekly', 'biweekly', 'monthly')),
  until_at    INTEGER,
  created_by  TEXT,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id            TEXT PRIMARY KEY,
  center_id     TEXT NOT NULL REFERENCES centers(id),
  title         TEXT NOT NULL,
  description   TEXT,
  format        TEXT NOT NULL CHECK (format IN ('in_person', 'online', 'hybrid')),
  venue         TEXT,
  address       TEXT,
  online_url    TEXT,
  starts_at     INTEGER NOT NULL,
  ends_at       INTEGER NOT NULL,
  timezone      TEXT NOT NULL DEFAULT 'America/Chicago',
  visibility    TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'members')),  -- unused since v0.12 (see access)
  access        TEXT NOT NULL DEFAULT 'public',  -- 'public' | 'satsang' (initiates + seeker friends) | 'initiates'
  flyer_id      TEXT,                            -- flyers.id
  status        TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
  checkin_code  TEXT NOT NULL,              -- 4-digit code shown/announced at the venue (also inside the QR)
  created_by    TEXT,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  series_id     TEXT REFERENCES series(id)  -- set when the event repeats
);
CREATE INDEX IF NOT EXISTS idx_events_start ON events(starts_at);
CREATE INDEX IF NOT EXISTS idx_events_series ON events(series_id, starts_at);

CREATE TABLE IF NOT EXISTS rsvps (
  event_id    TEXT NOT NULL REFERENCES events(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  status      TEXT NOT NULL CHECK (status IN ('going', 'maybe', 'no')),
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS checkins (
  event_id       TEXT NOT NULL REFERENCES events(id),
  user_id        TEXT NOT NULL REFERENCES users(id),
  method         TEXT NOT NULL CHECK (method IN ('code', 'qr', 'host', 'online')),
  checked_in_at  INTEGER NOT NULL,
  by_user        TEXT,                       -- admin who checked the person in (method = 'host')
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_checkins_user ON checkins(user_id);

CREATE TABLE IF NOT EXISTS flyers (
  id          TEXT PRIMARY KEY,
  mime        TEXT NOT NULL,            -- image/jpeg or image/png
  full        BLOB NOT NULL,            -- up to 1600 px on the long side (resized on the phone)
  thumb       BLOB NOT NULL,            -- 320 px thumbnail
  bytes       INTEGER NOT NULL,
  created_by  TEXT,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (  -- per-center settings, e.g. the featured video on Today
  center_id   TEXT NOT NULL REFERENCES centers(id),
  key         TEXT NOT NULL,
  value       TEXT,                     -- JSON
  updated_at  INTEGER NOT NULL,
  updated_by  TEXT,
  PRIMARY KEY (center_id, key)
);

CREATE TABLE IF NOT EXISTS likes (
  event_id    TEXT NOT NULL REFERENCES events(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id          TEXT PRIMARY KEY,
  event_id    TEXT NOT NULL REFERENCES events(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  body        TEXT NOT NULL,            -- plain text, up to 280 characters
  created_at  INTEGER NOT NULL,
  deleted_at  INTEGER,                  -- hidden, not removed (author or admin)
  deleted_by  TEXT
);
CREATE INDEX IF NOT EXISTS idx_messages_event ON messages(event_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_user ON messages(user_id);

CREATE TABLE IF NOT EXISTS presence (   -- who is on the app right now (counts only are shown; buddies see each other)
  user_id      TEXT PRIMARY KEY REFERENCES users(id),
  state        TEXT NOT NULL,            -- 'active' | 'meditating'
  seen_at      INTEGER NOT NULL,
  meditated_on TEXT                      -- last day (YYYY-MM-DD, center time) seen meditating
);
CREATE INDEX IF NOT EXISTS idx_presence_seen ON presence(seen_at);

CREATE TABLE IF NOT EXISTS buddies (
  id            TEXT PRIMARY KEY,
  inviter_id    TEXT NOT NULL REFERENCES users(id),
  invitee_email TEXT NOT NULL,           -- lower-case sign-in email; may not have signed in yet
  invitee_id    TEXT REFERENCES users(id),
  status        TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'removed')),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_buddies_inviter ON buddies(inviter_id, status);
CREATE INDEX IF NOT EXISTS idx_buddies_invitee ON buddies(invitee_email, status);
CREATE INDEX IF NOT EXISTS idx_buddies_invitee_id ON buddies(invitee_id, status);

CREATE TABLE IF NOT EXISTS feedback (   -- suggestions and ratings (guests allowed; user_id NULL)
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(id),
  kind        TEXT NOT NULL CHECK (kind IN ('suggestion', 'rating')),
  rating      INTEGER,                     -- 1–5 for ratings
  body        TEXT,                        -- up to 1000 characters
  contact     TEXT,                        -- optional email a guest typed
  version     TEXT,
  platform    TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback(created_at);

INSERT OR IGNORE INTO centers (id, name, timezone, address)
VALUES ('mpls', 'Minneapolis Center', 'America/Chicago', NULL);

-- ---------- v0.24 (migrations 0015–0016): library "For", communications role, quotes, tips, news, newsletter ----------
-- library.audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'seeker', 'initiate'))
-- staff.role now also allows 'comms' (newsletter, news, quotes, tips, library)
-- staff.role also allows 'social' (v0.31, migration 0025: Social Admin, News tab only)
CREATE TABLE IF NOT EXISTS quotes (id TEXT PRIMARY KEY, text TEXT NOT NULL, author TEXT NOT NULL DEFAULT 'Sant Rajinder Singh Ji Maharaj', source TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'all', active INTEGER NOT NULL DEFAULT 1, created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tips (id TEXT PRIMARY KEY, title TEXT NOT NULL, short TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', app TEXT NOT NULL DEFAULT 'site', link TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT 'all', active INTEGER NOT NULL DEFAULT 1, priority INTEGER NOT NULL DEFAULT 100, created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS news (id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', event_id TEXT, photos TEXT NOT NULL DEFAULT '[]',
  photo_consent INTEGER NOT NULL DEFAULT 0, audience TEXT NOT NULL DEFAULT 'all', status TEXT NOT NULL DEFAULT 'draft', published_at INTEGER, created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS newsletters (id TEXT PRIMARY KEY, week TEXT NOT NULL, version TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft',
  plan TEXT NOT NULL DEFAULT '{}', content TEXT, published_at INTEGER, created_by TEXT, updated_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (week, version));

-- ---------- v0.30: Online Auction (migration 0023) ----------
-- An auction: all its items close together at ends_at. One open auction at a time (v1).
CREATE TABLE IF NOT EXISTS auctions (
  id             TEXT PRIMARY KEY,
  center_id      TEXT NOT NULL DEFAULT 'mpls',
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  notes          TEXT NOT NULL DEFAULT '',          -- payment and pick-up notes, shown in the guidelines
  starts_at      INTEGER NOT NULL,
  ends_at        INTEGER NOT NULL,
  bid_increment  INTEGER NOT NULL DEFAULT 5,        -- whole dollars
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),
  closed_at      INTEGER,
  audiences      TEXT NOT NULL DEFAULT 'initiate,satsangi',   -- v0.31 (migration 0024): who can bid
  created_by     TEXT,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auction_items (
  id              TEXT PRIMARY KEY,
  auction_id      TEXT NOT NULL REFERENCES auctions(id),
  item_no         TEXT NOT NULL,                     -- short label, e.g. A-07
  name            TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  picture_id      TEXT,                              -- flyers.id (full + thumbnail)
  min_price       INTEGER NOT NULL,                  -- whole dollars; the first bid must be at least this
  est_value       INTEGER,                           -- optional, for the treasurer
  donor           TEXT NOT NULL DEFAULT '',
  display_order   INTEGER NOT NULL DEFAULT 100,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'withdrawn', 'sold', 'unsold')),
  high_bid        INTEGER,                           -- current highest valid bid (kept up to date)
  high_bidder_id  TEXT,
  bid_count       INTEGER NOT NULL DEFAULT 0,        -- valid bids (admins only)
  winner_id       TEXT,                              -- set when the auction closes
  final_price     INTEGER,
  payment_status  TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'waived')),
  payment_note    TEXT NOT NULL DEFAULT '',
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auction_items ON auction_items(auction_id, display_order);

-- One row per bid, never edited except to retract it (admins only, with a reason)
CREATE TABLE IF NOT EXISTS auction_bids (
  id              TEXT PRIMARY KEY,
  auction_id      TEXT NOT NULL REFERENCES auctions(id),
  item_id         TEXT NOT NULL REFERENCES auction_items(id),
  user_id         TEXT NOT NULL REFERENCES users(id),
  amount          INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'retracted')),
  source          TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'admin')),
  entered_by      TEXT,
  retracted_by    TEXT,
  retracted_at    INTEGER,
  retract_reason  TEXT,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auction_bids_item ON auction_bids(item_id, status, amount);
CREATE INDEX IF NOT EXISTS idx_auction_bids_user ON auction_bids(user_id, auction_id);

-- Bidders of an auction: they agreed to the guidelines (once per auction) and got a bidder number
CREATE TABLE IF NOT EXISTS auction_bidders (
  auction_id      TEXT NOT NULL REFERENCES auctions(id),
  user_id         TEXT NOT NULL REFERENCES users(id),
  bidder_no       INTEGER NOT NULL,
  terms_version   INTEGER NOT NULL,
  accepted_at     INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked')),
  status_note     TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (auction_id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_auction_bidder_no ON auction_bidders(auction_id, bidder_no);


-- ---------- v0.31: privacy notice agreement (migration 0026) ----------
-- users.privacy_version INTEGER, users.privacy_ack_at INTEGER: the privacy notice version a person confirmed reading, and when

-- ---------- v0.32: SMiLE for Families (migration 0027) ----------
-- smile_coordinators, smile_families, smile_guardians, smile_children, smile_consents, smile_registrations, smile_event_children, smile_docs;
-- events.children_program INTEGER, events.children_groups TEXT. See api/migrations/0027_smile.sql for the columns.

-- v0.33 (migration 0029): checkins.walk_in INTEGER — 1 = no Going/Maybe RSVP before checking in, 0 = had one, NULL = before v0.33

-- v0.33 (migration 0030): SMiLE on the day — smile_team (Children Team and their groups), smile_attendance (check-in and check-out,
-- picked up by), smile_event_children.notice / notice_note (parents' notices), smile_children.teen_email / teen_user_id (teen self check-in).
-- See api/migrations/0030_smile_day.sql.

-- v0.34 (migration 0031): SMiLE The Light Path — smile_levels (13 levels, seeded Spark to Sun), smile_milestones (by level and pillar),
-- smile_child_milestones (ticked by teachers), smile_level_moves (starting levels, moves up, the Diwali ceremony); smile_children.level / level_since.
-- See api/migrations/0031_smile_light_path.sql.
