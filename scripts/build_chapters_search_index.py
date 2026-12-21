#!/usr/bin/env python3
"""Build compact static chapter-search index for /history topic search.

Output:
  site/assets/search/chapters-search.v1.json

Zero D1 reads: fetches already-published static assets from
holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev and compiles a
compact Traditional-Chinese chapter index for instant client-side search.
"""
from __future__ import annotations

import concurrent.futures
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SUB_BASE = "https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev"
PUBLIC_BASE = "https://holodocchi.com"
OUT_PATH = ROOT / "site/assets/search/chapters-search.v1.json"
HEADERS = {"User-Agent": "Mozilla/5.0 Chrome/131.0", "Accept": "application/json"}


def fetch_json(url: str, timeout: int = 20) -> dict | None:
    try:
        req = Request(url, headers=HEADERS)
        with urlopen(req, timeout=timeout) as r:
            if r.status != 200:
                return None
            return json.loads(r.read().decode("utf-8"))
    except Exception:
        return None


def load_channel_names() -> dict[str, str]:
    names: dict[str, str] = {}
    app_js = ROOT / "site/assets/app.js"
    if app_js.exists():
        text = app_js.read_text(encoding="utf-8", errors="ignore")
        for cid, name in re.findall(r'"(UC[A-Za-z0-9_-]{20,})\|([^|"\\]+)\|', text):
            if cid not in names:
                names[cid] = name.strip()
    aliases = fetch_json(f"{PUBLIC_BASE}/data/search/member-aliases.v1.json") or {}
    for member in aliases.get("members") or []:
        cid = str(member.get("channel_id") or "").strip()
        cname = str(member.get("canonical_name") or "").strip()
        if cid and cname:
            names[cid] = cname
    today = fetch_json(f"{PUBLIC_BASE}/youtube/v1/today.json") or {}
    for bucket in ("live", "upcoming", "ended", "streams"):
        for item in today.get(bucket) or []:
            cid = str(item.get("channel_id") or "").strip()
            cname = str(item.get("channel_name") or item.get("channel_title") or "").strip()
            if cid and cname and cid not in names:
                names[cid] = cname
    return names


def main() -> int:
    idx = fetch_json(f"{SUB_BASE}/data/chapters/index.json")
    catalog = fetch_json(f"{SUB_BASE}/data/subtitles/catalog.json") or {}
    if not idx or not isinstance(idx.get("videos"), list):
        raise SystemExit("Failed to fetch chapters/index.json")
    channel_names = load_channel_names()

    meta_by_id: dict[str, dict] = {}
    for row in catalog.get("videos") or []:
        vid = str(row.get("video_id") or "").strip()
        if vid:
            meta_by_id[vid] = row

    video_ids = [
        str(v.get("video_id") or "").strip()
        for v in idx["videos"]
        if str(v.get("video_id") or "").strip()
    ]

    def load_one(vid: str) -> dict | None:
        data = fetch_json(f"{SUB_BASE}/data/chapters/videos/{vid}.json")
        if not data or not isinstance(data.get("chapters"), list):
            return None
        chapters = []
        for ch in data["chapters"]:
            title = str(ch.get("title") or "").strip()
            summary = str(ch.get("summary") or "").strip()
            start_ms = ch.get("start_ms")
            if not title or not isinstance(start_ms, (int, float)):
                continue
            start_sec = max(0, int(start_ms // 1000))
            chapters.append([start_sec, title, summary])
        if not chapters:
            return None
        meta = meta_by_id.get(vid) or {}
        day = str(meta.get("day") or meta.get("published_at") or meta.get("actual_start") or "")[:10]
        cid = str(meta.get("channel_id") or "")
        cname = str(meta.get("channel_name") or meta.get("channel_title") or channel_names.get(cid) or "")
        return {
            "v": vid,
            "d": day,
            "cid": cid,
            "c": cname,
            "t": str(meta.get("title") or ""),
            "ch": chapters,
        }

    records: list[dict] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as pool:
        for rec in pool.map(load_one, video_ids):
            if rec:
                records.append(rec)

    records.sort(key=lambda r: (r["d"], r["v"]), reverse=True)
    total_chapters = sum(len(r["ch"]) for r in records)
    payload = {
        "schema_version": 1,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "video_count": len(records),
        "chapter_count": total_chapters,
        "videos": records,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    OUT_PATH.write_text(raw, encoding="utf-8")
    print(
        json.dumps(
            {
                "status": "OK",
                "videos": len(records),
                "chapters": total_chapters,
                "bytes": len(raw.encode("utf-8")),
                "out": str(OUT_PATH.relative_to(ROOT)),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
