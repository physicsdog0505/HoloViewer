import json
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from ptt_offline.direct import publish as pub
from ptt_offline.ptt_aid_identity import aid_from_article_url

NOW = datetime.fromisoformat('2026-10-15T10:02:15+00:00')
URL = 'https://www.ptt.cc/bbs/C_Chat/M.1789081207.A.5FC.html'
AID = aid_from_article_url(URL)[1]


def fixture():
    pushes = []
    for i in range(1, 1001):
        row = dict(author='user', content='test', aid=AID, source_url=URL,
                   occurred_at='2026-10-15T09:00:00Z', floor=i, source_line=i, kind='推')
        row['push_id'] = pub.canonical_id(row)
        pushes.append(row)
    return dict(schema_version='public-consumer-v1', window={'kind': 'recent-tail'},
                as_of=NOW.isoformat(), pushes=pushes, page={'has_more': False})


class DirectPublisher(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.executescript("""
          CREATE TABLE articles(id INTEGER PRIMARY KEY,board,aid,url,title_hint,created_at,last_seen_at);
          CREATE TABLE pushes(id INTEGER PRIMARY KEY,article_id,source_line,source_page,kind,author,content,ptt_date,ptt_time,collected_at);
        """)
        self.db.execute("INSERT INTO articles VALUES(1,'C_Chat',?,?,'t','now','now')",(AID,URL))
        for i in [1001,1002]:
            self.db.execute("INSERT INTO pushes VALUES(?,1,?,1,'推','a',?,'10/15','18:01','2026-10-15T10:01:30Z')",
                            (i,i,str(i)))
        plan = pub.inspect_latest_article(self.db,article_id=1)
        sid = plan['source_identity']
        self.state = Path(pub.state_for_source(self.temp.name,sid))
        self.ack = dict(status='BASELINED',source_identity=sid,baseline_source_line=1001,accepted={})
        self.state.write_text(json.dumps(self.ack))
        self.seed = fixture()

    def build(self):
        return pub.build(self.db,self.temp.name,self.seed,NOW)

    def test_projection_and_no_mutation(self):
        before = self.state.read_bytes()
        rows, more = self.build()
        self.assertTrue(more)
        self.assertEqual(len(rows),1000)
        self.assertEqual([p['source_line'] for p in rows[-2:]], [1000,1002])
        self.assertEqual(set(rows[-1]), set(pub.FIELDS))
        self.assertEqual(before,self.state.read_bytes())
        self.assertIsNone(rows[-1]['floor'])
        self.assertNotIn('source_record_key',pub.pack(rows,more))

    def test_refuses_incomplete_or_uncertain(self):
        for status in ['REMOTE_UNCERTAIN','STOP_MANUAL']:
            self.state.write_text(json.dumps(dict(self.ack,status=status)))
            with self.assertRaises(ValueError):
                self.build()
        self.state.write_text(json.dumps(self.ack))
        self.seed['pushes'].pop()
        with self.assertRaises(ValueError):
            self.build()

    def test_unchanged_replacement_and_out_of_order(self):
        self.db.executescript(Path(pub.__file__).with_name('schema.sql').read_text())
        body = pub.pack(*self.build())
        for stamp,expected in [(1,[(1,)]),(2,[(2,)]),(1,[])]:
            self.assertEqual(self.db.execute(pub.WRITE,(str(stamp),body)).fetchall(),expected)
        self.assertEqual(self.db.execute('SELECT count(*) FROM ptt_direct_snapshot').fetchone(),(1,))
        with self.assertRaises(ValueError):
            pub.pack(['測'*610000],False)

    def test_day_budget(self):
        now=NOW.replace(hour=16,minute=0,second=0)
        ticks=0
        for i in range(5760):
            at=now+timedelta(seconds=15*i)
            if (15*i)%pub.period(at)==0:
                ticks+=1
        self.assertEqual(ticks,3240)
        self.assertEqual([pub.period(now+timedelta(hours=h)) for h in (18,19,21,22)],[30,15,15,30])

    def test_https_binding(self):
        with patch.dict(pub.os.environ,CLOUDFLARE_ACCOUNT_ID='a'*32,
                        PTT_SNAPSHOT_DATABASE_ID='12345678-1234-1234-1234-123456789abc',
                        PTT_SNAPSHOT_TOKEN='fixture'),patch.object(pub.http.client,'HTTPSConnection') as conn:
            result=conn.return_value.getresponse.return_value
            result.status=200
            result.read.return_value=b'{"success":true,"result":[{"success":true,"results":[{"generated_ms":123}]}]}'
            pub.upload(123,'[]')
            self.assertEqual(json.loads(conn.return_value.request.call_args.args[2])['params'],['123','[]'])
            with self.assertRaises(RuntimeError):
                pub.upload(124,'[]')
