# #403 PTT recent snapshot experiment

Review only. Based on phase 2 at 4e363e8b9169f0594d605c16b5f18dc32cd4da7a.
No deployment, migration, scheduler change or live D1 measurement is included.

## Offline review (Node 24.24)

From repository root, without credentials:

```sh
(cd ptt_offline/recent_snapshot && sha256sum -c SHA256SUMS)
node --test ptt_offline/test_recent_snapshot.mjs ptt_offline/test_tail_incremental.mjs ptt_offline/test_batch1_edge_cache_and_projection.mjs
node --test ptt_offline/test*.mjs
```

Focused suite 20/20. Full suite 112/120 vs 105/113 on base, same eight failures.
The fixture runs real SQLite SQL and Worker routing, with mocked HTTP for owner mode.
A five-row gap returned one snapshot row plus five delta rows. SQL results are
not D1 billing measurements. MAX(rowid), write guards, rebuilds and misses cost reads.

## Boundaries

* Publisher still writes canonical rows. This derived copy cannot replace delivery
  from the collector. No changes to history, tail cursors, today, or static assets.
* Separate optional migration in this directory only. Do not include in automatic
  migration discovery. Only the owner tool writes the single cache row.
* owner.mjs requires Node 24.24, owner-local CLOUDFLARE_ACCOUNT_ID and
  CLOUDFLARE_API_TOKEN. It targets the existing public D1 database. Both modes
  access live D1 and incur reads. Do not run during offline review.
  --preview N performs read-only construction. --write-snapshot N also upserts,
  after separately approved migration. N is 1 to 1440 ticks, 60 seconds apart.
  Use one process. Restart always reseeds. A statement crossing 250k reported
  reads or 1500 writes stops the session after the fact. No retries or daily cap.
* Each tick checks the insertion watermark. Idle ticks skip updates except
  every 15 minutes, day change or reset. Rebuild reads up to 1001 candidates
  per Taipei day for at most two days. A continuously running day with 96
  rebuilds can return up to 192192 seed rows before deltas and other costs.
  Frequent restarts can wipe out savings. Compare against actual legacy misses.
* Worker opt-in requires PTT_RECENT_SNAPSHOT_READ set to the string true.
  Only legacy recent limit 1000 (also default), without tail or since, is eligible.
  The edge key is separate, TTL 30s. On an edge miss the API supplements
  up to 100 inserted rowids directly, independent of the next owner tick.
  Larger gaps, unknown table, invalid digest, wrong day or age over 975s
  fall back to the original query. No extra DB work with the flag off.
* Rollback by disabling the flag and stopping the optional tool. Leave the
  table intact. Existing client caches may persist. No Publisher rollback needed.

## Review before considering activation

1. MAX(rowid) assumes append-only data and stable rowids. In-place floor edits,
   deletions and reused rowids can remain stale until rebuild or expiration.
   Disable before repairs or maintenance and reseed afterwards. Verify production
   mutation paths before enabling. Never use this for immediate redaction.
2. Verify D1 REST binding size, RETURNING, type conversion, actual query plans,
   account budget, Worker CPU for parsing and hashing, and payload sizes in
   isolation first. A payload above 1.8 MB stops the tool. The previous cache
   expires independently. No reduced response bandwidth is promised.
3. Compare the exact deployed API source and packaging including read.mjs.
   Check legacy JSON parity at midnight, idle and burst load, all D1 reads
   and writes over comparable 24h windows including builder costs, and latency.
   No production acceptance or daily savings claimed.
