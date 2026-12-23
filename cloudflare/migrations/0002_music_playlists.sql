-- HoloDocchi Music MVP: Custom Playlists, Cut-Point Fine-Tuning & Timestamp Calibration
-- Additive Migration 0002 for Cloudflare D1 (holoviewer-users / USER_DB)
-- Safe to run multiple times (idempotent CREATE TABLE / CREATE INDEX IF NOT EXISTS).

-- 1. External OAuth Identities (links Google / Discord to users.id TEXT)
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

-- 2. User Custom Playlists (with Phase 2/3 SyncChannel & VoiceAdapter extension columns pre-reserved)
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
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_playlists_owner_updated
  ON playlists (owner_user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_playlists_public_updated
  ON playlists (visibility, updated_at DESC);

-- 3. Playlist Items (stores canonical anchor + per-playlist user cut-point overrides)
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

-- 4. Crowdsourced Timestamp Calibration Samples (1 user = 1 latest vote per performance)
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
