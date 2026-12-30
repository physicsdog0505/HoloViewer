#!/usr/bin/env python3
"""Synchronize and audit 14-page shared shell hygiene and deterministic ?v= asset hashes."""
from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import re
import sys

ALL_14_PAGES = (
    "site/index.html",
    "site/viewer/index.html",
    "site/watchalong-viewer/index.html",
    "site/daily/index.html",
    "site/ptt-today/index.html",
    "site/m/index.html",
    "site/oshi/index.html",
    "site/ayame/index.html",
    "site/robocosan/index.html",
    "site/me/index.html",
    "site/privacy/index.html",
    "site/learn/index.html",
    "site/textbook/index.html",
    "site/discuss/index.html",
)

EXTRA_HASH_SYNC_PAGES = (
    "site/roboco/index.html",
    "site/sora/index.html",
    "site/azki/index.html",
    "site/miko/index.html",
    "site/suisei/index.html",
    "site/aki/index.html",
    "site/haato/index.html",
    "site/fubuki/index.html",
    "site/subaru/index.html",
    "site/pekora/index.html",
    "site/event/countdown-2026-2027/index.html",
    "site/glossary/index.html",
    "site/terms/index.html",
    "site/404.html",
)

STANDARD_DOCK_PAGES = tuple(p for p in ALL_14_PAGES if p not in ("site/watchalong-viewer/index.html", "site/m/index.html"))
DOCK_HREFS = ('href="/"', 'href="/history"', 'href="/m"', 'href="/daily/"', 'href="/ptt-today/"')

ASSET_ATTR_RE = re.compile(r'(\b(?:src|href)=["\'])((?:/?assets/)[^"\'?#]+)(\?v=([^"\'#]+))?(["\'])')
DEPLOY_ONLY_ASSET_RE = re.compile(
    r"^(?:assets/oshi/mascots/.+\.svg|assets/talent/.+\.(?:jpg|jpeg|png|webp|svg)|music/v1/og/members/.+)$",
    re.IGNORECASE,
)
ALWAYS_VERSIONED_ASSETS = {
    "assets/shared-shell.css",
    "assets/app.css",
    "assets/home-event-cards.js",
    "assets/viewer-standalone.css",
    "assets/vod-member-chats.js",
    "assets/event-hub.css",
    "assets/event-hub-core.js",
    "assets/event-hub.js",
    "assets/countdown-watchalong.js",
}
SCRIPT_TAG_RE = re.compile(r"<script\b([^>]*)>([\s\S]*?)</script>", re.IGNORECASE)


INLINE_STYLE_RE = re.compile(r'\sstyle\s*=\s*["\']', re.IGNORECASE)


def asset_hash8(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def audit_and_sync(repo: Path, *, check_only: bool) -> dict[str, int]:
    errors: list[str] = []
    updated_pages = 0
    checked_assets = 0

    for rel in (*ALL_14_PAGES, *EXTRA_HASH_SYNC_PAGES):
        page_path = repo / rel
        if not page_path.is_file():
            errors.append(f"Missing page: {rel}")
            continue
        html = page_path.read_text(encoding="utf-8")

        if INLINE_STYLE_RE.search(html):
            errors.append(f"[CSP] {rel} contains inline style= attribute")
        for m in SCRIPT_TAG_RE.finditer(html):
            attrs, body = m.group(1), m.group(2)
            if re.search(r'type\s*=\s*["\']application/ld\+json["\']', attrs, re.IGNORECASE):
                continue
            if body.strip():
                errors.append(f"[CSP] {rel} contains inline executable <script>")

        if rel in ALL_14_PAGES:
            if "user-system.js" not in html:
                errors.append(f"[SHELL] {rel} missing user-system.js")
            if "talent-origin.js" not in html:
                errors.append(f"[SHELL] {rel} missing talent-origin.js")
            if "site-theme.js" not in html and "music-theme-init.js" not in html:
                errors.append(f"[SHELL] {rel} missing shared theme initializer")

        if rel in STANDARD_DOCK_PAGES:
            dock_match = re.search(r'<nav class="mobile-bottom-dock"[\s\S]*?</nav>', html)
            if not dock_match:
                errors.append(f"[DOCK] {rel} missing .mobile-bottom-dock")
            else:
                dock_html = dock_match.group(0)
                for expected_href in DOCK_HREFS:
                    if expected_href not in dock_html:
                        errors.append(f"[DOCK] {rel} dock missing {expected_href}")

        def replace_attr(match: re.Match[str]) -> str:
            nonlocal checked_assets
            prefix, raw_asset, has_v, old_v, suffix = match.groups()
            logical = raw_asset.lstrip("/")
            disk_path = repo / "site" / logical
            if not disk_path.is_file():
                if DEPLOY_ONLY_ASSET_RE.match(logical):
                    return match.group(0)
                errors.append(f"[BROKEN-ASSET] {rel} references missing file {raw_asset}")
                return match.group(0)
            checked_assets += 1
            if disk_path.suffix.lower() not in (".js", ".css"):
                return match.group(0)
            if not has_v and logical not in ALWAYS_VERSIONED_ASSETS:
                return match.group(0)
            expected_v = asset_hash8(disk_path)
            if old_v != expected_v:
                if check_only:
                    errors.append(f"[STALE-HASH] {rel}: {raw_asset}?v={old_v} != expected ?v={expected_v}")
                    return match.group(0)
                return f"{prefix}{raw_asset}?v={expected_v}{suffix}"
            return match.group(0)

        new_html = ASSET_ATTR_RE.sub(replace_attr, html)
        if not check_only and new_html != html:
            page_path.write_text(new_html, encoding="utf-8")
            updated_pages += 1

    if errors:
        for err in errors:
            print(err, file=sys.stderr)
        raise RuntimeError(f"Site shell check failed with {len(errors)} issue(s)")

    return {"pages": len(ALL_14_PAGES), "checked_assets": checked_assets, "updated_pages": updated_pages}


def main() -> int:
    ap = argparse.ArgumentParser(description="Sync or check 14-page shared shell & ?v= content hashes")
    ap.add_argument("--check", action="store_true", help="Verify without modifying HTML files")
    args = ap.parse_args()
    repo = Path(__file__).resolve().parents[1]
    try:
        res = audit_and_sync(repo, check_only=args.check)
    except RuntimeError as exc:
        print(f"SITE_SHELL_SYNC=FAIL ({exc})", file=sys.stderr)
        return 1
    mode = "CHECK_PASS" if args.check else "SYNC_PASS"
    print(f"SITE_SHELL_SYNC={mode} pages={res['pages']} assets={res['checked_assets']} updated={res['updated_pages']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
