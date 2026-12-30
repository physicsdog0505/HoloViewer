#!/usr/bin/env python3
"""Pre-deploy static asset integrity, manifest parity, and leak prevention gate."""
from __future__ import annotations

import json
from pathlib import Path
import re
import subprocess
import sys

FOREIGN_PREFIXES = (
    "youtube/v1/",
    "ptt/v1/",
    "data/watchalong/",
    "data/daily-digest/",
)

# Exact allowlist for untracked deploy-only visual assets kept locally out of public Git.
ALLOWED_UNTRACKED_RE = re.compile(
    r"^(?:"
    r"site/assets/oshi/mascots/(?:motion/)?[a-z0-9_.-]+\.svg"
    r"|site/assets/talent/[a-z0-9_-]+/[a-z0-9_.-]+\.(?:jpg|jpeg|png|webp|svg)"
    r"|site/assets/talent/roboco/chronicle/[a-z0-9_.-]+\.(?:webp|svg)"
    r"|site/music/v1/og/members/[a-z0-9_-]+\.(?:jpg|jpeg|png)"
    r")$",
    re.IGNORECASE,
)

REQUIRED_BRAND_ASSETS = (
    "site/favicon.svg",
    "site/favicon.ico",
    "site/assets/icon-192.png",
    "site/assets/icon-512.png",
    "site/assets/apple-touch-icon.png",
    "site/assets/og-home.png",
    "site/manifest.webmanifest",
)

HTML_ASSET_ATTR_RE = re.compile(
    r'\b(?:src|href|poster)=["\'](/(?:assets|music/v1/og|data)/[^"\'?#]+|/favicon\.(?:svg|ico))(?:\?[^"\'#]*)?["\']',
    re.IGNORECASE,
)
META_OG_IMAGE_RE = re.compile(
    r'content=["\']https://holodocchi\.com(/(?:assets|music/v1/og)/[^"\'?#]+)(?:\?[^"\'#]*)?["\']',
    re.IGNORECASE,
)


def verify_magic_bytes(path: Path) -> str | None:
    data = path.read_bytes()
    if not data:
        return f"Empty file (0 bytes): {path}"
    head = data[:64].lstrip()
    if head.startswith((b"<!doctype html", b"<!DOCTYPE html", b"<html")):
        if path.suffix.lower() != ".html":
            return f"Unexpected HTML fallback content in asset: {path}"
    ext = path.suffix.lower()
    if ext == ".png" and not data.startswith(b"\x89PNG\r\n\x1a\n"):
        return f"Invalid PNG magic header: {path}"
    if ext in (".jpg", ".jpeg") and not data.startswith(b"\xff\xd8\xff"):
        return f"Invalid JPEG magic header: {path}"
    if ext == ".webp" and not (data.startswith(b"RIFF") and data[8:12] == b"WEBP"):
        return f"Invalid WebP magic header: {path}"
    if ext == ".ico" and not data.startswith((b"\x00\x00\x01\x00", b"\x89PNG")):
        return f"Invalid ICO header: {path}"
    if ext == ".svg":
        text = data.decode("utf-8", errors="replace")
        if "<svg" not in text.lower():
            return f"Invalid SVG content (missing <svg): {path}"
    if ext in (".json", ".webmanifest"):
        try:
            json.loads(data.decode("utf-8"))
        except Exception as exc:
            return f"Invalid JSON in {path}: {exc}"
    return None


