-- v0.31: "I have read the privacy notice" — the version people confirmed and when (sosmn.org asks at first sign-in, and again when the notice changes)
ALTER TABLE users ADD COLUMN privacy_version INTEGER;
ALTER TABLE users ADD COLUMN privacy_ack_at INTEGER;
