#!/usr/bin/env python3
"""Generate minimal oshi-first 1200x630 OG collages for HoloDocchi Music:
1. site/assets/og-music.png — Latest 6 distinct-member streams (3x2 mosaic, JP default)
2. site/music/v1/og/members/{channel_id}.jpg — Each member's latest up-to-4 streams (2x2 mosaic, JP default)

Uses headless Google Chrome + macOS sips for fast, crisp PingFang/Hiragino rendering.
Re-run after any music index rebuild to refresh collages incrementally.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import html
import json
import os
import subprocess
import tempfile
import urllib.request
from pathlib import Path

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
DEFAULT_SITE = Path("/Users/hsuhsunshun/.gemini/antigravity/scratch/holoviewer-issue-594/site")
DEFAULT_CACHE = Path("/Users/hsuhsunshun/.gemini/antigravity/scratch/holoviewer-issue-594/.cache/og-thumbs")


def fetch_thumb(video_id: str, cache_dir: Path) -> Path | None:
    dest = cache_dir / f"{video_id}.jpg"
    if dest.exists() and dest.stat().st_size > 4000:
        return dest
    for variant in ("maxresdefault", "sddefault", "hqdefault", "mqdefault"):
        url = f"https://i.ytimg.com/vi/{video_id}/{variant}.jpg"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "HoloDocchi-OG-Builder/1.0"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = resp.read()
            if len(data) > 4000:
                dest.write_bytes(data)
                return dest
        except Exception:
            continue
    return None


def render_png(html_text: str, out_png: Path, tmp_dir: Path, tag: str) -> None:
    tmp_html = tmp_dir / f"{tag}.html"
    tmp_html.write_text(html_text, encoding="utf-8")
    subprocess.run(
        [
            CHROME,
            "--headless=new",
            "--disable-gpu",
            "--hide-scrollbars",
            "--window-size=1200,630",
            "--force-device-scale-factor=1",
            f"--screenshot={out_png}",
            f"file://{tmp_html}",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def png_to_jpg(src_png: Path, out_jpg: Path, quality: int = 84) -> None:
    subprocess.run(
        [
            "sips",
            "-s",
            "format",
            "jpeg",
            "-s",
            "formatOptions",
            str(quality),
            str(src_png),
            "--out",
            str(out_jpg),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def build_site_html(thumb_paths: list[Path], stream_count: int) -> str:
    tiles = "\n".join(f'<div class="tile"><img src="file://{p}" alt=""></div>' for p in thumb_paths)
    return f"""<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    width: 1200px; height: 630px; overflow: hidden; position: relative; background: #141316;
    font-family: "Hiragino Sans", "PingFang TC", -apple-system, BlinkMacSystemFont, sans-serif;
  }}
  .grid {{
    position: absolute; inset: 0;
    display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(2, 1fr);
    gap: 4px; background: #141316;
  }}
  .tile {{ width: 100%; height: 100%; overflow: hidden; }}
  .tile img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .scrim {{
    position: absolute; inset: 0;
    background: linear-gradient(180deg, rgba(12,11,14,0) 56%, rgba(12,11,14,0.22) 78%, rgba(12,11,14,0.54) 100%);
  }}
  .overlay {{
    position: absolute; left: 44px; right: 44px; bottom: 32px;
    display: flex; align-items: flex-end; justify-content: space-between;
    color: rgba(255, 255, 255, 0.72); text-shadow: 0 1px 10px rgba(0, 0, 0, 0.42);
  }}
  .title {{ font-size: 38px; font-weight: 700; letter-spacing: -0.015em; line-height: 1.12; }}
  .sub {{ margin-top: 4px; font-size: 18px; font-weight: 500; color: rgba(255,255,255,0.60); }}
  .watermark {{ font-size: 18px; font-weight: 600; color: rgba(255,255,255,0.68); letter-spacing: 0.01em; }}
