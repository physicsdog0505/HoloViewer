#!/usr/bin/env python3
from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
import gzip
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET


ATOM_NS = "http://www.w3.org/2005/Atom"
MONTH_KIND = "holodocchi.daily_digest_month"
DAY_KIND = "holodocchi.daily_digest"
DEFAULT_BASE_URL = "https://holoviewer-daily-digest-static-assets.singlebagel.workers.dev"
DEFAULT_SITE_URL = "https://holodocchi.com"
DEFAULT_DAYS = 30
TAIPEI_TZ = timezone(timedelta(hours=8))
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
USER_AGENT = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"

VIDEO_ID_RE = re.compile(r"`[A-Za-z0-9_-]{11}`")
PAREN_CITE_RE = re.compile(r"([（(])\s*`?\[\d{2,4}\]`?\s*[，,、]\s*")
CITE_RE = re.compile(r"`?\[\d{2,4}\]`?\s*")
BACKTICK_RE = re.compile(r"`([^`\n]+?)`")
BOLD_RE = re.compile(r"\*\*([^*\n]+?)\*\*")
ITALIC_RE = re.compile(r"\*([^*\n]+?)\*")
EMPTY_PAREN_RE = re.compile(r"\(\s*\)|（\s*）")
MULTI_SPACE_RE = re.compile(r"\s{2,}")


class FeedBuildError(RuntimeError):
    pass


def clean_public_text(value: object) -> str:
    if value is None:
        return ""
    raw = str(value).strip()
    if not raw:
        return ""
    raw = VIDEO_ID_RE.sub("", raw)
    raw = PAREN_CITE_RE.sub(r"\1", raw)
    raw = CITE_RE.sub("", raw)
    raw = BACKTICK_RE.sub(r"\1", raw)
    raw = BOLD_RE.sub(r"\1", raw)
    raw = ITALIC_RE.sub(r"\1", raw)
    raw = EMPTY_PAREN_RE.sub("", raw)
    raw = MULTI_SPACE_RE.sub(" ", raw)
    return raw.strip()


def clamp_text(value: object, limit: int = 120) -> str:
    cleaned = clean_public_text(value)
    if len(cleaned) <= limit:
        return cleaned
    return cleaned[: max(1, limit - 1)].rstrip() + "…"


