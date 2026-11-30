-- v0.24: Communications role, quotes, tips, news posts and the weekly newsletter.

-- 1. A "comms" role: manages the newsletter, news, quotes, tips and the Library. Owners and admins can do all of it too.
CREATE TABLE staff_new (
  email     TEXT PRIMARY KEY,
  role      TEXT NOT NULL CHECK (role IN ('admin', 'host', 'comms')),
  added_by  TEXT,
  added_at  INTEGER NOT NULL
);
INSERT INTO staff_new (email, role, added_by, added_at) SELECT email, role, added_by, added_at FROM staff;
DROP TABLE staff;
ALTER TABLE staff_new RENAME TO staff;

-- 2. Quotes for the newsletter (short, always with their source). Seeded with Sant Rajinder Singh Ji Maharaj's quotes from Copilot.
CREATE TABLE IF NOT EXISTS quotes (
  id          TEXT PRIMARY KEY,
  text        TEXT NOT NULL,
  author      TEXT NOT NULL DEFAULT 'Sant Rajinder Singh Ji Maharaj',
  source      TEXT NOT NULL,
  audience    TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'seeker', 'initiate')),
  active      INTEGER NOT NULL DEFAULT 1,
  created_by  TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- 3. Tips for using sosmn.org and Copilot. One is explained in detail each week; two or three more appear as one-liners.
CREATE TABLE IF NOT EXISTS tips (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  short       TEXT NOT NULL,
  detail      TEXT NOT NULL DEFAULT '',
  app         TEXT NOT NULL DEFAULT 'site' CHECK (app IN ('site', 'copilot')),
  link        TEXT NOT NULL DEFAULT '',
  audience    TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'seeker', 'initiate')),
  active      INTEGER NOT NULL DEFAULT 1,
  priority    INTEGER NOT NULL DEFAULT 100,
  created_by  TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- 4. News posts: a short story about a recent event, with photos (stored in the flyers table).
--    Photos are published only when the editor confirms the people shown agreed (and a parent agreed for any child).
CREATE TABLE IF NOT EXISTS news (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL,
  summary       TEXT NOT NULL DEFAULT '',
  body          TEXT NOT NULL DEFAULT '',
  event_id      TEXT,
  photos        TEXT NOT NULL DEFAULT '[]',   -- JSON [{id, caption}]
  photo_consent INTEGER NOT NULL DEFAULT 0,
  audience      TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'initiate')),
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at  INTEGER,
  created_by    TEXT,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_pub ON news(status, published_at);

-- 5. The weekly newsletter: one row per week and version (everyone / initiates).
--    plan = what the editor picked (ids); content = the issue as published (kept as it was, for the archive).
CREATE TABLE IF NOT EXISTS newsletters (
  id            TEXT PRIMARY KEY,
  week          TEXT NOT NULL,                -- Monday of the issue week, YYYY-MM-DD (center time)
  version       TEXT NOT NULL CHECK (version IN ('all', 'initiate')),
  title         TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  plan          TEXT NOT NULL DEFAULT '{}',
  content       TEXT,
  published_at  INTEGER,
  created_by    TEXT,
  updated_by    TEXT,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  UNIQUE (week, version)
);
CREATE INDEX IF NOT EXISTS idx_newsletters_pub ON newsletters(version, status, week);