</style></head><body>
  <div class="grid">{tiles}</div>
  <div class="scrim"></div>
  <div class="overlay">
    <div>
      <div class="title">♪ HoloDocchi Music</div>
      <div class="sub">ホロライブ 歌枠・3Dライブ セトリ</div>
    </div>
  </div>
</body></html>"""


def build_member_html(member_name: str, thumb_paths: list[Path], stream_count: int, track_count: int) -> str:
    n = len(thumb_paths)
    if n >= 4:
        grid_css = "grid-template-columns: repeat(2, 1fr); grid-template-rows: repeat(2, 1fr);"
        used = thumb_paths[:4]
    elif n == 3:
        grid_css = "grid-template-columns: repeat(3, 1fr); grid-template-rows: 1fr;"
        used = thumb_paths[:3]
    elif n == 2:
        grid_css = "grid-template-columns: repeat(2, 1fr); grid-template-rows: 1fr;"
        used = thumb_paths[:2]
    else:
        grid_css = "grid-template-columns: 1fr; grid-template-rows: 1fr;"
        used = thumb_paths[:1]

    tiles = "\n".join(f'<div class="tile"><img src="file://{p}" alt=""></div>' for p in used)
    safe_name = html.escape(member_name)
    return f"""<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    width: 1200px; height: 630px; overflow: hidden; position: relative; background: #141316;
    font-family: "Hiragino Sans", "PingFang TC", -apple-system, BlinkMacSystemFont, sans-serif;
  }}
  .grid {{
    position: absolute; inset: 0;
    display: grid; {grid_css}
    gap: 4px; background: #141316;
  }}
  .tile {{ width: 100%; height: 100%; overflow: hidden; }}
  .tile img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .scrim {{
    position: absolute; inset: 0;
    background: linear-gradient(180deg, rgba(12,11,14,0) 60%, rgba(12,11,14,0.20) 80%, rgba(12,11,14,0.52) 100%);
  }}
  .overlay {{
    position: absolute; left: 44px; right: 44px; bottom: 30px;
    display: flex; align-items: flex-end; justify-content: space-between;
    color: rgba(255, 255, 255, 0.72); text-shadow: 0 1px 10px rgba(0, 0, 0, 0.42);
  }}
  .name {{ font-size: 40px; font-weight: 700; letter-spacing: -0.015em; line-height: 1.12; }}
  .meta {{ margin-top: 6px; font-size: 21px; font-weight: 500; color: rgba(255,255,255,0.86); }}
  .watermark {{ font-size: 18px; font-weight: 600; color: rgba(255,255,255,0.62); letter-spacing: 0.01em; }}
</style></head><body>
  <div class="grid">{tiles}</div>
  <div class="scrim"></div>
  <div class="overlay">
    <div>
      <div class="name">{safe_name}</div>
    </div>
  </div>
