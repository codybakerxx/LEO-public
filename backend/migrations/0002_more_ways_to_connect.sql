-- Round 2 features: scheduled notes, hearts, thinking-of-you taps, doodles, shared lists,
-- widget colors, free web push notifications with quiet hours.

-- When a post becomes visible to the partner. NULL = as soon as it's sent (created_at).
ALTER TABLE posts ADD COLUMN show_at INTEGER;
-- 0 = partner not notified yet (used for scheduled notes).
ALTER TABLE posts ADD COLUMN notified INTEGER NOT NULL DEFAULT 1;
-- The partner's reaction to this post, e.g. a heart.
ALTER TABLE posts ADD COLUMN reaction TEXT;
ALTER TABLE posts ADD COLUMN reacted_at INTEGER;
CREATE INDEX posts_due ON posts(notified, show_at);

-- Per-person settings.
ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'plum';  -- colors of *your* widget
ALTER TABLE users ADD COLUMN time_zone TEXT;                      -- e.g. America/Chicago, from the browser
ALTER TABLE users ADD COLUMN quiet_from TEXT;                     -- "22:00", no notifications from here...
ALTER TABLE users ADD COLUMN quiet_to TEXT;                       -- ...until here, e.g. "07:00"

-- Shared lists: bucket list, date ideas, groceries, anything.
CREATE TABLE list_items (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id),
  list TEXT NOT NULL,
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  added_by TEXT NOT NULL REFERENCES users(id),
  via TEXT NOT NULL DEFAULT 'app',
  created_at INTEGER NOT NULL,
  done_at INTEGER
);
CREATE INDEX list_items_by_couple ON list_items(couple_id, list, done, created_at);

-- Free web push (works on iPhone when LEO is added to the home screen, iOS 16.4+).
CREATE TABLE web_push_subs (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Small server settings, e.g. the web push signing key (made automatically on first use).
CREATE TABLE app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