def run_check(repo: Path) -> dict[str, int]:
    errors: list[str] = []
    site_dir = repo / "site"
    if not site_dir.is_dir():
        raise RuntimeError("Missing site/ directory")

    tracked_out = subprocess.check_output(
        ["git", "ls-files", "site/"], cwd=repo, text=True
    ).splitlines()
    tracked_set = {line.strip() for line in tracked_out if line.strip()}

    staged_out = subprocess.check_output(
        ["git", "diff", "--cached", "--name-only", "site/"], cwd=repo, text=True
    ).splitlines()
    for staged in staged_out:
        s = staged.strip()
        if s and ALLOWED_UNTRACKED_RE.match(s):
            errors.append(f"[GIT-HYGIENE] Non-MIT deploy-only asset staged in git index: {s}")

    all_files = sorted(
        p for p in site_dir.rglob("*") if p.is_file() and p.name not in (".DS_Store", "Thumbs.db")
    )
    untracked: list[str] = []
    for path in all_files:
        rel_repo = path.relative_to(repo).as_posix()
        rel_site = path.relative_to(site_dir).as_posix()
        if any(rel_site.startswith(prefix) for prefix in FOREIGN_PREFIXES):
            errors.append(f"[FOREIGN-BOUNDARY] Forbidden foreign-worker asset inside site/: {rel_repo}")
        if rel_repo not in tracked_set:
            untracked.append(rel_repo)
            if path.name != ".assetsignore" and not ALLOWED_UNTRACKED_RE.match(rel_repo):
                errors.append(
                    f"[UNEXPECTED-UNTRACKED] Untracked local file would be uploaded by wrangler: {rel_repo}"
                )

    for req_rel in REQUIRED_BRAND_ASSETS:
        p = repo / req_rel
        if not p.is_file():
            errors.append(f"[MISSING-BRAND-ASSET] {req_rel}")
        else:
            err = verify_magic_bytes(p)
            if err:
                errors.append(f"[CORRUPT-BRAND-ASSET] {err}")

    mascots = sorted((site_dir / "assets/oshi/mascots").rglob("*.svg"))
    if len(mascots) < 76:
        errors.append(f"[MISSING-MASCOTS] Expected >= 76 mascot SVGs, found {len(mascots)}")
    for mp in mascots:
        err = verify_magic_bytes(mp)
        if err:
            errors.append(f"[CORRUPT-MASCOT] {err}")

    talent_files = sorted(p for p in (site_dir / "assets/talent").rglob("*") if p.is_file())
    if len(talent_files) < 80:
        errors.append(f"[MISSING-TALENT-ASSETS] Expected >= 80 talent visual files, found {len(talent_files)}")
    for tp in talent_files:
        err = verify_magic_bytes(tp)
        if err:
            errors.append(f"[CORRUPT-TALENT-ASSET] {err}")

    music_og_files = sorted(
        p for p in (site_dir / "music/v1/og/members").glob("*")
        if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png")
    )
    if len(music_og_files) < 75:
        errors.append(
            f"[MISSING-MUSIC-OG] Expected >= 75 music member OG images, found {len(music_og_files)}"
        )
    for op in music_og_files:
        err = verify_magic_bytes(op)
        if err:
            errors.append(f"[CORRUPT-MUSIC-OG] {err}")

    # Verify active.json & index.json parity and event JSON mascot/detail references.
    active_path = site_dir / "data/home-events/active.json"
    index_path = site_dir / "data/home-events/index.json"
    if not active_path.is_file() or not index_path.is_file():
        errors.append("[MISSING-EVENT-MANIFEST] active.json and index.json must both exist")
    else:
        active_raw = active_path.read_text(encoding="utf-8")
        index_raw = index_path.read_text(encoding="utf-8")
        if active_raw != index_raw:
            errors.append("[MANIFEST-DRIFT] site/data/home-events/active.json != index.json")
        active_json = json.loads(active_raw)
        for ev_rel in active_json.get("events", []):
            ev_disk = site_dir / str(ev_rel).lstrip("/")
            if not ev_disk.is_file():
                errors.append(f"[MISSING-EVENT-JSON] active.json references missing {ev_rel}")

    for ev_cfg_path in sorted((site_dir / "data/home-events").glob("*.json")):
        err = verify_magic_bytes(ev_cfg_path)
        if err:
            errors.append(f"[CORRUPT-EVENT-JSON] {err}")
            continue
        cfg = json.loads(ev_cfg_path.read_text(encoding="utf-8"))
        if not isinstance(cfg, dict) or "teams" not in cfg:
            continue
        detail_url = cfg.get("detail_url")
        if isinstance(detail_url, str) and detail_url.startswith("/"):
            detail_dir = site_dir / detail_url.strip("/")
            if not (detail_dir.is_file() or (detail_dir / "index.html").is_file()):
                errors.append(f"[MISSING-EVENT-DETAIL] {ev_cfg_path.name} detail_url missing: {detail_url}")
        members = []
        if isinstance(cfg.get("overview"), dict):
            members.append(cfg["overview"])
        for tm in cfg.get("teams", []):
            if isinstance(tm, dict):
                members.extend(m for m in tm.get("members", []) if isinstance(m, dict))
        for m in members:
            mascot = m.get("mascot")
            if isinstance(mascot, str) and mascot.startswith("/"):
                m_disk = site_dir / mascot.lstrip("/")
                if not m_disk.is_file():
                    errors.append(f"[MISSING-EVENT-MASCOT] {ev_cfg_path.name} missing mascot {mascot}")

    # Scan all HTML pages & JS talent configs for broken asset references.
    referenced_checked = 0
    for html_path in sorted(site_dir.rglob("*.html")):
        text = html_path.read_text(encoding="utf-8")
        refs = [m.group(1) for m in HTML_ASSET_ATTR_RE.finditer(text)]
        refs.extend(m.group(1) for m in META_OG_IMAGE_RE.finditer(text))
        for ref in refs:
            disk = site_dir / ref.lstrip("/")
            if not disk.is_file():
                errors.append(
                    f"[BROKEN-HTML-REF] {html_path.relative_to(repo).as_posix()} -> missing {ref}"
                )
            else:
                referenced_checked += 1
                err = verify_magic_bytes(disk)
                if err:
                    errors.append(f"[CORRUPT-REFERENCED-ASSET] {err}")

    for js_path in sorted((site_dir / "assets").glob("*.js")):
        text = js_path.read_text(encoding="utf-8")
        for m in re.finditer(r'["\'](/assets/(?:talent|oshi/mascots)/[A-Za-z0-9_./-]+\.(?:jpg|jpeg|png|webp|svg))["\']', text):
            ref = m.group(1)
            disk = site_dir / ref.lstrip("/")
            if not disk.is_file():
                errors.append(
                    f"[BROKEN-JS-ASSET-REF] {js_path.relative_to(repo).as_posix()} -> missing {ref}"
                )
            else:
                referenced_checked += 1

    if errors:
        for e in errors:
            print(e, file=sys.stderr)
        raise RuntimeError(f"Deploy asset check failed with {len(errors)} issue(s)")

    return {
        "tracked": len(tracked_set),
        "untracked_deploy_assets": len(untracked),
        "mascots": len(mascots),
        "talent_assets": len(talent_files),
        "music_og": len(music_og_files),
        "referenced_checked": referenced_checked,
    }


def main() -> int:
    repo = Path(__file__).resolve().parents[1]
    try:
        res = run_check(repo)
    except RuntimeError as exc:
        print(f"DEPLOY_ASSET_CHECK=FAIL ({exc})", file=sys.stderr)
        return 1
    print(
        f"DEPLOY_ASSET_CHECK=PASS tracked={res['tracked']} "
        f"deploy_only={res['untracked_deploy_assets']} mascots={res['mascots']} "
        f"talent={res['talent_assets']} music_og={res['music_og']} "
        f"refs_verified={res['referenced_checked']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