</body></html>"""


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", type=Path, default=DEFAULT_SITE)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--force", action="store_true", help="Re-render all OG collages ignoring cache")
    args = parser.parse_args()

    site: Path = args.site
    cache_dir: Path = args.cache
    cache_dir.mkdir(parents=True, exist_ok=True)
    out_members_dir = site / "music" / "v1" / "og" / "members"
    out_members_dir.mkdir(parents=True, exist_ok=True)

    streams = json.loads((site / "music/v1/index/streams.json").read_text(encoding="utf-8"))["streams"]
    members = json.loads((site / "music/v1/index/members.json").read_text(encoding="utf-8"))["members"]

    # Group streams by channel_id (latest first, matching streams.json order)
    by_channel: dict[str, list[dict]] = {}
    for s in streams:
        cid = s.get("channel_id")
        if cid:
            by_channel.setdefault(cid, []).append(s)

    # Top 6 distinct-member streams for /m/ site collage
    seen_ch: set[str] = set()
    top6: list[dict] = []
    for s in streams:
        key = s.get("channel_id") or s.get("channel_name") or s["video_id"]
        if key in seen_ch:
            continue
        seen_ch.add(key)
        top6.append(s)
        if len(top6) == 6:
            break

    # Collect all video_ids we need thumbnails for
    needed_vids: set[str] = {s["video_id"] for s in top6}
    member_jobs: list[tuple[str, str, list[str], int, int]] = []
    for m in members:
        cid = m.get("channel_id")
        if not cid:
            continue
        m_streams = by_channel.get(cid, [])
        if not m_streams:
            continue
        name = m.get("canonical_name") or m.get("display_name") or cid
        vids = [s["video_id"] for s in m_streams[:4]]
        needed_vids.update(vids)
        tcount = sum(s.get("track_count") or len(s.get("tracks") or []) for s in m_streams)
        member_jobs.append((cid, name, vids, len(m_streams), tcount))

    state_file = cache_dir / "og-state.json"
    prev_state: dict = {}
    if not args.force and state_file.exists():
        try:
            prev_state = json.loads(state_file.read_text(encoding="utf-8"))
        except Exception:
            prev_state = {}
    next_state: dict = {"site": prev_state.get("site"), "members": dict(prev_state.get("members") or {})}

    # Filter to only changed members (unless --force or missing output file)
    site_sig = [s["video_id"] for s in top6]
    need_site = args.force or prev_state.get("site") != site_sig or not (site / "assets" / "og-music.png").exists()

    pending_members: list[tuple[str, str, list[str], int, int]] = []
    for job in member_jobs:
        cid, name, vids, scount, tcount = job
        sig = {"vids": vids, "name": name}
        out_jpg = out_members_dir / f"{cid}.jpg"
        if args.force or prev_state.get("members", {}).get(cid) != sig or not out_jpg.exists():
            pending_members.append(job)

    if not need_site and not pending_members:
        print("All OG collages are already up to date (0 changed).")
        return

    needed_vids = set()
    if need_site:
        needed_vids.update(site_sig)
    for _, _, vids, _, _ in pending_members:
        needed_vids.update(vids)

    print(f"Incremental OG update: site={need_site}, changed_members={len(pending_members)}/{len(member_jobs)}")
    thumb_map: dict[str, Path] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        futs = {pool.submit(fetch_thumb, vid, cache_dir): vid for vid in needed_vids}
        for fut in concurrent.futures.as_completed(futs):
            vid = futs[fut]
            p = fut.result()
            if p:
                thumb_map[vid] = p
    print(f"Ready thumbnails: {len(thumb_map)}/{len(needed_vids)}")

    with tempfile.TemporaryDirectory() as tmp_str:
        tmp_dir = Path(tmp_str)
        # 1. Site /m/ collage
        if need_site:
            top6_paths = [thumb_map[s["video_id"]] for s in top6 if s["video_id"] in thumb_map]
            site_html = build_site_html(top6_paths, len(streams))
            render_png(site_html, site / "assets" / "og-music.png", tmp_dir, "site_og")
            next_state["site"] = site_sig
            print(f"Generated {site / 'assets' / 'og-music.png'}")

        # 2. Only changed member collages in parallel
        def render_member(job: tuple[str, str, list[str], int, int]) -> tuple[str, dict] | None:
            cid, name, vids, scount, tcount = job
            paths = [thumb_map[v] for v in vids if v in thumb_map]
            if not paths:
                return None
            html_str = build_member_html(name, paths, scount, tcount)
            tmp_png = tmp_dir / f"{cid}.png"
            render_png(html_str, tmp_png, tmp_dir, cid)
            out_jpg = out_members_dir / f"{cid}.jpg"
            png_to_jpg(tmp_png, out_jpg, quality=84)
            tmp_png.unlink(missing_ok=True)
            return cid, {"vids": vids, "name": name}

        done = 0
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            for res in pool.map(render_member, pending_members):
                if res:
                    cid, sig = res
                    next_state["members"][cid] = sig
                    done += 1
        print(f"Generated {done}/{len(pending_members)} changed member OG collages in {out_members_dir}")

    state_file.write_text(json.dumps(next_state, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
