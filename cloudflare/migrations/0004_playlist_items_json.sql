-- HoloDocchi Music: Single-row Playlist Items JSON Storage
-- Additive Migration 0004 for Cloudflare D1 (holoviewer-users / USER_DB)
-- Reduces playlist read/write D1 row usage by 30x-100x (1 playlist = 1 row).

ALTER TABLE playlists ADD COLUMN items_json TEXT;