-- Seed: quotes and tips
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-001', 'When we sit with sincerity and love in our hearts for God, we become receptive to receive what God sends us from within.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-002', 'When we realize life’s impermanence, we seek a love that will not end.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-003', 'When the soul reunites with God, we are immersed eternally in love and bliss.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-004', 'In meditation, we should not be disturbed by thoughts generated from our mind.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-005', 'We have forgotten our connection with God. Meditation helps us reconnect back.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-006', 'We are searching for Love all over the world and it lies buried right within us.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-007', 'Ups and downs in life are going to happen in the lives of all of us. It is equipoise that we need.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-008', 'Truth is one. Whoever comes in contact with God carries back the same truth.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-009', 'True happiness comes when we connect with the source of joy within us: our soul and God.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-010', 'To achieve union of our soul with God, we must have a yearning for God.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-011', 'The ultimate end of the journey is merging back into God, an infinite ocean of consciousness and love.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-012', 'The soul has forgotten its true self. Meditation helps it realize it is a part of God.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-013', 'The power that moves the body is the power of God.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-014', 'Just as a diamond sparkles with light, each soul sparkles with the spark of God.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-015', 'The soul within us, like God, is consciousness, Light, bliss, and love.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-016', 'It is the experience of the soul merging with God which gives us true peace of the soul. And when we achieve this state, it transforms our entire life.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-017', 'Not a day of our lives should pass without spending some time in meditation.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-018', 'Meditation opens our vision to see unity in the diverse fabric of life.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-019', 'Meditation should be an effortless effort.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-020', 'If you don’t go within, you go without.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-021', 'If we dive into the depths of spirituality we will rise high to our spiritual goal of self-knowledge and God-realization.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-022', 'Human beings were not made for time, time was made for human beings.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-023', 'Heal the world, one broken heart at a time.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-024', 'God is always loving, always wise, and always caring.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-025', 'When we develop ethical qualities, our spiritual growth comes in leaps and bounds.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-026', 'When we meditate, our soul comes in contact with the vibrating principle of God, the current of Light and Sound.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-027', 'Break through the illusion of the world with the power of meditation.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-028', 'Being receptive is like being an empty cup. This describes the attitude we should adopt in meditation and in our spiritual life.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-029', 'At the level of soul, we are made of the same essence of God, which is love, consciousness, bliss, and Light.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Spiritual Quotes', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-030', 'Through meditation, we realize that we have a source of peace and love within us that can enrich our lives.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Healing the Body through Meditation', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-031', 'Spirituality is being sensitive and attuned to the needs of others.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Serving God’s Creation', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-032', 'As we enter the inner sanctum of our hearts, we find that there is Light within us.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, Making Human Unity a Reality in Today’s World', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-033', 'By sitting regularly, we will become more proficient in our meditations.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, A Healthy Attitude to Failure', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-034', 'As we experience the Light within us through meditation, we also awaken to the realization that the same Light shines in all.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, How to Conquer Anger and Stress', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO quotes (id, text, author, source, audience, active, created_at, updated_at) VALUES ('qt-035', 'Just as we cannot see the seeds in the ground that later sprout into buds and flowers, we may not see the fruits of our meditation right away. But with diligent practice the blossoms will appear.', 'Sant Rajinder Singh Ji Maharaj', 'sos.org, God’s Game of Love', 'all', 1, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-signin', 'Sign in once for sosmn.org and Copilot', 'One sign-in with Google or Microsoft works on both sosmn.org and Meditation Copilot.', 'You don''t need two accounts. Sign in on sosmn.org or in Copilot with the same Google or Microsoft account, and you''re signed in on both in that browser.

- Your RSVPs, check-ins and favourites follow you.
- We never see or store your password.
- Sign out from the account button at the top right.', 'site', '/', 'all', 1, 10, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-calendar', 'Find events fast on the Calendar', 'The Calendar has Upcoming, Recent and Month views, and remembers where you were.', 'Open Calendar on sosmn.org and choose a view:

- **Upcoming**: everything from yesterday through the next 30 days. Tap Show more to look further ahead.
- **Recent**: events from the past month, with Show earlier to go back.
- **Month**: the classic month grid.

The address bar keeps your place, so you can share the link with a friend.', 'site', '/calendar/', 'all', 1, 20, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-favourites', 'Star your favourite events', 'Tap ☆ on an event (or the whole series) to find it again under ★ Favourites.', 'On any event page, tap ☆ to save just that event, or the whole series if it repeats (for example a weekly satsang).

Open Calendar → ★ Favourites to see only your saved events. Favourites are private: nobody at the center can see them.', 'site', '/calendar/?fav=1', 'all', 1, 30, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-rsvp', 'Tell us you''re coming', 'Tap Going on an event and add guests, so volunteers can plan seats and food.', 'On an event page, tap **Going**. If friends or family are coming with you, add them as guests.

It helps the volunteers plan seating, food and children''s programs. Plans changed? Tap again to change your answer.', 'site', '/', 'all', 1, 40, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-checkin', 'Check in with the QR code', 'Scan the QR code at the welcome table to check in in seconds.', 'When you arrive, scan the QR code at the welcome table with your phone''s camera and tap **Check in**.

After checking in you can leave a short, private note for the center (a question, a suggestion or a thank-you). Notes stay private unless you tick that the center may share them.', 'site', '/', 'all', 1, 50, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-sitting-time', 'Set your daily sitting time', 'Choose a time to meditate each day; Copilot shows it on Today with a ▶ Start timer button.', 'A regular time makes daily meditation much easier.

- Open Meditation Copilot and go to **Today**.
- Tap **Set your daily sitting time** and choose the time that suits you.
- From then on, Today shows your next sitting. When it''s time, tap **▶ Start timer**.

It''s a simple commitment to yourself, with no challenge and no points needed.', 'copilot', '/copilot/#home', 'all', 1, 60, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-timer', 'Meditate with the timer', 'The Copilot timer can ring a gentle bell at the start and the end of your sitting.', 'Open **Timer** in Copilot, choose your minutes and tap Start.

- Turn the start and end bells on or off.
- Each sitting is added to your record, and counts toward any challenge you''ve joined.', 'copilot', '/copilot/#timer', 'all', 1, 70, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-challenges', 'Join a challenge', 'Challenges help you build a habit: meditation, attending the center, or reading and learning.', 'In Copilot, open **Roadmap** to see every challenge in one list: meditation, attending the center, and reading and learning.

Tap a challenge to see what it asks, choose your minutes, and start. You can also **create your own**, for example early-morning (Amrit Vela) meditation.', 'copilot', '/copilot/#roadmap', 'all', 1, 80, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-learn', 'Read, watch and learn', 'Learn in Copilot has articles, books, talks and short quizzes chosen by the center.', 'Open **Learn** in Copilot to find articles, recommended books, video talks and short quizzes.

- Mark articles and chapters as read, and watch talks right in the app.
- Take a quiz to check what you''ve learned. You can try again after a few minutes.
- Your reading history stays private to you.', 'copilot', '/copilot/#learn', 'all', 1, 90, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-quote', 'Quote of the day', 'Start each day with a short quote from Sant Rajinder Singh Ji Maharaj on Copilot''s Today page.', 'Every day, **Today** in Copilot shows a new quote. Read it in the morning and carry one thought with you through the day.

The Daily Quote · 30 days challenge turns this into a habit, and you can catch up on a day you missed.', 'copilot', '/copilot/#home', 'all', 1, 100, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-install', 'Put Copilot on your home screen', 'Add Meditation Copilot to your phone''s home screen so it opens like an app.', 'Open sosmn.org/copilot on your phone.

- **iPhone (Safari)**: tap Share, then **Add to Home Screen**.
- **Android (Chrome)**: tap the ⋮ menu, then **Install app** or **Add to Home screen**.

It opens full-screen, like any other app.', 'copilot', '/copilot/', 'all', 1, 110, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-tour', 'Take the Copilot tour', 'New to Copilot? Getting started and a short tour are on the Today page.', 'Open Copilot and look for **Getting started** on Today: seven small steps from setting your sitting time to joining your first challenge.

You can replay the short tour any time from your account (tap your name at the top).', 'copilot', '/copilot/#home', 'all', 1, 120, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
INSERT OR IGNORE INTO tips (id, title, short, detail, app, link, audience, active, priority, created_at, updated_at) VALUES ('tip-journey', 'The 10,000-hour journey', 'Initiates can plan their meditation toward 10,000 hours in Copilot.', 'Once you''ve told Copilot you''re initiated, **Roadmap** offers the optional 10,000-hour journey.

Answer a few quick questions (such as your initiation date, daily minutes and a target year) and Copilot shows the daily time that gets you there, and your progress along the way.', 'copilot', '/copilot/#roadmap', 'initiate', 1, 130, strftime('%s','now') * 1000, strftime('%s','now') * 1000);
