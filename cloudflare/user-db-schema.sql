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
  source TEXT NOT NULL DEFAULT 'viewer' CHECK (source IN ('viewer', 'music', 'shorts')),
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
  source TEXT NOT NULL DEFAULT 'viewer' CHECK (source IN ('viewer', 'music', 'shorts')),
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
  source TEXT NOT NULL DEFAULT 'viewer' CHECK (source IN ('viewer', 'music', 'shorts')),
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

-- Phase 1 Music Playlists, External OAuth Identities & Crowdsourced Timestamp Calibration
CREATE TABLE IF NOT EXISTS user_identities (
  provider TEXT NOT NULL CHECK (provider IN ('google', 'discord')),
  provider_user_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  provider_username TEXT NOT NULL DEFAULT '',
  provider_avatar TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (provider, provider_user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_identities_user
  ON user_identities (user_id, provider);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'unlisted', 'public')),
  cover_video_id TEXT NOT NULL DEFAULT '',
  item_count INTEGER NOT NULL DEFAULT 0,
  total_duration_seconds INTEGER NOT NULL DEFAULT 0,
  voice_source TEXT NOT NULL DEFAULT 'none' CHECK (voice_source IN ('none', 'discord', 'native_webrtc')),
  voice_config_json TEXT NOT NULL DEFAULT '{}',
  items_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playlists_owner_updated
  ON playlists (owner_user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_playlists_public_updated
  ON playlists (visibility, updated_at DESC);

CREATE TABLE IF NOT EXISTS playlist_items (
  id TEXT PRIMARY KEY,
  playlist_id TEXT NOT NULL,
  video_id TEXT NOT NULL,
  track_index INTEGER NOT NULL DEFAULT 1,
  song_id TEXT NOT NULL DEFAULT '',
  base_start_seconds INTEGER NOT NULL,
  base_end_seconds INTEGER,
  custom_start_seconds INTEGER,
  custom_end_seconds INTEGER,
  title_snapshot TEXT NOT NULL DEFAULT '',
  artist_snapshot TEXT NOT NULL DEFAULT '',
  channel_id_snapshot TEXT NOT NULL DEFAULT '',
  channel_name_snapshot TEXT NOT NULL DEFAULT '',
  singers_json TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playlist_items_playlist_order
  ON playlist_items (playlist_id, sort_order ASC, created_at ASC);

CREATE TABLE IF NOT EXISTS timestamp_feedbacks (
  video_id TEXT NOT NULL,
  base_start_seconds INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  track_index INTEGER NOT NULL DEFAULT 1,
  song_id TEXT NOT NULL DEFAULT '',
  base_end_seconds INTEGER,
  suggested_start_seconds INTEGER,
  suggested_end_seconds INTEGER,
  start_delta_seconds INTEGER,
  end_delta_seconds INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (video_id, base_start_seconds, user_id)
);

CREATE INDEX IF NOT EXISTS idx_timestamp_feedbacks_video
  ON timestamp_feedbacks (video_id, base_start_seconds);

-- Phase 2: 24H Marathon & DJ Live Sync Radio Rooms
CREATE TABLE IF NOT EXISTS radio_rooms (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  playlist_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'marathon_24h' CHECK (mode IN ('marathon_24h', 'dj_live')),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'unlisted')),
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'ended')),
  epoch_start_sec INTEGER NOT NULL,
  state_json TEXT NOT NULL DEFAULT '{}',
  listener_count INTEGER NOT NULL DEFAULT 0,
  voice_source TEXT NOT NULL DEFAULT 'none' CHECK (voice_source IN ('none', 'discord', 'native_webrtc')),
  voice_config_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_radio_rooms_public_live
  ON radio_rooms (status, visibility, listener_count DESC, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_radio_rooms_owner
  ON radio_rooms (owner_user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_radio_rooms_playlist
  ON radio_rooms (playlist_id, status);

-- Dedicated subtitle error report queue (dual-written alongside discussion feedback for direct auto-triage & rework)
CREATE TABLE IF NOT EXISTS subtitle_error_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  sec INTEGER NOT NULL DEFAULT 0,
  cue_id TEXT NOT NULL DEFAULT '',
  cue_start TEXT NOT NULL DEFAULT '',
  cue_end TEXT NOT NULL DEFAULT '',
  artifact TEXT NOT NULL DEFAULT '',
  text_excerpt TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  report_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'checked_ok', 'queued_rework', 'stale', 'dismissed', 'reworked')),
  diagnosis TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  checked_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_suberr_status_created
  ON subtitle_error_reports (status, report_count DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_suberr_video_dedupe
  ON subtitle_error_reports (video_id, dedupe_key, status);
