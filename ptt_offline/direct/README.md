# #403 Direct PTT snapshot and polling trial

Review branch only. Base API 4e363e8b9169f0594d605c16b5f18dc32cd4da7a.
Independent of the earlier D1 materializer experiment. Do not deploy this
branch's old site directory. Do not use Actions or change the running Collector,
incremental Publisher or static asset Workers.

## Offline review

From the repository root with Python 3.11+ and Node 24.24:

```sh
python3 -B -m unittest ptt_offline.test_direct_publish ptt_offline.test_live_capture_publisher ptt_offline.test_recurring_publisher
node --test ptt_offline/test_direct_snapshot.mjs ptt_offline/test_tail_incremental.mjs ptt_offline/test_batch1_edge_cache_and_projection.mjs
```

On a machine with an existing copy of the live frontend assets, set ASSETS
to its assets directory. The script checks six original hashes captured from
holodocchi.com on 2026-12-13 Taipei time and writes only to a new directory.
Source drift requires reviewing the new files. Preserve the rest of the live
site, including Learn, VOD, Analytics and discussion.

```sh
OUT="$(mktemp -d)/overlay"
python3 -B ptt_offline/direct/frontend.py "$ASSETS" "$OUT" &&
node ptt_offline/direct/check_frontend.mjs "$ASSETS" "$OUT"
```

The home timer and API calls are unchanged. Discussion uses its existing
visibility and retry policy, with a 120s base interval. The visible recent
feed, live viewer, live watchalong and managed live collab use 30s between
19:00 and 22:00 Taipei, 60s otherwise. Initial loads, visibility refreshes
and failure recovery can add calls. Local VOD sync timers are unchanged.
The helper is in ptt-tail.js. Mixed old helper versions retain minute polling.

## Owner-local process

For an offline preview, use a **trusted, unmodified** recent public JSON export
of /v1/ptt/recent?limit=1000 from the canonical API with direct reads off,
saved within two hours. This is the only bootstrap input beyond local source
and existing Publisher receipts. Never take an arbitrary uploaded file as seed.
Do not commit source, export, tokens or receipts.

```sh
python3 -B -m ptt_offline.direct.publish --source "$COLLECTOR_DB" --state-dir "$PUBLISHER_STATE_DIR" --seed "$PUBLIC_EXPORT"
```

Default is one offline iteration. The separate trial reads local SQLite
read-only, reuses the live time, ID and floor logic, and projects nine public
fields. A local baseline may include never-published rows. Only trusted seed
rows and eligible post-baseline additions within the two-hour recovery window
are used. Fresh rows may lead canonical ACKs. Review this publication decision
and local source coverage before live use. Four active articles are inspected.
Unknown or uncertain current article state, identity conflict or truncated
scan can halt the trial. No ACK mutation or D1 readback loop.

The in-memory window rolls forward every tick. A restart needs a fresh seed.
The trial requires 1000 rows in the two-day window. If too few, expired,
oversize or quarantined, stop and investigate. Do not retry a write with
uncertain outcome automatically. Local removals and canonical remaps may
require a new seed. Disable direct reads before maintenance. Check local
scan time and CPU on the owner machine. Sender stops on interval overrun.

## Activation boundaries and reversal

* Optional standalone schema.sql, no changes to existing tables. Compare
  exact deployed Worker source before any owner-local deployment. Bundle
  direct/read.mjs. PTT_DIRECT_READ must be the string true to opt in.
* Only explicit --send writes. --cycles N permits 1..3240 iterations, with a
  separate local process lock. Use a disposable D1 database first. Destination
  uses CLOUDFLARE_ACCOUNT_ID, PTT_SNAPSHOT_DATABASE_ID and PTT_SNAPSHOT_TOKEN
  with owner-local D1 rights. Never place the token in browser assets.
  This uses D1 REST directly, no new public endpoint or public Worker upload.
  Verify actual binding size, REST response types, RETURNING and D1 usage.
  One conditional replacement per tick, 15s peak, 30s otherwise, about
  3240 writes per full day. This is a bounded trial, no installed daemon.
* Monitor a healthy copy before enabling reads. Legacy recent and initial
  recent tail use one snapshot row on an edge miss. Live today additionally
  keeps existing scope and gap checks and returns up to 300 current-day rows.
  A copy carries no canonical cursor, so clients refetch a full window.
  Existing cursors continue until their normal reset (up to 30 minutes).
  Missing, invalid, over-90s or previous-day copies fall back to original SQL.
  Direct edge keys have a separate 15s TTL. History and non-tail today remain
  canonical. Freshness of a source is distinct from the time of uploading.
* Compare 24h D1 reads and writes, Worker requests, CPU, response bytes,
  PTT ordering, gap indicators and live-to-VOD transitions. Full-window JSON
  may increase bandwidth over incremental responses. Cache coalescing only
  applies within an isolate. No live savings or throughput guarantee.
* To reverse, turn off PTT_DIRECT_READ, stop only the new loop, restore the
  prior six assets if reverting timing changes. Leave the optional table intact.
  No original Publisher rollback is required.
