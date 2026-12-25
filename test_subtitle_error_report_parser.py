"""Unit tests for scripts/parse_subtitle_error_reports.py (Workorder 5.7)."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from scripts.parse_subtitle_error_reports import (
    extract_and_dedupe_reports,
    parse_suberr_body,
    render_csv,
)


class SubtitleErrorReportParserTests(unittest.TestCase):
    def test_parse_valid_suberr_body_and_ignore_regular_messages(self):
        self.assertIsNone(parse_suberr_body("一般討論推文，不是翻譯回報"))
        sample = "\n".join(
            [
                "#HD-SUBERR v1",
                "video_id=M2aw-gbleBY",
                "t=00:00:07",
                "sec=7",
                "cue_id=1",
                "cue_start=7.4",
                "cue_end=11.1",
                "artifact=3f1a6df4bebb4dd61810520beb8e647f427c0389514a28a229677218e390e6e1",
                "text=雨過天晴",
                "note=人名翻錯",
            ]
        )
        parsed = parse_suberr_body(sample)
        self.assertIsNotNone(parsed)
        assert parsed is not None
        self.assertEqual(parsed["video_id"], "M2aw-gbleBY")
        self.assertEqual(parsed["t"], "00:00:07")
        self.assertEqual(parsed["sec"], 7)
        self.assertEqual(parsed["cue_id"], "1")
        self.assertEqual(parsed["cue_start"], "7.4")
        self.assertEqual(parsed["cue_end"], "11.1")
        self.assertEqual(parsed["text"], "雨過天晴")
        self.assertEqual(parsed["note"], "人名翻錯")

    def test_dedupe_by_cue_id_and_within_3s_when_cue_missing_and_artifact_drift(self):
        art_old = "3f1a6df4bebb4dd61810520beb8e647f427c0389514a28a229677218e390e6e1"
        art_new = "9999999999999999999999999999999999999999999999999999999999999999"
        messages = [
            {"id": 10, "created_at": "2026-12-25T10:00:00Z", "body": "普通留言"},
            {
                "id": 11,
                "created_at": "2026-12-25T10:01:00Z",
                "body": f"#HD-SUBERR v1\nvideo_id=M2aw-gbleBY\nt=00:00:07\nsec=7\ncue_id=1\ncue_start=7.4\ncue_end=11.1\nartifact={art_old}\ntext=雨過天晴\nnote=人名翻錯",
            },
            {
                "id": 12,
                "created_at": "2026-12-25T10:05:00Z",
                "body": f"#HD-SUBERR v1\nvideo_id=M2aw-gbleBY\nt=00:00:08\nsec=8\ncue_id=1\ncue_start=7.4\ncue_end=11.1\nartifact={art_old}\ntext=雨過天晴\nnote=應該是晴天",
            },
            {
                "id": 13,
                "created_at": "2026-12-25T10:10:00Z",
                "body": "#HD-SUBERR v1\nvideo_id=YD37OQtILAQ\nt=00:02:00\nsec=120\ncue_id=\ncue_start=\ncue_end=\nartifact=\ntext=\nnote=這段漏翻",
            },
            {
                "id": 14,
                "created_at": "2026-12-25T10:11:00Z",
                "body": "#HD-SUBERR v1\nvideo_id=YD37OQtILAQ\nt=00:02:02\nsec=122\ncue_id=\ncue_start=\ncue_end=\nartifact=\ntext=\nnote=同處漏字幕",
            },
        ]
        with tempfile.TemporaryDirectory() as tmp:
            sub_dir = Path(tmp)
            (sub_dir / "M2aw-gbleBY.json").write_text(
                json.dumps({"video_id": "M2aw-gbleBY", "translation_artifact_id": art_new}),
                encoding="utf-8",
            )
            res = extract_and_dedupe_reports(messages, subtitles_dir=sub_dir)

        self.assertEqual(res["next_after_id"], 14)
        self.assertEqual(res["unique_report_count"], 2)
        first, second = res["items"]
        self.assertEqual(first["video_id"], "M2aw-gbleBY")
        self.assertEqual(first["report_count"], 2)
        self.assertEqual(first["note"], "人名翻錯 / 應該是晴天")
        self.assertEqual(first["artifact_status"], "字幕已更新，需重新確認")

        self.assertEqual(second["video_id"], "YD37OQtILAQ")
        self.assertEqual(second["report_count"], 2)
        self.assertEqual(second["sec"], 120)

        csv_out = render_csv(res["items"])
        self.assertIn("message_id,created_at,video_id,sec,t,cue_id", csv_out)
        self.assertIn("字幕已更新，需重新確認", csv_out)


if __name__ == "__main__":
    unittest.main()
