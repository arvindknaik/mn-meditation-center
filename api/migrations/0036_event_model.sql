-- v0.46: the event model (docs/EVENT-MODEL.md): ten program types, and where in-person events happen.
-- Location kinds: center (default) · home (a private home: the city only, never a street address) · partner · other.
ALTER TABLE events ADD COLUMN location_kind TEXT NOT NULL DEFAULT 'center';
ALTER TABLE events ADD COLUMN place_city TEXT;          -- Private home: the city shown ("Private home · Plymouth")
ALTER TABLE events ADD COLUMN place_id TEXT;            -- a saved place (partner organization or other place), when picked from the list

-- Saved places, so a partner's or a park's address is typed once
CREATE TABLE IF NOT EXISTS places (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('partner', 'other')),
  name        TEXT NOT NULL,
  address     TEXT NOT NULL,
  created_by  TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- "Public Intro" is now a Talk (its audience, Public, says it is for newcomers)
UPDATE events SET kind = 'talk' WHERE kind = 'intro';

-- Where existing events are: at the center, unless a different place was typed (those become "Other place", to review)
UPDATE events SET location_kind = 'other'
  WHERE format != 'online' AND venue IS NOT NULL AND trim(venue) != ''
    AND lower(venue) NOT LIKE '%meditation center%' AND lower(venue) NOT LIKE '%meditation centre%' AND lower(venue) NOT LIKE 'sos%'
    AND lower(venue) NOT LIKE '%minneapolis center%' AND lower(coalesce(address, '')) NOT LIKE '%4054 van buren%';
UPDATE events SET venue = 'SOS Minneapolis Meditation Center', address = '4054 Van Buren St NE, Columbia Heights, MN 55421'
  WHERE location_kind = 'center' AND format != 'online';
