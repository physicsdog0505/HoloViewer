# #403 direct PTT snapshot trial

Review branch only. API base is `4e363e8b9169f0594d605c16b5f18dc32cd4da7a`.
The owner-assembled deployed frontend commit is not in this Git repository, so
the frontend overlay is pinned to the exact six active asset hashes observed on
2026-12-13 Taipei time and refuses later source drift. No deployment, D1
migration, Collector change, Publisher restart or installed schedule is included.

## Offline review

From the API repository root with Python 3.11+ and Node 24.24:

```sh
python3 -B -m unittest \
  ptt_offline.test_direct_publish \
  ptt_offline.test_live_capture_publisher \
  ptt_offline.test_recurring_publisher
node --test \
  ptt_offline/test_direct_snapshot.mjs \
  ptt_offline/test_tail_incremental.mjs \
  ptt_offline/test_batch1_edge_cache_and_projection.mjs
```

To review the frontend against a directory containing those six active files:

```sh
OUT="$(mktemp -d)/overlay"
python3 -B ptt_offline/direct/frontend.py "$ACTIVE_ASSETS" "$OUT"
node ptt_offline/direct/check_frontend.mjs "$ACTIVE_ASSETS" "$OUT"
```

The home timer and its API calls remain at 60 seconds. Discussion uses its
existing visibility and retry policy with a 120-second base interval. Visible
PTT readers and managed live collaboration use 30 seconds from 19:00 through
21:59 Taipei and 60 seconds otherwise. Hidden tabs skip timer work. Initial
loads, visibility refreshes and failures can add requests. VOD-only local
timers remain unchanged.

## Source and publication boundary

Bootstrap with a trusted, unmodified response from the canonical API endpoint
`/v1/ptt/recent?limit=1000` while direct reads are disabled. The response may
contain fewer than 1000 rows only when `has_more` is false. Never use arbitrary
uploaded JSON. Do not commit the source database, export, receipts or tokens.

```sh
python3 -B -m ptt_offline.direct.publish \
  --source "$COLLECTOR_DB" \
  --state-dir "$PUBLISHER_STATE_DIR" \
  --seed "$PUBLIC_EXPORT"
```

Default is one offline iteration. The trial reads the Collector database and
existing Publisher state read-only. A local row enters the snapshot only when
the existing Publisher receipt contains its exact accepted content digest.
Baseline-only and unacknowledged rows do not enter. Rows older than the accepted
two-hour recovery window do not enter through this path.

Every active source URL already represented in the window and every locally
observed article from the last two hours is checked, up to a fail-closed bound
of 64 articles. The snapshot stops if a current Publisher state is missing,
uncertain or mutated. It also stops when the Collector's latest article
observation is more than five minutes old. Repeatedly uploading an old window
therefore cannot keep direct reads healthy.

The local process preserves the same SQLite binary candidate boundary used by
the canonical API. It sends up to 2000 candidates in a single row. The Worker
performs the final JavaScript locale order and visible 1000-row slice. This
avoids Python/JavaScript ordering differences at equal timestamps. A legitimate
two-day window smaller than 1000 rows is allowed. If an old bootstrap says
unseen older rows exist but those rows are needed after rollover, the trial
stops and requires a fresh canonical seed instead of serving an incomplete
window.

## Activation and reversal boundaries

* `schema.sql` is an optional standalone migration. It changes no canonical
  table. Compare the exact deployed API source and bindings before considering
  an owner-local deployment. Bundle `direct/read.mjs`.
* Only explicit `--send` writes. `--cycles N` permits 1 through 3240 iterations
  under a separate local lock. Use a disposable D1 database first. Destination
  values come from owner-local `CLOUDFLARE_ACCOUNT_ID`,
  `PTT_SNAPSHOT_DATABASE_ID` and `PTT_SNAPSHOT_TOKEN`. No browser receives the
  token and no public upload endpoint is added.
* The row is conditionally replaced, carries the Publisher time, Collector
  observation time, SHA-256 payload digest and bounded JSON. Schedule is 15
  seconds at 19:00-21:59 Taipei and 30 seconds otherwise, at most 3240 attempts
  per complete day. This is a bounded trial, not an installed daemon.
* Set `PTT_DIRECT_READ` to the exact string `true` only after a healthy shadow
  copy has been monitored. Missing, corrupt, future, previous-day, over-90s
  Publisher or over-five-minute Collector state falls back to canonical SQL.
  Direct edge keys are separate with a 15-second TTL.
* Legacy recent and an initial tail request can use the one-row copy. Existing
  cursors finish on canonical incremental reads until normal rebase. Live today
  keeps canonical scope, gap and freshness evidence. History and non-tail VOD
  stay canonical.
* Compare 24-hour D1 reads and writes, Worker requests and CPU, response bytes,
  ordering, gaps and live-to-VOD transitions. Cursorless snapshot responses are
  full-window JSON. Cache coalescing only applies within one isolate. No live
  cost reduction is claimed before measurement.
* To reverse, disable `PTT_DIRECT_READ`, stop only this new loop and restore the
  prior frontend assets if reverting timing. Leave the optional table intact.
  The original Publisher requires no rollback.

## Optional unchanged snapshot check (offline first)

This option only applies to the direct snapshot trial. It has no effect on the
canonical Publisher, API, frontend polling, SQL schema or scheduled intervals.
Run the following with an approved local seed and read-only inputs. It does
not contact D1 or write receipts.

```sh
python3 -B -m ptt_offline.direct.publish \
  --source "$COLLECTOR_DB" --state-dir "$PUBLISHER_STATE_DIR" \
  --seed "$PUBLIC_EXPORT" --cycles 12 --coalesce-unchanged
```

Count `would_send` and `would_skip` lines. Offline projections assume successful
writes. In send mode only a confirmed upload can suppress a later identical
payload, including order and the pagination flag. A different payload is sent
on its usual tick. No receipt persists between runs. Use one exclusive writer
for the destination. The first tick, Taipei date change, source regression,
and a previous source observation aged at least 240s force another upload
if the existing source and publication gates pass. Failed uploads stop the run.

The target heartbeat for identical data is 60s with less than 1s scheduling
tolerance. The Worker still rejects a snapshot older than 90s or a source
observation older than 300s. Skipped ticks leave less slack for delays or an
outage. Compare canonical fallback traffic, D1 reads and writes, errors, and
freshness against the unmodified trial before adoption. A delayed refresh can
raise fallback reads. Remove the option on the next authorized run to restore
per-tick uploads. Do not enable a new trial solely to obtain these savings.

```sh
python3 -B -m unittest ptt_offline.test_direct_publish ptt_offline.test_direct_coalesce
```
