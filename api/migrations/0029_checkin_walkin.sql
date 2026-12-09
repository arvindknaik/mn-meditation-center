-- v0.33: was a check-in a walk-in (no Going/Maybe RSVP before checking in)? Every check-in also records a Going RSVP,
-- so this can't be worked out afterwards. NULL for check-ins before v0.33 (counted as before).
ALTER TABLE checkins ADD COLUMN walk_in INTEGER;
