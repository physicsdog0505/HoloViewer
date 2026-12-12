"""Optional owner-local snapshot loop. Preview is offline, no Collector or ACK writes."""
import argparse
from contextlib import closing, nullcontext
from datetime import datetime, timezone
import http.client
import json
import os
from pathlib import Path
import re
import time

from ..collector_source_preview import open_source
from ..publisher_cli import exclusive_lock
from ..live_capture_publisher import (
    TPE, active_article_ids, inspect_latest_article, state_for_source,
    content_digest, RECOVERY_MAX_DELAY_SECONDS,
)
from ..ptt_aid_identity import verify_aid_url
from ..public_today_contract import canonical_id, taipei_day

FIELDS = 'push_id aid source_line kind author content occurred_at floor source_url'.split()
WRITE = """INSERT INTO ptt_direct_snapshot(id,generated_ms,payload) VALUES(1,?,?)
ON CONFLICT(id) DO UPDATE SET generated_ms=excluded.generated_ms,payload=excluded.payload
WHERE excluded.generated_ms>ptt_direct_snapshot.generated_ms RETURNING generated_ms"""


def period(now):
    return 15 if 19 <= now.astimezone(TPE).hour < 22 else 30


def age(now, stamp):
    return (now - datetime.fromisoformat(stamp.replace('Z', '+00:00'))).total_seconds()


def pack(rows, more):
    body = json.dumps({'pushes': rows, 'more': more}, ensure_ascii=False, separators=(',', ':'))
    if len(body.encode()) > 1_800_000:
        raise ValueError('snapshot too large')
    return body


def build(db, state_dir, seed, now):
    # Start with a trusted public export or our previous local copy. ACK files
    # also contain historical baseline digests; they alone cannot seed 1000 rows.
    if (seed.get('schema_version') != 'public-consumer-v1' or
            seed.get('window', {}).get('kind') != 'recent-tail' or
            not 0 <= age(now, seed['as_of']) <= RECOVERY_MAX_DELAY_SECONDS or
            len(seed['pushes']) != 1000 or type(seed['page']['has_more']) is not bool):
        raise ValueError('need recent full public seed')
    rows = {}
    for p in seed['pushes']:
        if (canonical_id(p) != p['push_id'] or
                not verify_aid_url('C_Chat', p['aid'], p['source_url']) or
                age(now, p['occurred_at']) < 0):
            raise ValueError('bad public seed')
        rows[p['push_id']] = {k: p[k] for k in FIELDS}
    if len(rows) != 1000:
        raise ValueError('duplicate seed')
    day = now.astimezone(TPE).date()
    rows = {k: p for k, p in rows.items() if
            (day - datetime.fromisoformat(taipei_day(p['occurred_at'])).date()).days in (0, 1)}
    identities = {(p['aid'], p['source_line']): key for key, p in rows.items()}
    sources = 0
    for article in active_article_ids(db, limit=4):
        plan = inspect_latest_article(db, article_id=article)
        if plan['status'] != 'READY' or plan['scan_truncated']:
            raise ValueError('incomplete source')
        path = Path(state_for_source(state_dir, plan['source_identity']))
        if not path.exists():
            if any(0 <= age(now, r['occurred_at']) <= RECOVERY_MAX_DELAY_SECONDS
                   for r in plan['candidate_rows']):
                raise ValueError('new article awaiting Publisher baseline')
            continue
        ack = json.loads(path.read_text(encoding='utf8'))
        if (ack['source_identity'] != plan['source_identity'] or
                ack['status'] not in ('ACKED', 'BASELINED')):
            raise ValueError('publisher state blocked')
        sources += 1
        floors = plan['floor_by_source_line'] if plan['floor_authoritative'] else {}
        for r in plan['candidate_rows']:
            prior = ack['accepted'].get(r['source_record_key'])
            if prior is not None and prior != content_digest(r):
                raise ValueError('source mutation')
            old = rows.get(r['push_id'])
            if old is None:
                if r['source_line'] <= (ack.get('baseline_source_line') or 0):
                    continue
                if not 0 <= age(now, r['occurred_at']) <= RECOVERY_MAX_DELAY_SECONDS:
                    continue
            key = (r['aid'], r['source_line'])
            if identities.setdefault(key, r['push_id']) != r['push_id']:
                raise ValueError('conflicting local and published identity')
            p = {k: r[k] for k in FIELDS}
            p['floor'] = floors.get(r['source_line'], old and old['floor'])
            if old and p['kind'] is None:
                p['kind'] = old['kind']
            rows[p['push_id']] = p
    if not sources or len(rows) < 1000:
        raise ValueError('no trusted full window')
    ordered = sorted(rows.values(), key=lambda p: (
        p['occurred_at'], p['aid'], p['source_line'], p['push_id']))
    return ordered[-1000:], len(rows) > 1000 or seed['page']['has_more']


def upload(ms, body):
    # Static destination, no redirects, no automatic retries, bound JSON.
    account = os.environ['CLOUDFLARE_ACCOUNT_ID']
    database = os.environ['PTT_SNAPSHOT_DATABASE_ID']
    if not re.fullmatch('[0-9a-f]{32}', account) or not re.fullmatch(
            '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}', database):
        raise ValueError('invalid destination')
    conn = http.client.HTTPSConnection('api.cloudflare.com', timeout=10)
    try:
        conn.request('POST', f'/client/v4/accounts/{account}/d1/database/{database}/query',
                     json.dumps({'sql': WRITE, 'params': [str(ms), body]},
                                ensure_ascii=False).encode(),
                     {'Authorization': 'Bearer ' + os.environ['PTT_SNAPSHOT_TOKEN'],
                      'Content-Type': 'application/json'})
        result = conn.getresponse()
        if result.status != 200:
            raise RuntimeError('write failed')
        data = json.load(result)
        stmt, = data['result']
        if not (data['success'] and stmt['success'] and
                stmt['results'] == [{'generated_ms': ms}]):
            raise RuntimeError('write not confirmed')
    finally:
        conn.close()


def main():
    parser = argparse.ArgumentParser()
    for name in ('source', 'state-dir', 'seed'):
        parser.add_argument('--' + name, type=Path, required=True)
    parser.add_argument('--cycles', type=int, default=1)
    parser.add_argument('--send', action='store_true')
    args = parser.parse_args()
    if not 1 <= args.cycles <= 3240:
        parser.error('cycles must be 1..3240')
    if not args.state_dir.is_dir():
        parser.error('existing Publisher state directory required')
    lock = args.state_dir / '.direct-snapshot.lock'
    with exclusive_lock(lock) if args.send else nullcontext():
        run(args)


def run(args):
    seed = json.loads(args.seed.read_text(encoding='utf8'))
    for i in range(args.cycles):
        now = datetime.now(timezone.utc)
        with closing(open_source(args.source)) as db:
            db.execute('BEGIN')
            rows, more = build(db, args.state_dir, seed, now)
        body = pack(rows, more)
        if args.send:
            if (datetime.now(timezone.utc) - now).total_seconds() >= period(now):
                raise RuntimeError('snapshot build exceeded interval')
            upload(int(now.timestamp()*1000), body)
        print(json.dumps({'mode': 'sent' if args.send else 'offline',
                          'bytes': len(body.encode()), 'count': len(rows),
                          'interval': period(now)}), flush=True)
        seed = dict(seed, pushes=rows, as_of=now.isoformat(), page={'has_more': more})
        if i+1 < args.cycles:
            step = period(datetime.now(timezone.utc))
            time.sleep(step - time.time() % step)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        raise SystemExit('Snapshot stopped: ' + type(exc).__name__ + '. Check local inputs and D1 state.')
