import json
from pathlib import Path
import unittest

from scripts.sync_channel_profiles_static import normalize_profile, safe_avatar_url

ROOT = Path(__file__).resolve().parent


class StaticChannelProfilesTests(unittest.TestCase):
    def test_static_snapshot_schema_and_key_channels(self):
        path = ROOT / "site/data/channels/profiles.v1.json"
        self.assertTrue(path.exists(), "static channel profiles snapshot must exist")
        doc = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(doc["schema_version"], "holoviewer-channel-profiles-static-v1")
        profiles = doc["profiles"]
        self.assertIsInstance(profiles, list)
        self.assertEqual(doc["count"], len(profiles))
        self.assertGreaterEqual(len(profiles), 80)

        by_id = {row["channel_id"]: row for row in profiles}
        self.assertEqual(len(by_id), len(profiles), "channel_ids must be unique")
        for cid, row in by_id.items():
            self.assertRegex(cid, r"^UC[A-Za-z0-9_-]{22}$")
            self.assertTrue(row.get("channel_name") or row.get("avatar_url"), f"empty profile for {cid}")
            if row.get("avatar_url"):
                self.assertTrue(safe_avatar_url(row["avatar_url"]), f"unsafe avatar for {cid}")

        # Verify previously missing / failing channels are hydrated in the static snapshot
        for cid in (
            "UC1suqwovbL1kzsoaZgFZLKg",  # Choco
            "UCZLZ8Jjx_RN2CXloOmgTHVg",  # Kaela
            "UCozx5csNhCx1wsVq3SZVkBQ",  # holoAN
        ):
            self.assertIn(cid, by_id)
            self.assertTrue(by_id[cid]["channel_name"], f"missing name for {cid}")
            self.assertTrue(by_id[cid]["avatar_url"], f"missing avatar for {cid}")

    def test_frontend_reads_static_profiles_before_api_fallback(self):
        app_js = (ROOT / "site/assets/app.js").read_text(encoding="utf-8")
        self.assertIn("const STATIC_CHANNEL_PROFILES_PATH='/data/channels/profiles.v1.json';", app_js)
        self.assertIn("await loadStaticChannelProfiles();", app_js)
        self.assertIn("const staticUrl=cid?String(canonicalChannelProfileCache.get(cid)?.avatar_url||''):'';", app_js)
        self.assertIn("loadStaticChannelProfiles()", app_js)
        self.assertIn("api('/v1/catalog/today'", app_js)
        self.assertIn("Promise.all([api('/v1/catalog/today',{noCache:Boolean(force)}),loadStaticChannelProfiles()])", app_js)
        self.assertIn("Promise.all([api('/v1/collab/live'),loadStaticChannelProfiles()])", app_js)
        self.assertIn("if(hasCanonicalProfilePresentation(profile))canonicalChannelProfileCache.set(profile.channel_id,profile);", app_js)

        viewer_js = (ROOT / "site/assets/viewer-standalone.js").read_text(encoding="utf-8")
        self.assertIn("let staticChannelProfilesPromise=null;", viewer_js)
        self.assertIn("['yt3.ggpht.com','yt3.googleusercontent.com','i.ytimg.com']", viewer_js)
        self.assertIn("fetch('/data/channels/profiles.v1.json'", viewer_js)
        self.assertIn("Promise.all([api('/v1/catalog/today'),loadStaticChannelProfilesMap()])", viewer_js)
        self.assertIn("const missingIds=channelIds.filter(id=>!profiles.has(id));", viewer_js)

    def test_sync_normalize_profile_preserves_colors_and_refreshes_avatar(self):
        row = normalize_profile(
            "UC1suqwovbL1kzsoaZgFZLKg",
            existing={
                "channel_name": "Old Name",
                "group": "hololive",
                "member_accent": "#FF4F99",
                "support_mode": "solid",
                "support_color_source": "2025_6th_fes_penlight",
            },
            canonical={"channel_name": "Old Name", "display_name": "Old Name"},
            yt_fresh={
                "channel_name": "Choco Ch. 癒月ちょこ",
                "avatar_url": "https://yt3.googleusercontent.com/test=s900",
            },
        )
        self.assertEqual(row["channel_name"], "Choco Ch. 癒月ちょこ")
        self.assertEqual(row["display_name"], "Choco Ch. 癒月ちょこ")
        self.assertEqual(row["avatar_url"], "https://yt3.googleusercontent.com/test=s900")
        self.assertEqual(row["group"], "hololive")
        self.assertEqual(row["member_accent"], "#FF4F99")
        self.assertEqual(row["support_mode"], "solid")


if __name__ == "__main__":
    unittest.main()
