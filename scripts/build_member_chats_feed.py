#!/usr/bin/env python3
"""Build compact static cross-video member-chats ("串門子") feed.

Output:
  site/assets/search/member-chats-feed.v1.json

Zero D1 reads: aggregates already-published static JSON files from
holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev.
Only includes non-owner member visits (author_channel_id != host channel_id).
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
OUT_PATH = ROOT / "site/assets/search/member-chats-feed.v1.json"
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
    return names


def main() -> int:
    idx = fetch_json(f"{SUB_BASE}/data/member-chats/index.json")
    catalog = fetch_json(f"{SUB_BASE}/data/subtitles/catalog.json") or {}
    if not idx or not isinstance(idx.get("videos"), list):
        raise SystemExit("Failed to fetch member-chats/index.json")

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
        data = fetch_json(f"{SUB_BASE}/data/member-chats/videos/{vid}.json")
        if not data or not isinstance(data.get("messages"), list):
            return None
        meta = meta_by_id.get(vid) or {}
        hcid = str(data.get("channel_id") or meta.get("channel_id") or "").strip()
        hc = channel_names.get(hcid, "")
        day = str(meta.get("day") or meta.get("published_at") or meta.get("actual_start") or "")[:10]
        title = str(meta.get("title") or "").strip()

        visits = []
        for msg in data["messages"]:
            acid = str(msg.get("author_channel_id") or "").strip()
            is_owner = bool(msg.get("is_owner")) or (acid and hcid and acid == hcid)
            if is_owner:
                continue
            zh = str(msg.get("zh_tw") or "").strip()
            orig = str(msg.get("original_text") or "").strip()
            if not zh and not orig:
                continue
            offset_ms = msg.get("offset_ms")
            sec = max(0, int(offset_ms // 1000)) if isinstance(offset_ms, (int, float)) else 0
            aname = channel_names.get(acid) or str(msg.get("author_name") or "").lstrip("@").strip()
            visits.append([sec, acid, aname, zh, orig])

        if not visits:
            return None
        visits.sort(key=lambda r: r[0])
        return {
            "v": vid,
            "d": day,
            "hcid": hcid,
            "hc": hc,
            "t": title,
            "m": visits,
        }

    records: list[dict] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as pool:
        for rec in pool.map(load_one, video_ids):
            if rec:
                records.append(rec)

    records.sort(key=lambda r: (r["d"], r["v"]), reverse=True)
    total_msgs = sum(len(r["m"]) for r in records)
    payload = {
        "schema_version": 1,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "video_count": len(records),
        "message_count": total_msgs,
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
                "messages": total_msgs,
                "bytes": len(raw.encode("utf-8")),
                "out": str(OUT_PATH.relative_to(ROOT)),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
