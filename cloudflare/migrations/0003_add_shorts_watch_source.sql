-- Add 'shorts' to allowed watch source values across watch_history, watch_daily_stats, watch_hourly_stats
-- Safe table-rebuild migration preserving 100% of existing rows and indexes.

CREATE TABLE watch_history_new (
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
INSERT INTO watch_history_new SELECT * FROM watch_history;
DROP TABLE watch_history;
ALTER TABLE watch_history_new RENAME TO watch_history;
CREATE INDEX IF NOT EXISTS idx_watch_history_user_last ON watch_history (user_id, last_watched_at DESC);
CREATE INDEX IF NOT EXISTS idx_watch_history_user_channel ON watch_history (user_id, channel_id);
CREATE INDEX IF NOT EXISTS idx_watch_history_user_source_last ON watch_history (user_id, source, last_watched_at DESC);

CREATE TABLE watch_daily_stats_new (
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  channel_name TEXT NOT NULL DEFAULT '',
  stat_date TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'viewer' CHECK (source IN ('viewer', 'music', 'shorts')),
  watch_seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, channel_id, stat_date, source)
);
INSERT INTO watch_daily_stats_new SELECT * FROM watch_daily_stats;
DROP TABLE watch_daily_stats;
ALTER TABLE watch_daily_stats_new RENAME TO watch_daily_stats;
CREATE INDEX IF NOT EXISTS idx_watch_daily_user_date ON watch_daily_stats (user_id, stat_date DESC);
CREATE INDEX IF NOT EXISTS idx_watch_daily_user_source_date ON watch_daily_stats (user_id, source, stat_date DESC);

CREATE TABLE watch_hourly_stats_new (
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  stat_date TEXT NOT NULL,
  stat_hour INTEGER NOT NULL CHECK (stat_hour >= 0 AND stat_hour <= 23),
  source TEXT NOT NULL DEFAULT 'viewer' CHECK (source IN ('viewer', 'music', 'shorts')),
  watch_seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, channel_id, stat_date, stat_hour, source)
);
INSERT INTO watch_hourly_stats_new SELECT * FROM watch_hourly_stats;
DROP TABLE watch_hourly_stats;
ALTER TABLE watch_hourly_stats_new RENAME TO watch_hourly_stats;
CREATE INDEX IF NOT EXISTS idx_watch_hourly_user_date ON watch_hourly_stats (user_id, stat_date, stat_hour);
