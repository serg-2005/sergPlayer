CREATE TABLE IF NOT EXISTS profiles (
  account_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  size INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  blob TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (account_id, profile_id)
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
