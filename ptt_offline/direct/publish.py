"""Owner-local Publisher-ACKed recent-window snapshot loop.

Preview is offline. The source Collector and existing Publisher receipts are
read-only. Only ``--send`` writes the independent one-row D1 snapshot.
"""
import argparse
from contextlib import closing, nullcontext
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import http.client
import json
import os
from pathlib import Path
import re
import time

from ..collector_source_preview import open_source
from ..live_capture_publisher import (
    TPE, inspect_latest_article, state_for_source, content_digest,
    RECOVERY_MAX_DELAY_SECONDS,
)
from ..ptt_aid_identity import verify_aid_url
from ..public_today_contract import canonical_id, taipei_day
from ..publisher_cli import exclusive_lock

FIELDS = 'push_id aid source_line kind author content occurred_at floor source_url'.split()
MAX_CANDIDATES = 2_000
MAX_ARTICLES = 64
SOURCE_MAX_AGE_SECONDS = 5 * 60
WRITE = """INSERT INTO ptt_direct_snapshot
(id,generated_ms,source_checked_ms,digest,payload) VALUES(1,?,?,?,?)
ON CONFLICT(id) DO UPDATE SET generated_ms=excluded.generated_ms,
source_checked_ms=excluded.source_checked_ms,digest=excluded.digest,payload=excluded.payload
WHERE excluded.generated_ms>ptt_direct_snapshot.generated_ms RETURNING generated_ms"""


def period(now):
    return 15 if 19 <= now.astimezone(TPE).hour < 22 else 30


def parse_time(stamp):
    parsed = datetime.fromisoformat(str(stamp).replace('Z', '+00:00'))
    if parsed.tzinfo is None:
        raise ValueError('timezone required')
    return parsed.astimezone(timezone.utc)


def age(now, stamp):
    return (now - parse_time(stamp)).total_seconds()


def collector_checked_ms(db, now):
    row = db.execute("SELECT MAX(last_seen_at) FROM articles WHERE board='C_Chat'").fetchone()
    checked = parse_time(row[0] if row else None)
    seconds = (now - checked).total_seconds()
    if seconds < 0 or seconds > SOURCE_MAX_AGE_SECONDS:
        raise ValueError('Collector observation is stale')
    return int(checked.timestamp() * 1000)


def snapshot_article_ids(db, source_urls, now):
    urls = sorted(set(source_urls))
    cutoff = (now - timedelta(seconds=RECOVERY_MAX_DELAY_SECONDS)).isoformat(
        timespec='seconds').replace('+00:00', 'Z')
    placeholders = ','.join('?' for _ in urls)
    url_clause = f'a.url IN ({placeholders}) OR ' if urls else ''
    rows = db.execute(f"""
        SELECT a.id,MAX(p.collected_at) AS newest
        FROM articles a JOIN pushes p ON p.article_id=a.id
        WHERE a.board='C_Chat' AND ({url_clause}p.collected_at>=?)
        GROUP BY a.id ORDER BY newest DESC,a.id DESC LIMIT ?
    """, (*urls, cutoff, MAX_ARTICLES + 1)).fetchall()
    if len(rows) > MAX_ARTICLES:
        raise ValueError('too many relevant articles for bounded snapshot')
    return [row[0] for row in rows]


def query_candidates(rows, now):
    today = now.astimezone(TPE).date()
    previous = today - timedelta(days=1)
    order = lambda row: (row['occurred_at'], row['aid'],
                         row['source_line'], row['push_id'])
    current = sorted((row for row in rows if taipei_day(row['occurred_at']) == str(today)),
                     key=order, reverse=True)[:1_001]
    if len(current) > 1_000:
        return current
    prior_limit = 1 if len(current) == 1_000 else 1_001
    prior = sorted((row for row in rows if taipei_day(row['occurred_at']) == str(previous)),
                   key=order, reverse=True)[:prior_limit]
    candidates = current + prior
    if len(candidates) > MAX_CANDIDATES:
        raise ValueError('snapshot candidate budget exceeded')
    return candidates


def pack(rows, more):
    body = json.dumps({'candidates': rows, 'more': more}, ensure_ascii=False,
                      separators=(',', ':'))
    if len(body.encode()) > 1_800_000:
        raise ValueError('snapshot too large')
    return body


