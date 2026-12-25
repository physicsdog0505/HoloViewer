from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import tempfile
from typing import Iterable

ASSET_SCHEMA_VERSION = "holodocchi-vod-subtitle-v1"
MEMBER_CHATS_SCHEMA_VERSION = "holodocchi-vod-member-chats-v1"
CHAPTERS_SCHEMA_VERSION = "holodocchi-vod-chapters-v1"
RECEIPT_SCHEMA_VERSION = "holodocchi-vod-subtitle-publish-receipt-v1"
INDEX_SCHEMA_VERSION = 1
VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
HEX64_RE = re.compile(r"^[0-9a-f]{64}$")
MONTH_RE = re.compile(r"^\d{4}-\d{2}$")
VIDEO_PATH = "/data/subtitles/videos/{video_id}.json"
GLOBAL_INDEX_PATH = "data/subtitles/index.json"
CATALOG_INDEX_PATH = "data/subtitles/catalog.json"
MONTH_INDEX_DIR = "data/subtitles/manifests/by-vod-month"
MEMBER_CHATS_VIDEOS_DIR = "data/member-chats/videos"
MEMBER_CHATS_INDEX_PATH = "data/member-chats/index.json"
MEMBER_CHATS_FEED_PATH = "data/member-chats/feed.v1.json"
CHAPTERS_VIDEOS_DIR = "data/chapters/videos"
CHAPTERS_INDEX_PATH = "data/chapters/index.json"
CHAPTERS_SEARCH_INDEX_PATH = "data/chapters/search-index.v1.json"
SEARCH_TAG_KEYS = ("games", "category", "participants", "events", "keywords")
CATALOG_ROW_FIELDS = (
    "channel_id",
    "channel_name",
    "channel_title",
    "group",
    "title",
    "actual_start",
    "actual_end",
    "scheduled_start",
    "published_at",
    "duration",
    "is_live",
    "availability",
)
DEFAULT_CATALOG_MANIFEST = "youtube/v1/manifest.json"


class VodSubtitlePublishError(ValueError):
    pass


def _canonical_json(value: object) -> bytes:
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")


