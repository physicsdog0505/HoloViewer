-- Independent optional migration. No triggers or changes to Publisher tables.
CREATE TABLE IF NOT EXISTS ptt_recent_snapshot (
  id INTEGER PRIMARY KEY CHECK (id=1),
  day TEXT NOT NULL,
  ceiling INTEGER NOT NULL CHECK (ceiling>=0),
  built_ms INTEGER NOT NULL,
  checked_ms INTEGER NOT NULL,
  digest TEXT NOT NULL,
  payload TEXT NOT NULL CHECK(length(CAST(payload AS BLOB))<=1800000)
);