def atomic_write(path: Path, payload: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    except Exception:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass
        raise


def taipei_today() -> str:
    return datetime.now(TAIPEI_TZ).strftime("%Y-%m-%d")


def shift_month(month: str, delta: int) -> str:
    year_s, mon_s = month.split("-")
    total = int(year_s) * 12 + (int(mon_s) - 1) + delta
    year, mon_idx = divmod(total, 12)
    return f"{year:04d}-{mon_idx + 1:02d}"


def months_to_scan(as_of: str, max_days: int) -> list[str]:
    if not DATE_RE.match(as_of):
        raise FeedBuildError(f"invalid as-of date: {as_of}")
    month_count = max(2, (max_days // 28) + 3)
    start_month = as_of[:7]
    return [shift_month(start_month, -offset) for offset in range(month_count)]


def validate_month_payload(payload: object, month: str) -> dict[str, dict]:
    if not isinstance(payload, dict):
        return {}
    if payload.get("kind") != MONTH_KIND or payload.get("schema_version") != 1:
        return {}
    if str(payload.get("month") or "").strip() != month:
        return {}
    days = payload.get("days")
    if not isinstance(days, dict):
        return {}
    valid: dict[str, dict] = {}
    for day_key, digest in days.items():
        if isinstance(day_key, str) and DATE_RE.match(day_key) and isinstance(digest, dict):
            valid[day_key] = digest
    return valid


def load_month_from_local(asset_root: Path, month: str) -> dict[str, dict]:
    path = asset_root / "data" / "daily-digest" / "months" / f"{month}.json"
    if not path.exists():
        return {}
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    return validate_month_payload(payload, month)


def load_month_from_url(base_url: str, month: str, timeout: int = 30) -> dict[str, dict]:
    url = f"{base_url.rstrip('/')}/data/daily-digest/months/{month}.json"
    for attempt in range(2):
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "application/json",
                "Accept-Encoding": "gzip" if attempt == 0 else "identity",
                "Connection": "close",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read()
                if resp.headers.get("Content-Encoding", "").lower() == "gzip":
                    raw = gzip.decompress(raw)
            payload = json.loads(raw.decode("utf-8"))
            return validate_month_payload(payload, month)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return {}
        except (
            urllib.error.URLError,
            http.client.HTTPException,
            TimeoutError,
            OSError,
            gzip.BadGzipFile,
            json.JSONDecodeError,
        ):
            continue
    curl_bin = shutil.which("curl")
    if curl_bin:
        try:
            proc = subprocess.run(
                [curl_bin, "-fsSL", "--compressed", "-A", USER_AGENT, "--max-time", str(timeout), url],
                capture_output=True,
                check=False,
            )
            if proc.returncode == 0 and proc.stdout:
                payload = json.loads(proc.stdout.decode("utf-8"))
                return validate_month_payload(payload, month)
        except (OSError, json.JSONDecodeError, UnicodeDecodeError):
            pass
    return {}


def extract_headline(digest: dict) -> str:
    overview = digest.get("overview")
    if isinstance(overview, dict):
        highlights = overview.get("highlights")
        if isinstance(highlights, list):
            for item in highlights:
                if isinstance(item, dict):
                    candidate = clean_public_text(item.get("title") or item.get("short_title"))
                    if candidate:
                        return candidate
    stories = digest.get("stories")
    if isinstance(stories, list):
        for item in stories:
            if isinstance(item, dict):
                candidate = clean_public_text(item.get("title"))
                if candidate:
                    return candidate
    announcements = digest.get("announcements")
    if isinstance(announcements, list):
        for item in announcements:
            if isinstance(item, dict):
                candidate = clean_public_text(item.get("title"))
                if candidate:
                    return candidate
    return ""


def extract_summary_lines(digest: dict, max_items: int = 5) -> list[str]:
    lines: list[str] = []
    overview = digest.get("overview")
    if isinstance(overview, dict):
        highlights = overview.get("highlights")
        if isinstance(highlights, list):
            for item in highlights[:max_items]:
                if not isinstance(item, dict):
                    continue
                short_title = clean_public_text(item.get("short_title") or item.get("title"))
                summary = clean_public_text(item.get("summary"))
                if short_title and summary:
                    lines.append(f"• {short_title}：{summary}")
                elif summary:
                    lines.append(f"• {summary}")
                elif short_title:
                    lines.append(f"• {short_title}")
        if not lines:
            public_summary = clean_public_text(overview.get("public_summary"))
            if public_summary:
                lines.append(public_summary)
    if not lines:
        for field in ("stories", "announcements"):
            rows = digest.get(field)
            if isinstance(rows, list):
                for item in rows[:max_items]:
                    if not isinstance(item, dict):
                        continue
                    title = clean_public_text(item.get("title"))
                    summary = clean_public_text(item.get("summary"))
                    if title and summary:
                        lines.append(f"• {title}：{summary}")
                    elif title:
                        lines.append(f"• {title}")
                    elif summary:
                        lines.append(f"• {summary}")
            if lines:
                break
    return lines


def parse_timestamp(digest: dict, day: str) -> str:
    for key in ("updated_at", "generated_at", "published_at"):
        raw = digest.get(key)
        if isinstance(raw, str) and raw.strip():
            candidate = raw.strip()
            try:
                dt = datetime.fromisoformat(candidate.replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=TAIPEI_TZ)
                return dt.isoformat(timespec="seconds")
            except ValueError:
                pass
    meta = digest.get("meta")
    if isinstance(meta, dict):
        for key in ("updated_at", "generated_at", "published_at"):
            raw = meta.get(key)
            if isinstance(raw, str) and raw.strip():
                candidate = raw.strip()
                try:
                    dt = datetime.fromisoformat(candidate.replace("Z", "+00:00"))
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=TAIPEI_TZ)
                    return dt.isoformat(timespec="seconds")
                except ValueError:
                    pass
    return f"{day}T23:59:59+08:00"


def build_entry(day: str, digest: dict, site_url: str) -> dict | None:
    if not DATE_RE.match(day) or not isinstance(digest, dict):
        return None
    if digest.get("kind") not in (None, DAY_KIND):
        return None
    target_day = str(digest.get("target_day") or day).strip()
    if not DATE_RE.match(target_day):
        target_day = day
    headline = extract_headline(digest)
    summary_lines = extract_summary_lines(digest, max_items=5)
    if not headline and not summary_lines:
        return None
    base_title = f"Docchi News {target_day}"
    title = f"{base_title}｜{headline}" if headline else base_title
    summary = "\n".join(summary_lines) if summary_lines else title
    url = f"{site_url.rstrip('/')}/daily/?date={target_day}"
    timestamp = parse_timestamp(digest, target_day)
    return {
        "day": target_day,
        "id": url,
        "url": url,
        "title": title,
        "summary": summary,
        "updated": timestamp,
    }


def collect_entries(
    *,
    as_of: str,
    max_days: int,
    site_url: str,
    asset_root: Path | None = None,
    base_url: str = DEFAULT_BASE_URL,
) -> list[dict]:
    if max_days < 1:
        raise FeedBuildError("--days must be at least 1")
    all_days: dict[str, dict] = {}
    for month in months_to_scan(as_of, max_days):
        if asset_root is not None:
            month_days = load_month_from_local(asset_root, month)
        else:
            month_days = load_month_from_url(base_url, month)
        for day_key, digest in month_days.items():
            if day_key <= as_of and day_key not in all_days:
                all_days[day_key] = digest
    entries: list[dict] = []
    for day_key in sorted(all_days.keys(), reverse=True):
        entry = build_entry(day_key, all_days[day_key], site_url)
        if entry is not None:
            entries.append(entry)
        if len(entries) >= max_days:
            break
    return entries


def render_atom_xml(entries: list[dict], site_url: str, as_of: str) -> bytes:
    ET.register_namespace("", ATOM_NS)
    base = site_url.rstrip("/")
    home_url = f"{base}/daily/"
    feed_url = f"{base}/daily/feed.xml"
    feed_updated = entries[0]["updated"] if entries else f"{as_of}T00:00:00+08:00"

    feed = ET.Element(f"{{{ATOM_NS}}}feed")
    feed.set("{http://www.w3.org/XML/1998/namespace}lang", "zh-TW")

    ET.SubElement(feed, f"{{{ATOM_NS}}}id").text = home_url
    ET.SubElement(feed, f"{{{ATOM_NS}}}title").text = "Docchi News 每日日報 — HoloDocchi"
    ET.SubElement(feed, f"{{{ATOM_NS}}}subtitle").text = "每日整理 Hololive 直播焦點、多人連動與精華剪輯回顧（繁體中文）。"
    ET.SubElement(feed, f"{{{ATOM_NS}}}updated").text = feed_updated

    link_self = ET.SubElement(feed, f"{{{ATOM_NS}}}link")
    link_self.set("rel", "self")
    link_self.set("type", "application/atom+xml")
    link_self.set("href", feed_url)

    link_alt = ET.SubElement(feed, f"{{{ATOM_NS}}}link")
    link_alt.set("rel", "alternate")
    link_alt.set("type", "text/html")
    link_alt.set("href", home_url)

    author = ET.SubElement(feed, f"{{{ATOM_NS}}}author")
    ET.SubElement(author, f"{{{ATOM_NS}}}name").text = "HoloDocchi"
    ET.SubElement(author, f"{{{ATOM_NS}}}uri").text = f"{base}/"

    ET.SubElement(feed, f"{{{ATOM_NS}}}icon").text = f"{base}/assets/icon-192.png"
    ET.SubElement(feed, f"{{{ATOM_NS}}}generator").text = "HoloDocchi Daily Digest Feed Builder"

    for item in entries:
        entry = ET.SubElement(feed, f"{{{ATOM_NS}}}entry")
        ET.SubElement(entry, f"{{{ATOM_NS}}}id").text = item["id"]
        ET.SubElement(entry, f"{{{ATOM_NS}}}title").text = item["title"]
        entry_link = ET.SubElement(entry, f"{{{ATOM_NS}}}link")
        entry_link.set("rel", "alternate")
        entry_link.set("type", "text/html")
        entry_link.set("href", item["url"])
        ET.SubElement(entry, f"{{{ATOM_NS}}}updated").text = item["updated"]
        ET.SubElement(entry, f"{{{ATOM_NS}}}published").text = item["updated"]
        summary_el = ET.SubElement(entry, f"{{{ATOM_NS}}}summary")
        summary_el.set("type", "text")
        summary_el.text = item["summary"]

    ET.indent(feed, space="  ")
    xml_body = ET.tostring(feed, encoding="utf-8", xml_declaration=True)
    return xml_body + b"\n"


def render_json_feed(entries: list[dict], site_url: str) -> bytes:
    base = site_url.rstrip("/")
    payload = {
        "version": "https://jsonfeed.org/version/1.1",
        "title": "Docchi News 每日日報 — HoloDocchi",
        "home_page_url": f"{base}/daily/",
        "feed_url": f"{base}/daily/feed.json",
        "description": "每日整理 Hololive 直播焦點、多人連動與精華剪輯回顧（繁體中文）。",
        "icon": f"{base}/assets/icon-192.png",
        "favicon": f"{base}/favicon.ico",
        "language": "zh-TW",
        "authors": [
            {
                "name": "HoloDocchi",
                "url": f"{base}/",
            }
        ],
        "items": [
            {
                "id": item["id"],
                "url": item["url"],
                "title": item["title"],
                "summary": clamp_text(item["summary"].replace("\n", " "), 240),
                "content_text": item["summary"],
                "date_published": item["updated"],
                "language": "zh-TW",
            }
            for item in entries
        ],
    }
    return (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def build_feeds(
    *,
    out_dir: Path,
    as_of: str,
    max_days: int = DEFAULT_DAYS,
    site_url: str = DEFAULT_SITE_URL,
    asset_root: Path | None = None,
    base_url: str = DEFAULT_BASE_URL,
) -> dict[str, object]:
    entries = collect_entries(
        as_of=as_of,
        max_days=max_days,
        site_url=site_url,
        asset_root=asset_root,
        base_url=base_url,
    )
    xml_bytes = render_atom_xml(entries, site_url, as_of)
    json_bytes = render_json_feed(entries, site_url)
    xml_path = out_dir / "feed.xml"
    json_path = out_dir / "feed.json"
    atomic_write(xml_path, xml_bytes)
    atomic_write(json_path, json_bytes)
    return {
        "entries": len(entries),
        "latest_day": entries[0]["day"] if entries else "",
        "oldest_day": entries[-1]["day"] if entries else "",
        "xml_path": str(xml_path.resolve()),
        "json_path": str(json_path.resolve()),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build static Atom 1.0 and JSON Feed 1.1 files for Docchi News.")
    parser.add_argument("--asset-root", type=Path, default=None)
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL)
    parser.add_argument("--out-dir", type=Path, default=Path("site/daily"))
    parser.add_argument("--days", type=int, default=DEFAULT_DAYS)
    parser.add_argument("--as-of", default=taipei_today())
    parser.add_argument("--site-url", default=DEFAULT_SITE_URL)
    args = parser.parse_args(argv)
    try:
        result = build_feeds(
            out_dir=args.out_dir,
            as_of=args.as_of,
            max_days=args.days,
            site_url=args.site_url,
            asset_root=args.asset_root.resolve() if args.asset_root is not None else None,
            base_url=args.base_url,
        )
    except FeedBuildError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    for key, value in result.items():
        print(f"{key.upper()}={value}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
