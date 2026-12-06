-- v0.30: Online Auction (fundraiser) for Satsangis and Initiates. Spec: project doc SOSMN-AUCTION.md.
-- Pictures are stored with the flyers (flyers table: full picture + thumbnail, resized in the browser).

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
