-- HoloViewer Independent User & Watch History Database Schema (Cloudflare D1 / SQLite)
-- Designed for minimal row writes (UPSERT rollups) and indexed reads (no full-table scans).

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,                      -- Google OIDC sub (stable unique user ID)
  email TEXT,
  name TEXT,
  avatar TEXT,
  sync_yt_embed INTEGER NOT NULL DEFAULT 0 CHECK (sync_yt_embed IN (0, 1)),
  pause_history INTEGER NOT NULL DEFAULT 0 CHECK (pause_history IN (0, 1)),
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS watch_history (
  user_id TEXT NOT NULL,
  video_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'viewer' CHECK (source IN ('viewer', 'music')),
  channel_id TEXT NOT NULL,
  video_title TEXT NOT NULL DEFAULT '',
  channel_name TEXT NOT NULL DEFAULT '',
  watch_seconds INTEGER NOT NULL DEFAULT 0,
  last_position INTEGER NOT NULL DEFAULT 0,
  watch_count INTEGER NOT NULL DEFAULT 1,
  first_watched_at INTEGER NOT NULL,
  last_watched_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, video_id, source)
);

CREATE INDEX IF NOT EXISTS idx_watch_history_user_last
  ON watch_history (user_id, last_watched_at DESC);

CREATE INDEX IF NOT EXISTS idx_watch_history_user_channel
  ON watch_history (user_id, channel_id);

CREATE INDEX IF NOT EXISTS idx_watch_history_user_source_last
  ON watch_history (user_id, source, last_watched_at DESC);

CREATE TABLE IF NOT EXISTS watch_daily_stats (
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  channel_name TEXT NOT NULL DEFAULT '',
  stat_date TEXT NOT NULL,                  -- YYYY-MM-DD (local date reported by client or UTC)
  source TEXT NOT NULL DEFAULT 'viewer' CHECK (source IN ('viewer', 'music')),
  watch_seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, channel_id, stat_date, source)
);

CREATE INDEX IF NOT EXISTS idx_watch_daily_user_date
  ON watch_daily_stats (user_id, stat_date DESC);

CREATE INDEX IF NOT EXISTS idx_watch_daily_user_source_date
  ON watch_daily_stats (user_id, source, stat_date DESC);

CREATE TABLE IF NOT EXISTS watch_hourly_stats (
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  stat_date TEXT NOT NULL,
  stat_hour INTEGER NOT NULL CHECK (stat_hour >= 0 AND stat_hour <= 23),
  source TEXT NOT NULL DEFAULT 'viewer' CHECK (source IN ('viewer', 'music')),
  watch_seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, channel_id, stat_date, stat_hour, source)
);

CREATE INDEX IF NOT EXISTS idx_watch_hourly_user_date
  ON watch_hourly_stats (user_id, stat_date, stat_hour);

CREATE TABLE IF NOT EXISTS favorites (
  user_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('channel', 'video')),
  target_id TEXT NOT NULL,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  meta_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_favorites_user_type
  ON favorites (user_id, target_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_favorites_type_target
  ON favorites (target_type, target_id, created_at);

CREATE TABLE IF NOT EXISTS system_kv (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