def _sha(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def _read_json(path: Path) -> tuple[bytes, object]:
    try:
        raw = path.read_bytes()
        return raw, json.loads(raw.decode("utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise VodSubtitlePublishError(f"invalid JSON: {path}") from exc


def _write_atomic(path: Path, payload: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        tmp = Path(handle.name)
        handle.write(payload)
        handle.flush()
        os.fsync(handle.fileno())
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def _validate_video_asset(asset: object, *, expected_video_id: str | None = None) -> dict[str, object]:
    if not isinstance(asset, dict):
        raise VodSubtitlePublishError("subtitle asset must be an object")
    required = {
        "schema_version", "video_id", "source_transcript_id", "source_content_hash",
        "translation_artifact_id", "translation_identity", "segment_count", "cues",
    }
    if set(asset) != required:
        raise VodSubtitlePublishError("subtitle asset fields mismatch")
    if asset["schema_version"] != ASSET_SCHEMA_VERSION:
        raise VodSubtitlePublishError("subtitle asset schema mismatch")
    video_id = str(asset["video_id"])
    if not VIDEO_ID_RE.fullmatch(video_id):
        raise VodSubtitlePublishError("invalid video_id")
    if expected_video_id is not None and video_id != expected_video_id:
        raise VodSubtitlePublishError("subtitle asset video_id mismatch")
    if not str(asset["source_transcript_id"]):
        raise VodSubtitlePublishError("missing source_transcript_id")
    if not HEX64_RE.fullmatch(str(asset["source_content_hash"])):
        raise VodSubtitlePublishError("invalid source_content_hash")
    if not HEX64_RE.fullmatch(str(asset["translation_artifact_id"])):
        raise VodSubtitlePublishError("invalid translation_artifact_id")
    if not isinstance(asset["translation_identity"], dict):
        raise VodSubtitlePublishError("invalid translation_identity")
    count = asset["segment_count"]
    cues = asset["cues"]
    if type(count) is not int or count < 1 or not isinstance(cues, list) or len(cues) != count:
        raise VodSubtitlePublishError("subtitle segment_count mismatch")
    previous_start = -1
    for index, cue in enumerate(cues):
        if not isinstance(cue, dict) or set(cue) != {"id", "start_ms", "end_ms", "zh_tw"}:
            raise VodSubtitlePublishError("invalid subtitle cue")
        if cue["id"] != index or type(cue["start_ms"]) is not int or type(cue["end_ms"]) is not int:
            raise VodSubtitlePublishError("invalid subtitle cue identity")
        if cue["start_ms"] < 0 or cue["end_ms"] <= cue["start_ms"] or cue["start_ms"] < previous_start:
            raise VodSubtitlePublishError("subtitle cues are not ordered")
        if not isinstance(cue["zh_tw"], str) or not cue["zh_tw"].strip():
            raise VodSubtitlePublishError("empty zh-TW subtitle cue")
        previous_start = cue["start_ms"]
    return asset


def _validate_member_chats_asset(asset: object, *, expected_video_id: str | None = None) -> dict[str, object]:
    if not isinstance(asset, dict):
        raise VodSubtitlePublishError("member-chats asset must be an object")
    if asset.get("schema_version") != MEMBER_CHATS_SCHEMA_VERSION:
        raise VodSubtitlePublishError("member-chats asset schema mismatch")
    video_id = str(asset.get("video_id", ""))
    if not VIDEO_ID_RE.fullmatch(video_id):
        raise VodSubtitlePublishError("invalid member-chats video_id")
    if expected_video_id is not None and video_id != expected_video_id:
        raise VodSubtitlePublishError("member-chats video_id mismatch")
    count = asset.get("message_count")
    messages = asset.get("messages")
    if type(count) is not int or count < 0 or not isinstance(messages, list) or len(messages) != count:
        raise VodSubtitlePublishError("member-chats message_count mismatch")
    for msg in messages:
        if not isinstance(msg, dict):
            raise VodSubtitlePublishError("invalid member-chats message")
        offset_ms = msg.get("offset_ms")
        if type(offset_ms) is not int or offset_ms < 0:
            raise VodSubtitlePublishError("invalid member-chats offset_ms")
        for key in ("author_channel_id", "author_name", "original_text", "zh_tw"):
            if not isinstance(msg.get(key), str):
                raise VodSubtitlePublishError(f"invalid member-chats {key}")
    return asset


def _member_chats_feed_payload(
    mc_assets: list[dict[str, object]],
    receipts: dict[str, dict[str, object]],
    records: dict[str, tuple[str, dict[str, object]]],
) -> dict[str, object]:
    videos: list[dict[str, object]] = []
    total_messages = 0
    for asset in mc_assets:
        video_id = str(asset["video_id"])
        found = records.get(video_id)
        month = found[0] if found is not None else ""
        row = found[1] if found is not None else {}
        hcid = str(asset.get("channel_id") or row.get("channel_id") or "")
        hc = str(row.get("channel_name") or row.get("channel_title") or "")
        raw_date = str(row.get("actual_start") or row.get("published_at") or "")
        date_str = raw_date[:10] if len(raw_date) >= 10 else month
        title = str(row.get("title") or "")

        guest_rows: list[tuple[int, int, list[object]]] = []
        for idx, msg in enumerate(asset["messages"]):
            if bool(msg.get("is_owner")):
                continue
            author_cid = str(msg.get("author_channel_id") or "")
            if hcid and author_cid == hcid:
                continue
            offset_sec = int(msg["offset_ms"]) // 1000
            author_name = str(msg.get("author_name") or "")
            zh_tw = str(msg.get("zh_tw") or "")
            orig = str(msg.get("original_text") or "")
            guest_rows.append((offset_sec, idx, [offset_sec, author_cid, author_name, zh_tw, orig]))

        if not guest_rows:
            continue
        guest_rows.sort(key=lambda item: (item[0], item[1]))
        m_list = [item[2] for item in guest_rows]
        total_messages += len(m_list)
        videos.append({
            "v": video_id,
            "d": date_str,
            "hcid": hcid,
            "hc": hc,
            "t": title,
            "m": m_list,
        })

    videos.sort(key=lambda item: (str(item["d"]), str(item["v"])), reverse=True)
    generated_at = max((str(r.get("staged_at") or "") for r in receipts.values()), default="1970-01-01T00:00:00Z") or "1970-01-01T00:00:00Z"
    return {
        "schema_version": 1,
        "generated_at": generated_at,
        "video_count": len(videos),
        "message_count": total_messages,
        "videos": videos,
    }


def _validate_member_chats_candidate(
    candidate_root: Path,
    receipts: dict[str, dict[str, object]],
    records: dict[str, tuple[str, dict[str, object]]],
) -> int:
    mc_root = candidate_root / "data/member-chats"
    if not mc_root.exists():
        return 0
    videos_dir = candidate_root / MEMBER_CHATS_VIDEOS_DIR
    if not videos_dir.is_dir():
        raise VodSubtitlePublishError("member-chats videos directory missing")
    expected_rows: list[dict[str, object]] = []
    mc_assets: list[dict[str, object]] = []
    for path in sorted(videos_dir.glob("*.json")):
        _raw, value = _read_json(path)
        asset = _validate_member_chats_asset(value, expected_video_id=path.stem)
        expected_rows.append({"video_id": str(asset["video_id"]), "message_count": asset["message_count"]})
        mc_assets.append(asset)
    _idx_raw, idx_value = _read_json(candidate_root / MEMBER_CHATS_INDEX_PATH)
    expected_index = {
        "schema_version": INDEX_SCHEMA_VERSION,
        "video_count": len(expected_rows),
        "videos": expected_rows,
    }
    if idx_value != expected_index:
        raise VodSubtitlePublishError("member-chats index contract mismatch")
    _feed_raw, feed_value = _read_json(candidate_root / MEMBER_CHATS_FEED_PATH)
    expected_feed = _member_chats_feed_payload(mc_assets, receipts, records)
    if feed_value != expected_feed:
        raise VodSubtitlePublishError("member-chats feed contract mismatch")
    return len(expected_rows)


def _validate_chapters_asset(asset: object, *, expected_video_id: str | None = None) -> dict[str, object]:
    if not isinstance(asset, dict):
        raise VodSubtitlePublishError("chapters asset must be an object")
    if asset.get("schema_version") != CHAPTERS_SCHEMA_VERSION:
        raise VodSubtitlePublishError("chapters asset schema mismatch")
    video_id = str(asset.get("video_id", ""))
    if not VIDEO_ID_RE.fullmatch(video_id):
        raise VodSubtitlePublishError("invalid chapters video_id")
    if expected_video_id is not None and video_id != expected_video_id:
        raise VodSubtitlePublishError("chapters video_id mismatch")
    if "overview" not in asset or not isinstance(asset["overview"], str):
        raise VodSubtitlePublishError("invalid chapters overview")
    overview_i18n = asset.get("overview_i18n")
    if overview_i18n is not None:
        if not isinstance(overview_i18n, dict):
            raise VodSubtitlePublishError("invalid chapters overview_i18n")
        for lang, text in overview_i18n.items():
            if not isinstance(lang, str) or not lang.strip() or not isinstance(text, str):
                raise VodSubtitlePublishError("invalid chapters overview_i18n entry")
    search_tags = asset.get("search_tags")
    if search_tags is not None:
        if not isinstance(search_tags, dict):
            raise VodSubtitlePublishError("invalid chapters search_tags")
        for tag_key in SEARCH_TAG_KEYS:
            vals = search_tags.get(tag_key)
            if vals is not None:
                if not isinstance(vals, list) or not all(isinstance(x, str) and x.strip() for x in vals):
                    raise VodSubtitlePublishError(f"invalid chapters search_tags.{tag_key}")
    count = asset.get("chapter_count")
    chapters = asset.get("chapters")
    if type(count) is not int or count < 1 or not isinstance(chapters, list) or len(chapters) != count:
        raise VodSubtitlePublishError("chapters chapter_count mismatch")
    previous_start = -1
    for ch in chapters:
        if not isinstance(ch, dict):
            raise VodSubtitlePublishError("invalid chapters entry")
        ch_id = ch.get("id")
        start_cue_id = ch.get("start_cue_id")
        end_cue_id = ch.get("end_cue_id")
        start_ms = ch.get("start_ms")
        end_ms = ch.get("end_ms")
        if type(ch_id) is not int or ch_id < 0:
            raise VodSubtitlePublishError("invalid chapters id")
        if type(start_cue_id) is not int or type(end_cue_id) is not int or start_cue_id < 0 or end_cue_id < start_cue_id:
            raise VodSubtitlePublishError("invalid chapters cue range")
        if type(start_ms) is not int or type(end_ms) is not int or start_ms < 0 or end_ms <= start_ms or start_ms < previous_start:
            raise VodSubtitlePublishError("chapters timestamps are invalid or not ordered")
        title = ch.get("title")
        if not isinstance(title, str) or not title.strip():
            raise VodSubtitlePublishError("invalid chapters title")
        summary = ch.get("summary")
        if not isinstance(summary, str):
            raise VodSubtitlePublishError("invalid chapters summary")
        ch_i18n = ch.get("i18n")
        if ch_i18n is not None:
            if not isinstance(ch_i18n, dict):
                raise VodSubtitlePublishError("invalid chapters i18n")
            for lang, loc in ch_i18n.items():
                if not isinstance(lang, str) or not lang.strip() or not isinstance(loc, dict):
                    raise VodSubtitlePublishError("invalid chapters i18n entry")
                loc_title = loc.get("title")
                loc_summary = loc.get("summary")
                if not isinstance(loc_title, str) or not loc_title.strip():
                    raise VodSubtitlePublishError("invalid chapters i18n title")
                if not isinstance(loc_summary, str):
                    raise VodSubtitlePublishError("invalid chapters i18n summary")
        previous_start = start_ms
    return asset


def _flatten_search_tags(search_tags: object) -> list[str]:
    if not isinstance(search_tags, dict):
        return []
    out: list[str] = []
    seen: set[str] = set()
    for key in SEARCH_TAG_KEYS:
        vals = search_tags.get(key)
        if not isinstance(vals, list):
            continue
        for item in vals:
            s = str(item).strip()
            if not s:
                continue
            cf = s.casefold()
            if cf in seen:
                continue
            seen.add(cf)
            out.append(s)
    return out


def _chapters_search_index_payload(
    chapter_assets: list[dict[str, object]],
    receipts: dict[str, dict[str, object]],
    records: dict[str, tuple[str, dict[str, object]]],
) -> dict[str, object]:
    videos: list[dict[str, object]] = []
    total_chapters = 0
    for asset in chapter_assets:
        video_id = str(asset["video_id"])
        found = records.get(video_id)
        month = found[0] if found is not None else ""
        row = found[1] if found is not None else {}
        raw_date = str(row.get("actual_start") or row.get("published_at") or "")
        date_str = raw_date[:10] if len(raw_date) >= 10 else month
        cid = str(row.get("channel_id") or "")
        cname = str(row.get("channel_name") or row.get("channel_title") or "")
        title = str(row.get("title") or "")
        tags = _flatten_search_tags(asset.get("search_tags"))
        ch_list = [
            [int(ch["start_ms"]) // 1000, str(ch["title"]), str(ch["summary"])]
            for ch in asset["chapters"]
        ]
        total_chapters += len(ch_list)
        videos.append({
            "v": video_id,
            "d": date_str,
            "cid": cid,
            "c": cname,
            "t": title,
            "tags": tags,
            "ch": ch_list,
        })
    videos.sort(key=lambda item: (str(item["d"]), str(item["v"])), reverse=True)
    generated_at = max((str(r.get("staged_at") or "") for r in receipts.values()), default="1970-01-01T00:00:00Z") or "1970-01-01T00:00:00Z"
    return {
        "schema_version": 1,
        "generated_at": generated_at,
        "video_count": len(videos),
        "chapter_count": total_chapters,
        "videos": videos,
    }


def _validate_chapters_candidate(
    candidate_root: Path,
    receipts: dict[str, dict[str, object]],
    records: dict[str, tuple[str, dict[str, object]]],
) -> int:
    ch_root = candidate_root / "data/chapters"
    if not ch_root.exists():
        return 0
    videos_dir = candidate_root / CHAPTERS_VIDEOS_DIR
    if not videos_dir.is_dir():
        raise VodSubtitlePublishError("chapters videos directory missing")
    expected_rows: list[dict[str, object]] = []
    chapter_assets: list[dict[str, object]] = []
    for path in sorted(videos_dir.glob("*.json")):
        _raw, value = _read_json(path)
        asset = _validate_chapters_asset(value, expected_video_id=path.stem)
        video_id = str(asset["video_id"])
        if video_id not in receipts:
            raise VodSubtitlePublishError(f"chapters video_id has no published subtitle: {video_id}")
        expected_rows.append({"video_id": video_id, "chapter_count": asset["chapter_count"]})
        chapter_assets.append(asset)
    _idx_raw, idx_value = _read_json(candidate_root / CHAPTERS_INDEX_PATH)
    expected_index = {
        "schema_version": INDEX_SCHEMA_VERSION,
        "video_count": len(expected_rows),
        "videos": expected_rows,
    }
    if idx_value != expected_index:
        raise VodSubtitlePublishError("chapters index contract mismatch")
    _sidx_raw, sidx_value = _read_json(candidate_root / CHAPTERS_SEARCH_INDEX_PATH)
    expected_search_index = _chapters_search_index_payload(chapter_assets, receipts, records)
    if sidx_value != expected_search_index:
        raise VodSubtitlePublishError("chapters search index contract mismatch")
    return len(expected_rows)


def _receipt_payload(asset: dict[str, object], asset_sha256: str, staged_at: str) -> dict[str, object]:
    if not staged_at or "T" not in staged_at:
        raise VodSubtitlePublishError("staged_at must be an explicit timestamp")
    video_id = str(asset["video_id"])
    return {
        "schema_version": RECEIPT_SCHEMA_VERSION,
        "video_id": video_id,
        "asset_path": VIDEO_PATH.format(video_id=video_id),
        "asset_sha256": asset_sha256,
        "translation_artifact_id": asset["translation_artifact_id"],
        "source_transcript_id": asset["source_transcript_id"],
        "source_content_hash": asset["source_content_hash"],
        "staged_at": staged_at,
    }


def stage_receipt(asset_root: str | Path, receipts_root: str | Path, video_id: str, staged_at: str) -> dict[str, object]:
    if not VIDEO_ID_RE.fullmatch(video_id):
        raise VodSubtitlePublishError("invalid video_id")
    relative = VIDEO_PATH.format(video_id=video_id).lstrip("/")
    asset_path = Path(asset_root) / relative
    raw, value = _read_json(asset_path)
    asset = _validate_video_asset(value, expected_video_id=video_id)
    asset_sha256 = _sha(raw)
    receipt_path = Path(receipts_root) / video_id / f"{asset_sha256}.json"
    planned = _receipt_payload(asset, asset_sha256, staged_at)
    if receipt_path.exists():
        _existing_raw, existing_value = _read_json(receipt_path)
        existing = _validate_receipt(existing_value)
        immutable_keys = set(planned) - {"staged_at"}
        if any(existing[key] != planned[key] for key in immutable_keys):
            raise VodSubtitlePublishError(f"immutable receipt conflict: {video_id}")
        return {"video_id": video_id, "receipt_path": str(receipt_path), "created": False}
    _write_atomic(receipt_path, _canonical_json(planned))
    return {"video_id": video_id, "receipt_path": str(receipt_path), "created": True}


def _validate_receipt(value: object) -> dict[str, object]:
    if not isinstance(value, dict):
        raise VodSubtitlePublishError("receipt must be an object")
    fields = {
        "schema_version", "video_id", "asset_path", "asset_sha256",
        "translation_artifact_id", "source_transcript_id", "source_content_hash", "staged_at",
    }
    if set(value) != fields or value["schema_version"] != RECEIPT_SCHEMA_VERSION:
        raise VodSubtitlePublishError("receipt contract mismatch")
    video_id = str(value["video_id"])
    if not VIDEO_ID_RE.fullmatch(video_id):
        raise VodSubtitlePublishError("invalid receipt video_id")
    if value["asset_path"] != VIDEO_PATH.format(video_id=video_id):
        raise VodSubtitlePublishError("receipt asset_path mismatch")
    for key in ("asset_sha256", "translation_artifact_id", "source_content_hash"):
        if not HEX64_RE.fullmatch(str(value[key])):
            raise VodSubtitlePublishError(f"invalid receipt {key}")
    if not str(value["source_transcript_id"]) or not str(value["staged_at"]):
        raise VodSubtitlePublishError("receipt identity incomplete")
    return value


def load_receipts(receipts_root: str | Path) -> dict[str, dict[str, object]]:
    root = Path(receipts_root)
    paths = sorted(root.glob("*/*.json"))
    if not paths:
        raise VodSubtitlePublishError("no immutable publish receipts found")
    receipts: dict[str, dict[str, object]] = {}
    for path in paths:
        raw, value = _read_json(path)
        receipt = _validate_receipt(value)
        if raw != _canonical_json(receipt):
            raise VodSubtitlePublishError(f"receipt is not canonical: {path.name}")
        video_id = str(receipt["video_id"])
        asset_sha256 = str(receipt["asset_sha256"])
        if path.parent.parent != root or path.parent.name != video_id or path.name != f"{asset_sha256}.json":
            raise VodSubtitlePublishError("receipt path/identity conflict")
        if video_id in receipts:
            raise VodSubtitlePublishError(f"multiple immutable publish receipts for video require explicit supersession: {video_id}")
        receipts[video_id] = receipt
    return receipts


def _safe_catalog_path(root: Path, raw_path: str) -> Path:
    relative = raw_path.lstrip("/")
    pure = PurePosixPath(relative)
    if pure.is_absolute() or ".." in pure.parts or not relative.startswith("youtube/v1/"):
        raise VodSubtitlePublishError("catalog manifest path escapes youtube/v1")
    return root / relative


def catalog_video_records(catalog_root: str | Path, manifest_path: str = DEFAULT_CATALOG_MANIFEST) -> dict[str, tuple[str, dict[str, object]]]:
    root = Path(catalog_root)
    manifest_file = _safe_catalog_path(root, "/" + manifest_path.lstrip("/"))
    _raw, value = _read_json(manifest_file)
    if not isinstance(value, dict) or value.get("schema_version") != 1 or not isinstance(value.get("months"), list):
        raise VodSubtitlePublishError("existing VOD catalog manifest contract mismatch")
    result: dict[str, tuple[str, dict[str, object]]] = {}
    for entry in value["months"]:
        if not isinstance(entry, dict):
            raise VodSubtitlePublishError("invalid VOD catalog month entry")
        month = str(entry.get("month", ""))
        path = str(entry.get("path", ""))
        if not MONTH_RE.fullmatch(month) or not path:
            raise VodSubtitlePublishError("invalid VOD catalog month identity")
        _month_raw, month_value = _read_json(_safe_catalog_path(root, path))
        if not isinstance(month_value, dict) or month_value.get("schema_version") != 1:
            raise VodSubtitlePublishError("VOD catalog month contract mismatch")
        if month_value.get("month") not in (None, month):
            raise VodSubtitlePublishError("VOD catalog month mismatch")
        videos = month_value.get("videos")
        if not isinstance(videos, list):
            raise VodSubtitlePublishError("VOD catalog month videos missing")
        for row in videos:
            if not isinstance(row, dict):
                continue
            video_id = str(row.get("video_id", ""))
            if not VIDEO_ID_RE.fullmatch(video_id):
                continue
            previous = result.get(video_id)
            if previous is not None and previous[0] != month:
                raise VodSubtitlePublishError(f"video appears in multiple VOD catalog months: {video_id}")
            result[video_id] = (month, row)
    return result


def catalog_video_months(catalog_root: str | Path, manifest_path: str = DEFAULT_CATALOG_MANIFEST) -> dict[str, str]:
    return {video_id: month for video_id, (month, _row) in catalog_video_records(catalog_root, manifest_path).items()}


def _tree_digest(root: Path) -> str:
    digest = hashlib.sha256()
    for path in sorted(p for p in root.rglob("*") if p.is_file()):
        relative = path.relative_to(root).as_posix().encode()
        digest.update(relative + b"\0" + path.read_bytes() + b"\0")
    return digest.hexdigest()


def _index_entry(receipt: dict[str, object]) -> dict[str, object]:
    return {"video_id": receipt["video_id"], "staged_at": receipt["staged_at"]}


def _catalog_entry(receipt: dict[str, object], month: str, row: dict[str, object]) -> dict[str, object]:
    entry: dict[str, object] = {
        "video_id": receipt["video_id"],
        "staged_at": receipt["staged_at"],
        "month": month,
    }
    for key in CATALOG_ROW_FIELDS:
        if key in row and row[key] is not None:
            entry[key] = row[key]
    return entry


def _catalog_entries_payload(
    receipts: dict[str, dict[str, object]],
    records: dict[str, tuple[str, dict[str, object]]],
) -> dict[str, object]:
    rows: list[dict[str, object]] = []
    for video_id in sorted(receipts):
        found = records.get(video_id)
        if found is None:
            continue
        month, row = found
        rows.append(_catalog_entry(receipts[video_id], month, row))
    rows.sort(
        key=lambda item: (
            str(item.get("actual_start") or item.get("scheduled_start") or item.get("published_at") or ""),
            str(item["video_id"]),
        ),
        reverse=True,
    )
    return {
        "schema_version": INDEX_SCHEMA_VERSION,
        "video_count": len(rows),
        "videos": rows,
    }


def _validate_indexes(
    candidate_root: Path,
    receipts: dict[str, dict[str, object]],
    records: dict[str, tuple[str, dict[str, object]]],
) -> None:
    _raw, global_value = _read_json(candidate_root / GLOBAL_INDEX_PATH)
    if not isinstance(global_value, dict) or set(global_value) != {"schema_version", "video_count", "videos"}:
        raise VodSubtitlePublishError("global index contract mismatch")
    if global_value["schema_version"] != INDEX_SCHEMA_VERSION or global_value["video_count"] != len(receipts):
        raise VodSubtitlePublishError("global index count mismatch")
    expected_global = [_index_entry(receipts[key]) for key in sorted(receipts)]
    if global_value["videos"] != expected_global:
        raise VodSubtitlePublishError("global index is not derived from receipts")

    _cat_raw, catalog_value = _read_json(candidate_root / CATALOG_INDEX_PATH)
    expected_catalog = _catalog_entries_payload(receipts, records)
    if catalog_value != expected_catalog:
        raise VodSubtitlePublishError("catalog index content mismatch")

    grouped: dict[str, list[dict[str, object]]] = {}
    for video_id in sorted(receipts):
        found = records.get(video_id)
        if found is None:
            continue
        month = found[0]
        grouped.setdefault(month, []).append(_index_entry(receipts[video_id]))
    month_dir = candidate_root / MONTH_INDEX_DIR
    actual = sorted(p.name for p in month_dir.glob("*.json")) if month_dir.exists() else []
    expected = [f"{month}.json" for month in sorted(grouped)]
    if actual != expected:
        raise VodSubtitlePublishError("by-VOD-month index set mismatch")
    for month, rows in grouped.items():
        _raw, value = _read_json(month_dir / f"{month}.json")
        if not isinstance(value, dict) or set(value) != {"schema_version", "month", "video_count", "videos"}:
            raise VodSubtitlePublishError("by-VOD-month index contract mismatch")
        if value != {"schema_version": 1, "month": month, "video_count": len(rows), "videos": rows}:
            raise VodSubtitlePublishError("by-VOD-month index content mismatch")


def validate_candidate(candidate_root: str | Path, receipts_root: str | Path, catalog_root: str | Path, *, catalog_manifest: str = DEFAULT_CATALOG_MANIFEST) -> dict[str, object]:
    root = Path(candidate_root)
    receipts = load_receipts(receipts_root)
    records = catalog_video_records(catalog_root, catalog_manifest)
    if any((root / "data/subtitles/manifests").glob("[0-9][0-9][0-9][0-9]-[0-9][0-9].json")):
        raise VodSubtitlePublishError("old manifests/<YYYY-MM>.json contract is forbidden")
    if (root / "data/subtitles/receipts").exists() or (root / "data/watchalong").exists():
        raise VodSubtitlePublishError("private receipts/Watchalong content exposed in public candidate")
    for video_id, receipt in receipts.items():
        asset_path = root / str(receipt["asset_path"]).lstrip("/")
        raw, value = _read_json(asset_path)
        asset = _validate_video_asset(value, expected_video_id=video_id)
        if _sha(raw) != receipt["asset_sha256"]:
            raise VodSubtitlePublishError(f"candidate asset hash mismatch: {video_id}")
        for key in ("translation_artifact_id", "source_transcript_id", "source_content_hash"):
            if asset[key] != receipt[key]:
                raise VodSubtitlePublishError(f"candidate asset receipt mismatch: {video_id}")
    actual_assets = sorted(p.name for p in (root / "data/subtitles/videos").glob("*.json"))
    expected_assets = [f"{video_id}.json" for video_id in sorted(receipts)]
    if actual_assets != expected_assets:
        raise VodSubtitlePublishError("candidate video asset set does not match receipts")
    _validate_indexes(root, receipts, records)
    member_chats_count = _validate_member_chats_candidate(root, receipts, records)
    chapters_count = _validate_chapters_candidate(root, receipts, records)
    pending = sorted(video_id for video_id in receipts if video_id not in records)
    return {
        "video_count": len(receipts),
        "catalog_mapped_video_count": len(receipts) - len(pending),
        "pending_catalog_mapping_count": len(pending),
        "pending_catalog_mapping_video_ids": pending,
        "member_chats_video_count": member_chats_count,
        "chapters_video_count": chapters_count,
        "tree_sha256": _tree_digest(root),
    }


def build_candidate(asset_root: str | Path, receipts_root: str | Path, catalog_root: str | Path, candidate_root: str | Path, *, catalog_manifest: str = DEFAULT_CATALOG_MANIFEST) -> dict[str, object]:
    receipts = load_receipts(receipts_root)
    records = catalog_video_records(catalog_root, catalog_manifest)

    destination = Path(candidate_root)
    destination.parent.mkdir(parents=True, exist_ok=True)
    temp: Path | None = Path(tempfile.mkdtemp(prefix=destination.name + ".", dir=destination.parent))
    try:
        shell_headers = Path(__file__).resolve().parent / "vod-subtitles-static/_headers"
        if shell_headers.is_file():
            shutil.copy2(shell_headers, temp / "_headers")
        videos_dir = temp / "data/subtitles/videos"
        videos_dir.mkdir(parents=True, exist_ok=True)
        for video_id, receipt in receipts.items():
            source = Path(asset_root) / str(receipt["asset_path"]).lstrip("/")
            raw, value = _read_json(source)
            asset = _validate_video_asset(value, expected_video_id=video_id)
            if _sha(raw) != receipt["asset_sha256"]:
                raise VodSubtitlePublishError(f"staged asset hash mismatch: {video_id}")
            for key in ("translation_artifact_id", "source_transcript_id", "source_content_hash"):
                if asset[key] != receipt[key]:
                    raise VodSubtitlePublishError(f"staged asset receipt mismatch: {video_id}")
            (videos_dir / f"{video_id}.json").write_bytes(raw)

        global_index = {
            "schema_version": 1,
            "video_count": len(receipts),
            "videos": [_index_entry(receipts[key]) for key in sorted(receipts)],
        }
        (temp / GLOBAL_INDEX_PATH).parent.mkdir(parents=True, exist_ok=True)
        (temp / GLOBAL_INDEX_PATH).write_bytes(_canonical_json(global_index))

        catalog_index = _catalog_entries_payload(receipts, records)
        (temp / CATALOG_INDEX_PATH).write_bytes(_canonical_json(catalog_index))

        grouped: dict[str, list[dict[str, object]]] = {}
        for video_id in sorted(receipts):
            found = records.get(video_id)
            if found is None:
                continue
            month = found[0]
            grouped.setdefault(month, []).append(_index_entry(receipts[video_id]))
        month_dir = temp / MONTH_INDEX_DIR
        month_dir.mkdir(parents=True, exist_ok=True)
        for month, rows in sorted(grouped.items()):
            payload = {"schema_version": 1, "month": month, "video_count": len(rows), "videos": rows}
            (month_dir / f"{month}.json").write_bytes(_canonical_json(payload))

        staged_mc_dir = Path(asset_root) / MEMBER_CHATS_VIDEOS_DIR
        if staged_mc_dir.is_dir():
            mc_files = sorted(staged_mc_dir.glob("*.json"))
            if mc_files:
                mc_dest = temp / MEMBER_CHATS_VIDEOS_DIR
                mc_dest.mkdir(parents=True, exist_ok=True)
                mc_rows: list[dict[str, object]] = []
                mc_assets: list[dict[str, object]] = []
                for mc_path in mc_files:
                    mc_raw, mc_value = _read_json(mc_path)
                    mc_asset = _validate_member_chats_asset(mc_value, expected_video_id=mc_path.stem)
                    (mc_dest / mc_path.name).write_bytes(mc_raw)
                    mc_rows.append({"video_id": str(mc_asset["video_id"]), "message_count": mc_asset["message_count"]})
                    mc_assets.append(mc_asset)
                mc_index = {
                    "schema_version": INDEX_SCHEMA_VERSION,
                    "video_count": len(mc_rows),
                    "videos": mc_rows,
                }
                (temp / MEMBER_CHATS_INDEX_PATH).write_bytes(_canonical_json(mc_index))
                mc_feed = _member_chats_feed_payload(mc_assets, receipts, records)
                (temp / MEMBER_CHATS_FEED_PATH).write_bytes(_canonical_json(mc_feed))

        staged_ch_dir = Path(asset_root) / CHAPTERS_VIDEOS_DIR
        if staged_ch_dir.is_dir():
            ch_files = [p for p in sorted(staged_ch_dir.glob("*.json")) if p.stem in receipts]
            if ch_files:
                ch_dest = temp / CHAPTERS_VIDEOS_DIR
                ch_dest.mkdir(parents=True, exist_ok=True)
                ch_rows: list[dict[str, object]] = []
                ch_assets: list[dict[str, object]] = []
                for ch_path in ch_files:
                    ch_raw, ch_value = _read_json(ch_path)
                    ch_asset = _validate_chapters_asset(ch_value, expected_video_id=ch_path.stem)
                    (ch_dest / ch_path.name).write_bytes(ch_raw)
                    ch_rows.append({"video_id": str(ch_asset["video_id"]), "chapter_count": ch_asset["chapter_count"]})
                    ch_assets.append(ch_asset)
                ch_index = {
                    "schema_version": INDEX_SCHEMA_VERSION,
                    "video_count": len(ch_rows),
                    "videos": ch_rows,
                }
                (temp / CHAPTERS_INDEX_PATH).write_bytes(_canonical_json(ch_index))
                ch_search_index = _chapters_search_index_payload(ch_assets, receipts, records)
                (temp / CHAPTERS_SEARCH_INDEX_PATH).write_bytes(_canonical_json(ch_search_index))

        checked = validate_candidate(temp, receipts_root, catalog_root, catalog_manifest=catalog_manifest)
        if destination.exists() and _tree_digest(destination) == checked["tree_sha256"]:
            return {**checked, "candidate_root": str(destination), "changed": False}
        if destination.exists():
            shutil.rmtree(destination)
        temp.replace(destination)
        temp = None
        return {**checked, "candidate_root": str(destination), "changed": True}
    finally:
        if temp is not None and temp.exists():
            shutil.rmtree(temp)


def _main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)

    receipt = sub.add_parser("receipt")
    receipt.add_argument("--asset-root", required=True)
    receipt.add_argument("--receipts-root", required=True)
    receipt.add_argument("--video-id", required=True)
    receipt.add_argument("--staged-at", required=True)

    for name in ("build", "validate"):
        command = sub.add_parser(name)
        command.add_argument("--receipts-root", required=True)
        command.add_argument("--catalog-root", required=True)
        command.add_argument("--catalog-manifest", default=DEFAULT_CATALOG_MANIFEST)
        command.add_argument("--candidate-root", required=True)
        if name == "build":
            command.add_argument("--asset-root", required=True)

    args = parser.parse_args(list(argv) if argv is not None else None)
    try:
        if args.command == "receipt":
            result = stage_receipt(args.asset_root, args.receipts_root, args.video_id, args.staged_at)
        elif args.command == "build":
            result = build_candidate(args.asset_root, args.receipts_root, args.catalog_root, args.candidate_root, catalog_manifest=args.catalog_manifest)
        else:
            result = validate_candidate(args.candidate_root, args.receipts_root, args.catalog_root, catalog_manifest=args.catalog_manifest)
    except (OSError, VodSubtitlePublishError) as exc:
        parser.exit(1, f"VOD subtitle publisher failed: {exc}\n")
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(_main())