def build(db, state_dir, seed, now):
    if (seed.get('schema_version') != 'public-consumer-v1' or
            seed.get('window', {}).get('kind') != 'recent-tail' or
            not 0 <= age(now, seed['as_of']) <= RECOVERY_MAX_DELAY_SECONDS or
            not isinstance(seed.get('pushes'), list) or
            not 0 < len(seed['pushes']) <= MAX_CANDIDATES or
            type(seed.get('page', {}).get('has_more')) is not bool):
        raise ValueError('need a recent public full-window seed')
    if len(seed['pushes']) < 1_000 and seed['page']['has_more']:
        raise ValueError('inconsistent public seed')

    rows = {}
    for public in seed['pushes']:
        if (canonical_id(public) != public['push_id'] or
                not verify_aid_url('C_Chat', public['aid'], public['source_url']) or
                age(now, public['occurred_at']) < 0):
            raise ValueError('bad public seed')
        rows[public['push_id']] = {key: public[key] for key in FIELDS}
    if len(rows) != len(seed['pushes']):
        raise ValueError('duplicate seed')

    checked_ms = collector_checked_ms(db, now)
    initial_more_day = seed.get('_more_day')
    if initial_more_day is None and seed['page']['has_more']:
        initial_more_day = min(taipei_day(row['occurred_at']) for row in rows.values())
    today = now.astimezone(TPE).date()
    allowed_days = {str(today), str(today - timedelta(days=1))}
    if initial_more_day not in allowed_days:
        initial_more_day = None
    rows = {key: row for key, row in rows.items()
            if taipei_day(row['occurred_at']) in allowed_days}
    identities = {(row['aid'], row['source_line']): key for key, row in rows.items()}

    article_ids = snapshot_article_ids(
        db, (row['source_url'] for row in rows.values()), now)
    for article_id in article_ids:
        plan = inspect_latest_article(db, article_id=article_id)
        if plan['status'] != 'READY' or plan['scan_truncated']:
            raise ValueError('incomplete source')
        path = Path(state_for_source(state_dir, plan['source_identity']))
        if not path.exists():
            if any(0 <= age(now, row['occurred_at']) <= RECOVERY_MAX_DELAY_SECONDS
                   for row in plan['candidate_rows']):
                raise ValueError('new article awaiting Publisher baseline')
            continue
        ack = json.loads(path.read_text(encoding='utf8'))
        if (ack.get('source_identity') != plan['source_identity'] or
                ack.get('status') not in ('ACKED', 'BASELINED') or
                not isinstance(ack.get('accepted'), dict)):
            raise ValueError('Publisher state blocked')
        baseline = ack.get('baseline_source_line') or 0
        if type(baseline) is not int or baseline < 0:
            raise ValueError('invalid Publisher baseline')
        floors = plan['floor_by_source_line'] if plan['floor_authoritative'] else {}
        for source in plan['candidate_rows']:
            accepted = ack['accepted'].get(source['source_record_key'])
            if accepted is None:
                continue
            if accepted != content_digest(source):
                raise ValueError('source mutation')
            old = rows.get(source['push_id'])
            if old is None:
                if source['source_line'] <= baseline:
                    continue
                if not 0 <= age(now, source['occurred_at']) <= RECOVERY_MAX_DELAY_SECONDS:
                    continue
            identity = (source['aid'], source['source_line'])
            if identities.setdefault(identity, source['push_id']) != source['push_id']:
                raise ValueError('conflicting local and published identity')
            projected = {key: source[key] for key in FIELDS}
            projected['floor'] = floors.get(source['source_line'], old and old['floor'])
            if old and projected['kind'] is None:
                projected['kind'] = old['kind']
            rows[source['push_id']] = projected

    candidates = query_candidates(rows.values(), now)
    if not candidates:
        raise ValueError('empty recent window')
    if len(candidates) < 1_000 and initial_more_day:
        raise ValueError('canonical reseed required for unknown older rows')
    more = len(candidates) > 1_000 or bool(initial_more_day)
    return candidates, more, checked_ms, initial_more_day


