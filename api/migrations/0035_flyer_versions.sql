-- v0.37: sharper, lighter pictures (flyers, book covers, news and auction photos). Each picture keeps its original JPEGs
-- (full 1600 px and thumb 320 px, still used for emails and as a fallback) and gains WebP versions made in the admin's browser:
-- full 1600 px, medium 800 px (cards and the event page) and thumb 320 px. Existing pictures are converted from admin → Settings.
CREATE TABLE IF NOT EXISTS flyer_files (
  flyer_id    TEXT NOT NULL,
  variant     TEXT NOT NULL CHECK (variant IN ('full', 'medium', 'thumb')),
  mime        TEXT NOT NULL,
  data        BLOB NOT NULL,
  bytes       INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (flyer_id, variant)
);
