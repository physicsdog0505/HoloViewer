-- Optional, owner-applied, independent of canonical migrations and checkpoints.
CREATE TABLE IF NOT EXISTS ptt_direct_snapshot (
  id INTEGER PRIMARY KEY CHECK(id=1),
  generated_ms INTEGER NOT NULL,
  payload TEXT NOT NULL CHECK(length(CAST(payload AS BLOB))<=1800000)
);
