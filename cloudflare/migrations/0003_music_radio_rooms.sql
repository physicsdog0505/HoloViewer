-- HoloDocchi Music Phase 2: 24H Marathon & DJ Live Sync Radio Rooms
-- Additive Migration 0003 for Cloudflare D1 (holoviewer-users / USER_DB)
-- Safe to run multiple times (idempotent CREATE TABLE / CREATE INDEX IF NOT EXISTS).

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
