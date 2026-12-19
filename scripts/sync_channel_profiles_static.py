#!/usr/bin/env python3
"""Sync static channel profiles snapshot (site/data/channels/profiles.v1.json).

Collects all channel IDs referenced across:
  1. Existing static snapshot (site/data/channels/profiles.v1.json)
  2. TIME_HUB_MEMBERS in site/assets/app.js
  3. Live /v1/catalog/today (if reachable)
  4. Published YouTube static history months (youtube-static-assets manifest)

Hydrates canonical metadata (group, member_accent, support_mode, etc.) from
existing snapshot + /v1/channels/profiles, and refreshes / backfills channel
names and avatars via YouTube Data API v3 (when YOUTUBE_API_KEY is set) or
public YouTube channel pages for any missing/stale profiles.
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import html
import json
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "site" / "data" / "channels" / "profiles.v1.json"
APP_JS_PATH = ROOT / "site" / "assets" / "app.js"
API_BASE = "https://holoviewer-public-api.singlebagel.workers.dev"
YT_STATIC_BASE = "https://holoviewer-youtube-static-assets.singlebagel.workers.dev"
ORIGIN = "https://holodocchi.com"
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
)

CHANNEL_ID_RE = re.compile(r"^UC[A-Za-z0-9_-]{22}$")
EXTRA_GROUP_OVERRIDES = {
    "UC3OH5FKQ3qtl4uRme_vZTgA": "mekpark",  # UNIT B (Pre-Debut) - mekPark
    "UChpRPsAeSZn5DistGacR3iA": "mekpark",  # ACHRORA - mekPark
    "UCLGFMR7JOmPUuLXRh0hliTQ": "mekpark",  # mekPark official
}
SUPPORT_COLOR_OVERRIDES = {
    # FLOW GLOW
    "UC9LSiN9hXI55svYEBrrK-tw": "#FE3480",  # Isaki Riona (Pink)
    "UCuI_opAVX6qbxZY-a-AxFuQ": "#F58017",  # Koganei Niko (Orange)
    "UCjk2nKmHzgH5Xy-C5qYRd5A": "#64CCE4",  # Mizumiya Su (Light Blue)
    "UCKMWFR6lAstLa7Vbf5dH7ig": "#66D17A",  # Rindo Chihaya (Light Green)
    "UCGzTVXqMQHa4AgJVJIVvtDQ": "#FF99CC",  # Kikirara Vivi (Light Pink)
    # Asobi Mawari-tai!
    "UC8eitCE9Z6EwUCs-VUi1blg": "#53B0FF",  # Achichi Mela (Sky Blue)
    "UCROQtXcp2loQEmvpe5rhJzQ": "#7B85FF",  # Sorashina Sopia (Indigo Blue)
    "UCSjQDxud2HkAO2DVD3lwxmw": "#FF862E",  # Hyakuto Kyoko (Orange)
    "UCy9mgxB8pn2C4aNK_MPthDQ": "#BB1F25",  # Suzuna Tsuzuri (Red)
    # HOLOSTARS TEMPUS + UPROAR!!
    "UCyxtGMdWlURZ30WSnEjDOQw": "#45B6FE",  # Regis Altare (Cyan/Sky Blue)
    "UC2hx0xVkMoHGWijwr_lA01w": "#F58017",  # Axel Syrios (Orange)
    "UCHP4f7G2dWD4qib7BMatGAw": "#D63384",  # Gavis Bettel (Magenta)
    "UC060r4zABV18vcahAWR1n7w": "#E53935",  # Machina X Flayon (Red)
    "UC7gxU6NXjKF1LrgOddPzgTw": "#4B4FA8",  # Banzoin Hakka (Indigo)
    "UCMqGG8BRAiI1lJfKOpETM_w": "#C87528",  # Josuiji Shinri (Brown-Orange/Gold)
    "UCc88OV45ICgHbn3ZqLLb52w": "#FFD835",  # Yatogami Fuma (Yellow)
    "UCgRqGV1gBf2Esxh0Tz1vxzw": "#E2E6EE",  # Utsugi Uyu (White/Silver)
    # Graduated / Topic channels
    "UCIBY1ollUsauvVi4hW4cumw": "#C62828",  # Sakamata Chloe (Red)
    "UCyl1z3jo3XHR1riLFKG5UAg": "#F4C430",  # Watson Amelia (Yellow/Gold)
    "UCA4CUIySvg5p-vYJ_3KfLrA": "#2979FF",  # Hoshimachi Suisei (Topic)
    "UC3G2QylAJ8NN3_ZzrPV6vzg": "#2979FF",  # Tokino Sora (Topic)
    "UC5g0kkbZtBX6_rwRcDSqZBQ": "#FF4F99",  # AZKi (Topic)
    # Official brand & mekPark channels
    "UCJFZiqLMntJufDCHc6bQixg": "#27C7FF",  # hololive official
    "UCotXwY6s8pWmuWd_snKYjhg": "#27C7FF",  # hololive English
    "UCfrWoRGlawPQDQxxeIDRP0Q": "#27C7FF",  # hololive Indonesia
    "UC10wVt6hoQiwySRhz7RdOUA": "#27C7FF",  # hololive ReGLOSS
    "UCu2n3qHuOuQIygREMnWeQWg": "#27C7FF",  # hololive FLOW GLOW
    "UCozx5csNhCx1wsVq3SZVkBQ": "#27C7FF",  # holoAN room
    "UCJxZpzx4wHzEYD-eCiZPikg": "#3B5BDB",  # HOLOSTARS English
    "UC3OH5FKQ3qtl4uRme_vZTgA": "#00BFA5",  # UNIT B - mekPark
    "UChpRPsAeSZn5DistGacR3iA": "#00BFA5",  # ACHRORA - mekPark
    "UCLGFMR7JOmPUuLXRh0hliTQ": "#00BFA5",  # mekPark official
}
SAFE_AVATAR_HOSTS = {"yt3.ggpht.com", "yt3.googleusercontent.com", "i.ytimg.com"}
OG_TITLE_RE = re.compile(r'<meta\s+property="og:title"\s+content="([^"]+)"', re.I)
OG_IMAGE_RE = re.compile(r'<meta\s+property="og:image"\s+content="([^"]+)"', re.I)


def safe_avatar_url(value: object) -> str:
    raw = str(value or "").strip()
    if not raw:
        return ""
    try:
        parsed = urllib.parse.urlparse(raw)
        if parsed.scheme != "https" or parsed.username or parsed.password or parsed.port:
            return ""
        if (parsed.hostname or "").lower() not in SAFE_AVATAR_HOSTS:
            return ""
        return raw
    except Exception:
        return ""


def fetch_json(url: str, *, origin: str | None = None, timeout: int = 20) -> dict:
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if origin:
        headers["Origin"] = origin
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def extract_time_hub_channel_ids(app_js: Path) -> set[str]:
    if not app_js.exists():
        return set()
    text = app_js.read_text(encoding="utf-8")
    return {
        m.group(1)
        for m in re.finditer(r'"(UC[A-Za-z0-9_-]{22})\|', text)
        if CHANNEL_ID_RE.match(m.group(1))
    }


def load_existing_profiles(path: Path) -> dict[str, dict]:
    if not path.exists():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}
    out: dict[str, dict] = {}
    for row in payload.get("profiles") or []:
        cid = str(row.get("channel_id") or "")
        if CHANNEL_ID_RE.match(cid):
            out[cid] = dict(row)
    return out


def collect_youtube_static_channel_ids(max_months: int | None = None) -> set[str]:
    manifest = fetch_json(f"{YT_STATIC_BASE}/youtube/v1/manifest.json")
    months = [
        m for m in (manifest.get("months") or [])
        if str(m.get("state") or "published").lower() in ("published", "available", "")
        and m.get("path")
    ]
    months.sort(key=lambda m: str(m.get("month") or ""), reverse=True)
    if max_months is not None and max_months > 0:
        months = months[:max_months]

    cids: set[str] = set()

    def _fetch_month(entry: dict) -> set[str]:
        path = str(entry["path"]).lstrip("/")
        data = fetch_json(f"{YT_STATIC_BASE}/{path}")
        return {
            str(v.get("channel_id") or "")
            for v in (data.get("videos") or [])
            if CHANNEL_ID_RE.match(str(v.get("channel_id") or ""))
        }

    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(_fetch_month, m) for m in months]
        for fut in as_completed(futures):
            try:
                cids.update(fut.result())
            except Exception as exc:
                print(f"[warn] failed reading youtube static month: {exc}", file=sys.stderr)
    return cids


def collect_today_catalog_channel_ids() -> set[str]:
    try:
        data = fetch_json(f"{API_BASE}/v1/catalog/today", origin=ORIGIN)
    except Exception as exc:
        print(f"[warn] failed reading /v1/catalog/today: {exc}", file=sys.stderr)
        return set()
    rows = data.get("streams") or data.get("items") or []
    return {
        str(r.get("channel_id") or "")
        for r in rows
        if CHANNEL_ID_RE.match(str(r.get("channel_id") or ""))
    }


def fetch_canonical_api_profiles(channel_ids: list[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for i in range(0, len(channel_ids), 80):
        chunk = channel_ids[i : i + 80]
        qs = urllib.parse.urlencode([("id", cid) for cid in chunk])
        try:
            data = fetch_json(f"{API_BASE}/v1/channels/profiles?{qs}", origin=ORIGIN, timeout=30)
        except Exception as exc:
            print(f"[warn] /v1/channels/profiles chunk {i} failed: {exc}", file=sys.stderr)
            continue
        for row in data.get("profiles") or []:
            cid = str(row.get("channel_id") or "")
            if CHANNEL_ID_RE.match(cid):
                out[cid] = row
    return out


def fetch_youtube_data_api_profiles(channel_ids: list[str], api_key: str) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for i in range(0, len(channel_ids), 50):
        chunk = channel_ids[i : i + 50]
        qs = urllib.parse.urlencode({
            "part": "snippet",
            "id": ",".join(chunk),
            "key": api_key,
        })
        try:
            data = fetch_json(f"https://www.googleapis.com/youtube/v3/channels?{qs}", timeout=20)
        except Exception as exc:
            print(f"[warn] YouTube Data API chunk {i} failed: {exc}", file=sys.stderr)
            continue
        for item in data.get("items") or []:
            cid = str(item.get("id") or "")
            if not CHANNEL_ID_RE.match(cid):
                continue
            snippet = item.get("snippet") or {}
            title = str(snippet.get("title") or "").strip()
            thumbs = snippet.get("thumbnails") or {}
            avatar = ""
            for key in ("high", "medium", "default"):
                cand = safe_avatar_url((thumbs.get(key) or {}).get("url"))
                if cand:
                    avatar = cand
                    break
            if title or avatar:
                out[cid] = {"channel_name": title, "avatar_url": avatar}
    return out


def fetch_youtube_public_page_profile(cid: str) -> tuple[str, dict | None]:
    url = f"https://www.youtube.com/channel/{cid}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept-Language": "ja,en;q=0.9",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = resp.read().decode("utf-8", errors="replace")
    except Exception:
        return cid, None
    title_m = OG_TITLE_RE.search(body)
    image_m = OG_IMAGE_RE.search(body)
    title = html.unescape(title_m.group(1)).strip() if title_m else ""
    avatar = safe_avatar_url(html.unescape(image_m.group(1)).strip()) if image_m else ""
    if not title and not avatar:
        return cid, None
    return cid, {"channel_name": title, "avatar_url": avatar}


def normalize_profile(
    cid: str,
    *,
    existing: dict | None,
    canonical: dict | None,
    yt_fresh: dict | None,
) -> dict:
    existing = existing or {}
    canonical = canonical or {}
    yt_fresh = yt_fresh or {}

    channel_name = (
        str(yt_fresh.get("channel_name") or "").strip()
        or str(canonical.get("channel_name") or "").strip()
        or str(canonical.get("display_name") or "").strip()
        or str(existing.get("channel_name") or "").strip()
        or str(existing.get("display_name") or "").strip()
    )
    display_name = (
        str(canonical.get("display_name") or "").strip()
        or channel_name
        or str(existing.get("display_name") or "").strip()
    )
    # If YouTube refreshed the channel name and canonical display_name matched the old name, keep them aligned.
    if yt_fresh.get("channel_name") and (
        not display_name or display_name == str(canonical.get("channel_name") or "").strip()
    ):
        display_name = channel_name

    avatar_url = (
        safe_avatar_url(yt_fresh.get("avatar_url"))
        or safe_avatar_url(canonical.get("avatar_url"))
        or safe_avatar_url(existing.get("avatar_url"))
    )
    group = (
        EXTRA_GROUP_OVERRIDES.get(cid)
        or str(canonical.get("group") or "").strip()
        or str(existing.get("group") or "").strip()
        or "other"
    )
    member_accent = (
        str(canonical.get("member_accent") or "").strip()
        or str(existing.get("member_accent") or "").strip()
        or SUPPORT_COLOR_OVERRIDES.get(cid)
        or None
    )
    dual_raw = canonical.get("member_accent_dual")
    if not (isinstance(dual_raw, list) and len(dual_raw) == 2):
        dual_raw = existing.get("member_accent_dual")
    member_accent_dual = dual_raw if (isinstance(dual_raw, list) and len(dual_raw) == 2) else None

    canonical_mode = str(canonical.get("support_mode") or "").strip()
    existing_mode = str(existing.get("support_mode") or "").strip()
    if canonical_mode and canonical_mode != "neutral":
        support_mode = canonical_mode
    elif existing_mode and existing_mode != "neutral":
        support_mode = existing_mode
    elif member_accent:
        support_mode = "solid"
    else:
        support_mode = "neutral"

    support_color_source = (
        canonical.get("support_color_source")
        or existing.get("support_color_source")
        or ("official_member_color_2026" if (cid in SUPPORT_COLOR_OVERRIDES and member_accent) else None)
    )

    return {
        "channel_id": cid,
        "channel_name": channel_name,
        "display_name": display_name,
        "avatar_url": avatar_url,
        "group": group,
        "member_accent": member_accent,
        "member_accent_dual": member_accent_dual,
        "support_mode": support_mode,
        "support_color_source": support_color_source,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync static channel profiles JSON.")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument(
        "--max-months",
        type=int,
        default=None,
        help="Limit how many recent YouTube static months to scan (default: all).",
    )
    parser.add_argument(
        "--refresh-all-youtube",
        action="store_true",
        help="Refresh all channels from YouTube public pages even without YOUTUBE_API_KEY.",
    )
    args = parser.parse_args()

    existing = load_existing_profiles(args.out)
    time_hub_ids = extract_time_hub_channel_ids(APP_JS_PATH)
    yt_static_ids = collect_youtube_static_channel_ids(max_months=args.max_months)
    today_ids = collect_today_catalog_channel_ids()

    all_ids = sorted(set(existing.keys()) | time_hub_ids | yt_static_ids | today_ids | set(EXTRA_GROUP_OVERRIDES.keys()))
    print(
        f"Collected {len(all_ids)} unique channel IDs "
        f"(existing={len(existing)}, time_hub={len(time_hub_ids)}, "
        f"yt_static={len(yt_static_ids)}, today={len(today_ids)})"
    )

    canonical = fetch_canonical_api_profiles(all_ids)
    yt_fresh: dict[str, dict] = {}

    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if api_key:
        print(f"Refreshing {len(all_ids)} channels via YouTube Data API v3...")
        yt_fresh.update(fetch_youtube_data_api_profiles(all_ids, api_key))

    need_public_fetch = [
        cid
        for cid in all_ids
        if args.refresh_all_youtube
        or (
            cid not in yt_fresh
            and (
                not safe_avatar_url((canonical.get(cid) or {}).get("avatar_url"))
                and not safe_avatar_url((existing.get(cid) or {}).get("avatar_url"))
            )
            or (
                cid not in yt_fresh
                and not str((canonical.get(cid) or {}).get("channel_name") or "").strip()
                and not str((existing.get(cid) or {}).get("channel_name") or "").strip()
            )
        )
    ]
    if need_public_fetch:
        print(f"Fetching {len(need_public_fetch)} channel(s) via YouTube public pages...")
        with ThreadPoolExecutor(max_workers=8) as pool:
            futures = [pool.submit(fetch_youtube_public_page_profile, cid) for cid in need_public_fetch]
            for fut in as_completed(futures):
                cid, info = fut.result()
                if info:
                    yt_fresh[cid] = info

    profiles = []
    still_missing = []
    for cid in all_ids:
        row = normalize_profile(
            cid,
            existing=existing.get(cid),
            canonical=canonical.get(cid),
            yt_fresh=yt_fresh.get(cid),
        )
        if not row["channel_name"] and not row["avatar_url"]:
            still_missing.append(cid)
            continue
        profiles.append(row)

    profiles.sort(key=lambda r: r["channel_id"])

    # Preserve generated_at if profiles content is unchanged to avoid noisy weekly commits.
    old_profiles = []
    old_generated_at = None
    if args.out.exists():
        try:
            old_doc = json.loads(args.out.read_text(encoding="utf-8"))
            old_profiles = old_doc.get("profiles") or []
            old_generated_at = old_doc.get("generated_at")
        except Exception:
            pass

    if profiles == old_profiles and old_generated_at:
        generated_at = old_generated_at
        changed = False
    else:
        generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        changed = True

    output_doc = {
        "schema_version": "holoviewer-channel-profiles-static-v1",
        "generated_at": generated_at,
        "count": len(profiles),
        "profiles": profiles,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        json.dumps(output_doc, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(
        f"Wrote {args.out} ({len(profiles)} profiles, {args.out.stat().st_size} bytes, "
        f"changed={changed}, still_missing={len(still_missing)})"
    )
    if still_missing:
        print(f"Still missing ({len(still_missing)}): {', '.join(still_missing[:20])}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