def upload(ms, checked_ms, body):
    account = os.environ['CLOUDFLARE_ACCOUNT_ID']
    database = os.environ['PTT_SNAPSHOT_DATABASE_ID']
    if not re.fullmatch('[0-9a-f]{32}', account) or not re.fullmatch(
            '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}', database):
        raise ValueError('invalid destination')
    digest = sha256(body.encode()).hexdigest()
    conn = http.client.HTTPSConnection('api.cloudflare.com', timeout=10)
    try:
        conn.request('POST', f'/client/v4/accounts/{account}/d1/database/{database}/query',
                     json.dumps({'sql': WRITE,
                                 'params': [str(ms), str(checked_ms), digest, body]},
                                ensure_ascii=False).encode(),
                     {'Authorization': 'Bearer ' + os.environ['PTT_SNAPSHOT_TOKEN'],
                      'Content-Type': 'application/json'})
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError('write failed')
        data = json.load(response)
        statement, = data['result']
        if not (data['success'] and statement['success'] and
                statement['results'] == [{'generated_ms': ms}]):
            raise RuntimeError('write not confirmed')
    finally:
        conn.close()


def can_reuse(last_ack, now, checked_ms, body):
    """Keep the previous confirmed row only within both Worker freshness limits."""
    if last_ack is None:
        return False
    sent_at, source_ms, previous = last_ack
    elapsed = (now - sent_at).total_seconds()
    # Worker rejects rows after 90s and source observations after 300s.
    # Target a 60s heartbeat, allowing <1s of scheduler jitter.
    return (0 < elapsed < 61 - period(now) and
            now.astimezone(TPE).date() == sent_at.astimezone(TPE).date() and
            source_ms <= checked_ms and
            int(now.timestamp() * 1000) - source_ms < (SOURCE_MAX_AGE_SECONDS - 60) * 1000 and
            body == previous)


def run(args):
    seed = json.loads(args.seed.read_text(encoding='utf8'))
    last_ack = None
    for index in range(args.cycles):
        now = datetime.now(timezone.utc)
        with closing(open_source(args.source)) as db:
            db.execute('BEGIN')
            rows, more, checked_ms, more_day = build(db, args.state_dir, seed, now)
        body = pack(rows, more)
        mode = 'offline'
        if args.send or args.coalesce_unchanged:
            if (datetime.now(timezone.utc) - now).total_seconds() >= period(now):
                raise RuntimeError('snapshot build exceeded interval')
            if args.coalesce_unchanged and can_reuse(last_ack, now, checked_ms, body):
                mode = 'unchanged' if args.send else 'would_skip'
            else:
                if args.send:
                    upload(int(now.timestamp() * 1000), checked_ms, body)
                mode = 'sent' if args.send else 'would_send'
                # Offline projections live only in this loop and never authorize a send.
                if args.coalesce_unchanged:
                    last_ack = (now, checked_ms, body)
        print(json.dumps({'mode': mode,
                          'bytes': len(body.encode()), 'candidates': len(rows),
                          'visible_max': min(1_000, len(rows)),
                          'source_checked_ms': checked_ms,
                          'interval': period(now)}), flush=True)
        seed = dict(seed, pushes=rows, as_of=now.isoformat(),
                    page={'has_more': more}, _more_day=more_day)
        if index + 1 < args.cycles:
            step = period(datetime.now(timezone.utc))
            time.sleep(step - time.time() % step)


def main():
    parser = argparse.ArgumentParser()
    for name in ('source', 'state-dir', 'seed'):
        parser.add_argument('--' + name, type=Path, required=True)
    parser.add_argument('--cycles', type=int, default=1)
    parser.add_argument('--send', action='store_true')
    parser.add_argument('--coalesce-unchanged', action='store_true',
                        help='Skip identical confirmed snapshots for less than 60s within this run')
    args = parser.parse_args()
    if not 1 <= args.cycles <= 3_240:
        parser.error('cycles must be 1..3240')
    if not args.state_dir.is_dir():
        parser.error('existing Publisher state directory required')
    lock = args.state_dir / '.direct-snapshot.lock'
    with exclusive_lock(lock) if args.send else nullcontext():
        run(args)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        raise SystemExit('Snapshot stopped: ' + type(exc).__name__ +
                         '. Check local inputs and D1 state.')
