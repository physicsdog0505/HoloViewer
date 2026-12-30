"""Offline only. Exercise the real cycle loop with a local SQLite stand-in."""
import json
import sqlite3
import unittest
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from ptt_offline.direct import publish as pub


def ms(now):
    return int(now.timestamp()*1000)


NOON = datetime(2026, 12, 29, 4, tzinfo=timezone.utc)


class CoalesceTest(unittest.TestCase):
    def simulate(self, start, changes, *, enabled=True, send=True, fail=False, jitter=0):
        db = sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        db.executescript(Path(pub.__file__).with_name('schema.sql').read_text())
        clock = Mock(wraps=datetime)
        args = SimpleNamespace(seed=Mock(), cycles=len(changes), state_dir=None,
                               source=None, send=send, coalesce_unchanged=enabled)
        args.seed.read_text.return_value = '{}'
        steps = iter(changes)
        log = []
        writes = []
        now = start
        clock.now.side_effect = lambda tz: now

        def sleep(seconds):
            nonlocal now
            now += timedelta(seconds=seconds + (jitter if len(log)%2 else 0))

        def build(source, directory, seed, at):
            value, more = next(steps)
            return [{'content':value}], more, ms(at), None

        def upload(generated, checked, body):
            if fail:
                raise RuntimeError('no acknowledgement')
            digest = sha256(body.encode()).hexdigest()
            result = db.execute(pub.WRITE, (generated, checked, digest, body)).fetchall()
            self.assertEqual(result, [(generated,)])
            writes.append(generated)

        def record(line, **kwargs):
            mode = json.loads(line)['mode']
            if send:
                generated, checked, payload = db.execute(
                    'SELECT generated_ms,source_checked_ms,payload FROM ptt_direct_snapshot').fetchone()
                self.assertLess(ms(now)-generated, 90000)
                self.assertLess(ms(now)-checked, 300000)
                value, more = changes[len(log)]
                self.assertEqual(payload, pub.pack([{'content':value}], more))
            log.append(mode)

        with patch.object(pub,'datetime',clock), patch.object(pub.time,'time',lambda:now.timestamp()), \
                patch.object(pub.time,'sleep',sleep), patch.object(pub,'build',side_effect=build) as builder, \
                patch.object(pub,'open_source',return_value=Mock()), patch.object(pub,'upload',upload), \
                patch.object(pub,'print',record,create=True):
            pub.run(args)
        self.assertEqual(builder.call_count,len(changes))
        return log,writes

    def test_unchanged_day_and_disabled(self):
        midnight = NOON - timedelta(hours=12)
        for enabled,expected in [(False,3240),(True,1440)]:
            log,writes = self.simulate(midnight,[('推',False)]*3240,enabled=enabled)
            self.assertEqual(len(writes),expected)
            self.assertEqual(log.count('unchanged'),3240-expected)
            self.assertLessEqual(max(b-a for a,b in zip(writes,writes[1:])),60000)

    def test_content_and_pagination_change(self):
        values=[('a',False),('a',False),('b',False),('b',True),('a',True)]
        self.assertEqual(self.simulate(NOON+timedelta(hours=7),values)[0],
                         ['sent','unchanged','sent','sent','sent'])

    def test_midnight_and_restart(self):
        start=NOON+timedelta(hours=12,seconds=-30)
        for _ in range(2):
            self.assertEqual(self.simulate(start,[('a',False)]*2)[0],['sent','sent'])

    def test_stale_or_regressed_source_and_delayed_tick(self):
        ack=(NOON,ms(NOON),'same')
        later=NOON+timedelta(seconds=30)
        self.assertTrue(pub.can_reuse(ack,later,ms(later),'same'))
        self.assertFalse(pub.can_reuse(ack,later,ms(NOON)-1,'same'))
        self.assertFalse(pub.can_reuse((NOON,ms(NOON)-210000,'same'),later,ms(later),'same'))
        self.assertFalse(pub.can_reuse(ack,later+timedelta(seconds=1),ms(later),'same'))
        self.assertFalse(pub.can_reuse(ack,NOON,ms(NOON),'same'))

    def test_upload_error_stops_loop_and_offline_never_sends(self):
        with self.assertRaisesRegex(RuntimeError,'no acknowledgement'):
            self.simulate(NOON,[('a',False)]*2,fail=True)
        self.assertEqual(self.simulate(NOON,[('a',False)]*2,send=False),(['would_send','would_skip'],[]))

        self.assertEqual(self.simulate(NOON,[('a',False)]*2,send=False,enabled=False),
                         (['offline']*2,[]))

    def test_mixed_day_with_scheduler_jitter(self):
        start = NOON - timedelta(hours=12)
        values = [(str(i//5), False) for i in range(3240)]
        log, writes = self.simulate(start, values, jitter=0.15)
        self.assertTrue(all(log[i]=='sent' for i in range(0,3240,5)))
        self.assertLess(max(b-a for a,b in zip(writes,writes[1:])),61000)
        self.assertEqual(len(writes), 1800)

    def test_every_tick_changes(self):
        log, writes = self.simulate(NOON,[(str(i),False) for i in range(100)])
        self.assertEqual(log,['sent']*100)
        self.assertEqual(len(writes),100)
