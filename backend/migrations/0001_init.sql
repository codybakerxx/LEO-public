-- LEO initial schema (Cloudflare D1 / SQLite)

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,              -- lower-cased name, used to sign in
  password_hash TEXT NOT NULL,                -- PBKDF2-SHA256
  password_salt TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Bearer tokens. Only a SHA-256 hash is stored.
--   app       = signed-in app or website (full access)
--   widget    = Scriptable / home screen widget (read-only: widget data and photos)
--   connector = AI connector for Claude or ChatGPT (send notes, moods, countdowns; read widget)
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL DEFAULT 'app',
  label TEXT,
  created_at INTEGER NOT NULL
);

-- Failed sign-in attempts, so guessing passcodes gets locked out.
CREATE TABLE login_failures (
  name_key TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX login_failures_by_name ON login_failures(name_key, at);

CREATE TABLE couples (
  id TEXT PRIMARY KEY,
  user_a TEXT NOT NULL REFERENCES users(id),
  user_b TEXT REFERENCES users(id),
  together_since TEXT,                        -- ISO date, e.g. 2021-06-14
  created_at INTEGER NOT NULL
);

CREATE TABLE invites (
  code TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id),
  expires_at INTEGER NOT NULL
);

-- Everything one partner sends the other: notes, moods, photos, drawings.
CREATE TABLE posts (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id),
  author_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,                         -- 'note' | 'mood' | 'photo' | 'drawing'
  text TEXT,
  emoji TEXT,
  media_key TEXT,                             -- Workers KV key for photos/drawings
  via TEXT NOT NULL DEFAULT 'app',            -- 'app' | 'web' | 'ai'
  created_at INTEGER NOT NULL
);
CREATE INDEX posts_by_couple ON posts(couple_id, created_at DESC);

CREATE TABLE countdowns (
  id TEXT PRIMARY KEY,
  couple_id TEXT NOT NULL REFERENCES couples(id),
  title TEXT NOT NULL,
  date TEXT NOT NULL,                         -- ISO date
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);

-- APNs tokens. kind 'widget' = WidgetKit push token, 'app' = normal notifications.
-- Only used if the paid Apple Developer Program is ever added; LEO works without it.
CREATE TABLE push_tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
