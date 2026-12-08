-- v0.31: who can bid in an auction (admin picks one or more): initiate (confirmed), satsangi, seeker (everyone else who is signed in)
ALTER TABLE auctions ADD COLUMN audiences TEXT NOT NULL DEFAULT 'initiate,satsangi';
