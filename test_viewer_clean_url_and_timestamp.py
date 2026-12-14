#!/usr/bin/env python3
"""Regression tests for viewer clean URL serialization, compact w= windows, and &t= sharing."""

from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VIEWER_HTML = ROOT / "site" / "viewer" / "index.html"
VIEWER_JS = ROOT / "site" / "assets" / "viewer-standalone.js"
APP_JS = ROOT / "site" / "assets" / "app.js"
WATCHALONG_JS = ROOT / "site" / "assets" / "watchalong-standalone.js"


class ViewerCleanUrlAndTimestampTest(unittest.TestCase):
    def test_viewer_html_has_share_timestamp_button(self) -> None:
        html = VIEWER_HTML.read_text(encoding="utf-8")
        self.assertIn('id="viewerShareTime"', html)
        self.assertIn("分享時間點", html)

    def test_js_syntax_is_valid(self) -> None:
        for path in (VIEWER_JS, APP_JS):
            res = subprocess.run(
                ["node", "--check", str(path)],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(res.returncode, 0, msg=res.stderr)

    def test_parse_time_and_compact_window_roundtrip(self) -> None:
        js_src = VIEWER_JS.read_text(encoding="utf-8")
        script = f"""
        const src = {json.dumps(js_src)};
        const PTT_ARCHIVE_ANCHOR = 'youtube-liveStreamingDetails-actualStartTime';
        const m1 = src.match(/function parseTimeParam\\([\\s\\S]*?\\n\\}}/);
        const m2 = src.match(/function formatShareTimestamp\\([\\s\\S]*?\\n\\}}/);
        const m3 = src.match(/function encodeCompactWindow\\([\\s\\S]*?\\n\\}}/);
        const m4 = src.match(/function parseArchiveWindows\\([\\s\\S]*?\\n\\}}/);
        if (!m1 || !m2 || !m3 || !m4) throw new Error("Helper functions not found");
        eval(m1[0]);
        eval(m2[0]);
        eval(m3[0]);
        eval(m4[0]);
        const cases = [
          ["1234", 1234],
          ["1234s", 1234],
          ["20m34s", 1234],
          ["1h02m15s", 3735],
          ["1h5m", 3900],
          ["20:34", 1234],
          ["1:02:15", 3735],
          ["0", 0],
          ["", null],
          ["-5", null],
          ["abc", null],
        ];
        for (const [inp, exp] of cases) {{
          const got = parseTimeParam(inp);
          if (got !== exp) throw new Error(`parseTimeParam(${{inp}}): got ${{got}} expected ${{exp}}`);
        }}
        if (formatShareTimestamp(1234) !== "20:34") throw new Error("formatShareTimestamp 1234 failed");
        if (formatShareTimestamp(3735) !== "1:02:15") throw new Error("formatShareTimestamp 3735 failed");

        const winA = {{videoId:'FqkB5iLK5MQ', start:'2026-12-10T10:00:00Z', end:'2026-12-10T12:30:00Z'}};
        const winB = {{videoId:'AAAAAAAAAAA', start:'2026-12-10T10:15:00Z', end:'2026-12-10T11:45:00Z'}};
        const encA = encodeCompactWindow(winA);
        const encB = encodeCompactWindow(winB);
        if (encA.length > 26 || encA.includes('|') || encA.includes(':')) {{
          throw new Error("Compact window not compact/URL-safe: " + encA);
        }}
        var params = new URLSearchParams('w=' + encA + ',' + encB);
        const parsed = parseArchiveWindows();
        if (parsed.size !== 2) throw new Error("Expected 2 compact windows, got " + parsed.size);
        if (parsed.get('FqkB5iLK5MQ').start !== winA.start || parsed.get('FqkB5iLK5MQ').end !== winA.end) {{
          throw new Error("Roundtrip mismatch for winA");
        }}
        // Backward compatibility with legacy ptt_window
        params = new URLSearchParams();
        params.append('ptt_window', 'BBBBBBBBBBB|2026-12-10T10:00:00Z|2026-12-10T11:00:00Z|' + PTT_ARCHIVE_ANCHOR + '|');
        const legacyParsed = parseArchiveWindows();
        if (!legacyParsed.has('BBBBBBBBBBB')) throw new Error("Legacy ptt_window parse failed");
        console.log("OK");
        """
        res = subprocess.run(["node", "-e", script], capture_output=True, text=True, check=False)
        self.assertEqual(res.returncode, 0, msg=res.stderr + res.stdout)
        self.assertEqual(res.stdout.strip(), "OK")

    def test_single_video_omits_defaults_and_compact_collab_url(self) -> None:
        js = VIEWER_JS.read_text(encoding="utf-8")
        app = APP_JS.read_text(encoding="utf-8")
        self.assertIn("const preserveArchiveWindows=collabManaged||streams.length>1||resolvedPttMode==='video';", js)
        self.assertIn("if(layout!=='equal')q.set('layout',layout);", js)
        self.assertIn("if(preset!=='sidebar')q.set('workspace',preset);", js)
        self.assertIn("if(resolvedPttMode&&resolvedPttMode!=='live')q.set('ptt',resolvedPttMode);", js)
        self.assertIn("if(primaryIndex>0)q.set('primary',String(primaryIndex));", js)
        self.assertIn("if(watchMode==='multi'&&streams.length<=1)q.set('mode','multi');", js)
        self.assertIn("q.set('w',compact.join(','));", js)
        self.assertIn("q.set('w',compact.join(','));", app)
        self.assertIn("query.append('ptt_window'", app)
        self.assertIn("params.getAll('ptt_window')", js)
        self.assertIn("initialMasterTimeMs:Number.isFinite(initialSeekSeconds)?Math.round(initialSeekSeconds*1000):(restored?.masterTimeMs||0)", js)
        self.assertIn("const seek=index===primaryIndex&&Number.isFinite(initialSeekSeconds)?initialSeekSeconds:null;", js)

    def test_watchalong_remains_isolated(self) -> None:
        watchalong = WATCHALONG_JS.read_text(encoding="utf-8")
        self.assertNotIn("viewerShareTime", watchalong)
        self.assertNotIn("ptt_window", watchalong)


if __name__ == "__main__":
    unittest.main()
