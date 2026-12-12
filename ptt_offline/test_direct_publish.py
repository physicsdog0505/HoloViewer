import json
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch

from ptt_offline.direct import publish as pub
from ptt_offline.ptt_aid_identity import aid_from_article_url

NOW = datetime.fromisoformat('2026-10-15T10:02:15+00:00')
URL = 'https://www.ptt.cc/bbs/C_Chat/M.1789081207.A.5FC.html'
AID = aid_from_article_url(URL)[1]


def public_fixture(count=1_000, more=False):
    pushes = []
    for number in range(1, count + 1):
        row = dict(author='user', content='test', aid=AID, source_url=URL,
                   occurred_at='2026-10-15T09:00:00Z', floor=number,
                   source_line=number, kind='推')
        row['push_id'] = pub.canonical_id(row)
        pushes.append(row)
    return dict(schema_version='public-consumer-v1', window={'kind': 'recent-tail'},
                as_of=NOW.isoformat(), pushes=pushes, page={'has_more': more})


class DirectPublisher(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.executescript("""
          CREATE TABLE articles(id INTEGER PRIMARY KEY,board,aid,url,title_hint,created_at,last_seen_at);
          CREATE TABLE pushes(id INTEGER PRIMARY KEY,article_id,source_line,source_page,kind,author,content,ptt_date,ptt_time,collected_at);
          CREATE TABLE article_screens(id INTEGER PRIMARY KEY,article_id,source_page,total_pages,start_line,end_line,captured_at);
        """)
        checked = (NOW - timedelta(seconds=30)).isoformat().replace('+00:00', 'Z')
        self.db.execute("INSERT INTO articles VALUES(1,'C_Chat',?,?,'t',?,?)",
                        (AID, URL, checked, checked))
        for number in [1_001, 1_002, 1_003]:
            self.db.execute(
                "INSERT INTO pushes VALUES(?,1,?,1,'推','a',?,'10/15','18:01','2026-10-15T10:01:30Z')",
                (number, number, str(number)))
        self.db.execute("INSERT INTO article_screens VALUES(1,1,1,1,1,1003,?)",
                        (checked,))
        plan = pub.inspect_latest_article(self.db, article_id=1)
        self.plan = plan
        self.state = Path(pub.state_for_source(self.temp.name, plan['source_identity']))
        accepted_row = next(row for row in plan['candidate_rows'] if row['source_line'] == 1_002)
        self.ack = dict(status='ACKED', source_identity=plan['source_identity'],
                        baseline_source_line=1_001,
                        accepted={accepted_row['source_record_key']: pub.content_digest(accepted_row)})
        self.state.write_text(json.dumps(self.ack))
        self.seed = public_fixture()

    def build(self):
        return pub.build(self.db, self.temp.name, self.seed, NOW)

    def test_only_publisher_acked_post_baseline_rows_are_added(self):
        before = self.state.read_bytes()
        rows, more, checked_ms, more_day = self.build()
        lines = {row['source_line'] for row in rows}
        self.assertIn(1_002, lines)
        self.assertNotIn(1_001, lines)
        self.assertNotIn(1_003, lines)
        self.assertTrue(more)
        self.assertIsNone(more_day)
        self.assertEqual(checked_ms, int((NOW - timedelta(seconds=30)).timestamp() * 1000))
        self.assertEqual(before, self.state.read_bytes())
        added = next(row for row in rows if row['source_line'] == 1_002)
        self.assertEqual(set(added), set(pub.FIELDS))
        self.assertEqual(added['floor'], 2)
        self.assertNotIn('source_record_key', pub.pack(rows, more))

    def test_unacked_rows_never_enter_snapshot(self):
        self.state.write_text(json.dumps(dict(self.ack, accepted={})))
        rows, more, _, _ = self.build()
        self.assertEqual(len(rows), 1_000)
        self.assertFalse(more)

    def test_stale_collector_and_uncertain_publisher_fail_closed(self):
        self.db.execute("UPDATE articles SET last_seen_at='2026-10-15T09:50:00Z'")
        with self.assertRaisesRegex(ValueError, 'stale'):
            self.build()
        self.db.execute("UPDATE articles SET last_seen_at='2026-10-15T10:01:45Z'")
        for status in ['REMOTE_UNCERTAIN', 'STOP_MANUAL']:
            self.state.write_text(json.dumps(dict(self.ack, status=status)))
            with self.assertRaisesRegex(ValueError, 'blocked'):
                self.build()

    def test_low_volume_is_valid_but_unknown_older_rows_require_reseed(self):
        self.seed = public_fixture(20, more=False)
        rows, more, _, _ = self.build()
        self.assertEqual(len(rows), 21)
        self.assertFalse(more)
        self.seed = public_fixture(20, more=True)
        with self.assertRaisesRegex(ValueError, 'inconsistent'):
            self.build()

    def test_more_than_four_relevant_articles_are_included(self):
        urls = {URL}
        checked = (NOW - timedelta(seconds=20)).isoformat().replace('+00:00', 'Z')
        for article_id in range(2, 8):
            url = f'https://www.ptt.cc/bbs/C_Chat/M.{1789081207+article_id}.A.5FC.html'
            aid = aid_from_article_url(url)[1]
            urls.add(url)
            self.db.execute("INSERT INTO articles VALUES(?,'C_Chat',?,?,'t',?,?)",
                            (article_id, aid, url, checked, checked))
            self.db.execute("INSERT INTO pushes VALUES(?,?,1,1,'推','a','x','10/15','18:01',?)",
                            (2_000 + article_id, article_id, checked))
        ids = pub.snapshot_article_ids(self.db, urls, NOW)
        self.assertEqual(set(ids), set(range(1, 8)))

    def test_sql_candidate_boundary_defers_final_locale_order_to_worker(self):
        rows = []
        for number in range(1_002):
            row = dict(self.seed['pushes'][0], source_line=number + 1,
                       push_id=f'ptt:v1:{number:064x}', aid='1hAa' if number % 2 else '1haa')
            rows.append(row)
        candidates = pub.query_candidates(rows, NOW)
        self.assertEqual(len(candidates), 1_001)
        self.assertEqual(candidates, sorted(rows, key=lambda row: (
            row['occurred_at'], row['aid'], row['source_line'], row['push_id']),
            reverse=True)[:1_001])

    def test_conditional_single_row_replacement(self):
        self.db.executescript(Path(pub.__file__).with_name('schema.sql').read_text())
        rows, more, checked_ms, _ = self.build()
        body = pub.pack(rows, more)
        digest = sha256(body.encode()).hexdigest()
        for stamp, expected in [(1, [(1,)]), (2, [(2,)]), (1, [])]:
            self.assertEqual(self.db.execute(
                pub.WRITE, (str(stamp), str(checked_ms), digest, body)).fetchall(), expected)
        self.assertEqual(self.db.execute('SELECT count(*) FROM ptt_direct_snapshot').fetchone(), (1,))
        with self.assertRaises(ValueError):
            pub.pack([{'content': '測' * 610_000}], False)

    def test_day_budget(self):
        now = NOW.replace(hour=16, minute=0, second=0)
        ticks = 0
        for index in range(5_760):
            at = now + timedelta(seconds=15 * index)
            if (15 * index) % pub.period(at) == 0:
                ticks += 1
        self.assertEqual(ticks, 3_240)
        self.assertEqual([pub.period(now + timedelta(hours=h)) for h in (18, 19, 21, 22)],
                         [30, 15, 15, 30])

    def test_https_binding(self):
        with patch.dict(pub.os.environ, CLOUDFLARE_ACCOUNT_ID='a' * 32,
                        PTT_SNAPSHOT_DATABASE_ID='12345678-1234-1234-1234-123456789abc',
                        PTT_SNAPSHOT_TOKEN='fixture'), \
                patch.object(pub.http.client, 'HTTPSConnection') as connection:
            result = connection.return_value.getresponse.return_value
            result.status = 200
            result.read.return_value = (b'{"success":true,"result":[{"success":true,'
                                        b'"results":[{"generated_ms":123}]}]}')
            pub.upload(123, 100, '[]')
            params = json.loads(connection.return_value.request.call_args.args[2])['params']
            self.assertEqual(params[:2], ['123', '100'])
            self.assertEqual(params[2], sha256(b'[]').hexdigest())
            self.assertEqual(params[3], '[]')
            with self.assertRaises(RuntimeError):
                pub.upload(124, 100, '[]')
