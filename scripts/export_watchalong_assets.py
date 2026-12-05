#!/usr/bin/env python3
"""Export the approved 8501 Watchalong records as static Public assets.

The exporter is deliberately read-only with respect to the private source.  It
validates every pinned identity before writing browser-facing JSON and never
imports a provider client or opens a network connection.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import sys
from typing import Any


SCHEMA = "holoviewer-watchalong-event-v1"
MANIFEST_SCHEMA = "holoviewer-watchalong-manifest-v1"
APPROVED_SYNC_SCHEMA = "holoviewer-watchalong-approved-sync-v1"
APPROVED_SYNC_SELECTIONS_SCHEMA = "holoviewer-watchalong-approved-sync-selections-v1"

SESSIONS: tuple[dict[str, Any], ...] = (
    {
        "master": "eFYByyw5AJc",
        "day": "2026-10-01",
        "title": "【初見】『無職転生~異世界行ったら本気だす~』同時視聴【ホロライブ/兎田ぺこら】",
        "transcript_id": "5b5424cd70f9cc99561e768222fe501b746d7f0572765eba5b958f02583d298d",
        "transcript_hash": "f67ce6dd021ed9bddd9af2fcadddddab029dbafdb9d3763e4abeb71d8aded456",
        "cue_count": 1568,
        "translation_kind": "corpus-artifact",
        "translation_id": "db98d96002931734b6336c01732b6d981fbee3ed71a5304352c37f7ec4a92168",
        "translation_rel": "data/watchalong/transcripts/youtube/eFYByyw5AJc/translations/db98d96002931734b6336c01732b6d981fbee3ed71a5304352c37f7ec4a92168.json",
        "translation_quality": "quality-v2-complete",
    },
    {
        "master": "U2o13h1Oib4",
        "day": "2026-10-08",
        "title": "#2【初見】『無職転生~異世界行ったら本気だす~』同時視聴【ホロライブ/兎田ぺこら】",
        "transcript_id": "834768fb940b919369e2dc666e29f718dca12323f11e23de3670197e77de4323",
        "transcript_hash": "747b93b56889947242869a3b049c89560dc1e2f9028e9e255c8167c01ae72023",
        "cue_count": 1438,
        "translation_kind": "corpus-artifact",
        "translation_id": "e99ab40eac7c633a8d658854ef6e506e2f2d48ca9dcddd808b73c059bc29574b",
        "translation_rel": "data/watchalong/transcripts/youtube/U2o13h1Oib4/translations/e99ab40eac7c633a8d658854ef6e506e2f2d48ca9dcddd808b73c059bc29574b.json",
        "translation_quality": "quality-v2-complete",
    },
    {
        "master": "8pF4qHcshDc",
        "day": "2026-10-15",
        "title": "#3【初見】『無職転生~異世界行ったら本気だす~』同時視聴【ホロライブ/兎田ぺこら】",
        "transcript_id": "b6d2a1b14817e07fb4fca4d21ca2911392c652e23ee8235b116432af32205cd2",
        "transcript_hash": "c7a36360c63c0fb9122bbb12a9684f90cf018682dfd0df89771e8c859ce049d0",
        "cue_count": 1461,
        "translation_kind": "corpus-artifact",
        "translation_id": "5084c85ae7ab6ff37a9e586252f8efc365be85bf723c5fb5d6a3ddb3b01a112f",
        "translation_rel": "data/watchalong/transcripts/youtube/8pF4qHcshDc/translations/5084c85ae7ab6ff37a9e586252f8efc365be85bf723c5fb5d6a3ddb3b01a112f.json",
        "translation_quality": "quality-v2-complete",
    },
    {
        "master": "t8q3XEmK0aM",
        "day": "2026-10-22",
        "title": "#4【初見】『無職転生~異世界行ったら本気だす~』同時視聴【ホロライブ/兎田ぺこら】",
        "transcript_id": "178aae1474d868fb3800c451eb75ce29de0b26dd8d7f32bf66a62c99f59b108a",
        "transcript_hash": "c71004b6d0d4b888b841f97862d5e0856035c7c09fe039ac4c0844109c72f06d",
        "cue_count": 1367,
        "translation_kind": "corpus-artifact",
        "translation_id": "a9376309a49b753a1d57326b818d9ec13e12ab3caaf57aaf3d63b4005676b2c6",
        "translation_rel": "data/watchalong/transcripts/youtube/t8q3XEmK0aM/translations/a9376309a49b753a1d57326b818d9ec13e12ab3caaf57aaf3d63b4005676b2c6.json",
        "translation_quality": "quality-v2-complete",
    },
    {
        "master": "jqJb0qnueDo",
        "day": "2026-10-29",
        "title": "#1【初見】『無職転生 Ⅱ ~異世界行ったら本気だす~』2期 同時視聴【ホロライブ/兎田ぺこら】",
        "transcript_id": "800774361d14746957549eb2d885fe1eee6f40b15e467307b6f0aea852be25dd",
        "transcript_hash": "d4321ddc1bcac20aa8c6bc04759c8ca461ffc0ac05dbee26ea88496365e0dae6",
        "cue_count": 449,
        "translation_kind": "corpus-artifact",
        "translation_id": "141898ea22cd37595160c64d3899f8202916e1126f066c5193b8dd0681e7b6c5",
        "translation_rel": "data/watchalong/transcripts/youtube/jqJb0qnueDo/translations/141898ea22cd37595160c64d3899f8202916e1126f066c5193b8dd0681e7b6c5.json",
        "translation_quality": "quality-v2-complete",
    },
    {
        "master": "x7bMoyNWaEE",
        "day": "2026-10-29",
        "title": "#1【初見】『無職転生 Ⅱ ~異世界行ったら本気だす~』2期 同時視聴【ホロライブ/兎田ぺこら】",
        "transcript_id": "8bef48719c6fdeb9fda78bed0a56f58a6dc4fd7d144c40f1fea010d758488e17",
        "transcript_hash": "450573590110d9563829c85cc04fa0b488c71c5ee2969c48982f293fbad1c2dd",
        "cue_count": 888,
        "translation_kind": "corpus-artifact",
        "translation_id": "9868c1c078edecd96e487fd914fb8e7842de38838dc2000ebee8e16f13741360",
        "translation_rel": "data/watchalong/transcripts/youtube/x7bMoyNWaEE/translations/9868c1c078edecd96e487fd914fb8e7842de38838dc2000ebee8e16f13741360.json",
        "translation_quality": "quality-v2-complete",
    },
    {
        "master": "ZpGtQNsS0Fs",
        "day": "2026-11-05",
        "title": "#2【初見】『無職転生Ⅱ ~異世界行ったら本気だす~』2期 同時視聴【ホロライブ/兎田ぺこら】",
        "transcript_id": "c83b81b9dfca711f33c66a759f6540ed2f1c3fa712cd577124fcb5a4d5645302",
        "transcript_hash": "b0870029ba6bb3a3e530da62462e524580b445e55a5aae65b213ac5fc3a5c2b7",
        "cue_count": 1299,
        "translation_kind": "corpus-artifact",
        "translation_id": "1c81208b3010cabcdbeff6b570b30138a1e62409de3f3959dd0a3f7974b2cf1c",
        "translation_rel": "data/watchalong/transcripts/youtube/ZpGtQNsS0Fs/translations/1c81208b3010cabcdbeff6b570b30138a1e62409de3f3959dd0a3f7974b2cf1c.json",
        "translation_quality": "gemini-web-manual-complete",
    },
    {
        "master": "hRrLTHudlN8",
        "day": "2026-11-12",
        "title": "#3【初見】『無職転生 Ⅱ ~異世界行ったら本気だす~』2期 同時視聴【ホロライブ/兎田ぺこら】",
        "transcript_id": "1b1786fff795322e8e72f64f3a5e7ee6ca4f39ef7bef5a0057125a114bf39b67",
        "transcript_hash": "5749e3985a1ce78ef0ffbdebece06282c30ad4fd40076d1e6f313ddf9fc29976",
        "cue_count": 1046,
        "translation_kind": "corpus-artifact",
        "translation_id": "dbb4d4d53a25fc225c9286becc645ea539f3dde0c54359766f7397d848b9f3d5",
        "translation_rel": "data/watchalong/transcripts/youtube/hRrLTHudlN8/translations/dbb4d4d53a25fc225c9286becc645ea539f3dde0c54359766f7397d848b9f3d5.json",
        "translation_quality": "gemini-web-manual-complete",
    },
    {
        "master": "xQb9WBYcunk",
        "day": "2026-11-26",
        "title": "#4【初見】『無職転生 Ⅱ ~異世界行ったら本気だす~』2期 同時視聴【ホロライブ/兎田ぺこら】",
        "transcript_base_rel": "transcript_corpus/youtube/xQb9WBYcunk/transcripts/1d81e3798234c7d652a68d7fc9649a41e560289f034d250e68df708cc60d9656",
        "transcript_id": "1d81e3798234c7d652a68d7fc9649a41e560289f034d250e68df708cc60d9656",
        "transcript_hash": "7ad761985161c4faa5fc5f8f65b50892cb45f320230b0ed94db77d8cbbde5cff",
        "cue_count": 1351,
        "translation_kind": "corpus-artifact",
        "translation_id": "a9ee2fd3b2684f49f1444af04cd45a6de63b8abd28f9b305584a7ccd1eb7b501",
        "translation_rel": "transcript_corpus/youtube/xQb9WBYcunk/translations/a9ee2fd3b2684f49f1444af04cd45a6de63b8abd28f9b305584a7ccd1eb7b501.json",
        "translation_quality": "gemini-web-owner-complete",
        "public_episode_start": 15,
        "pending_confirmation_count": 29,
    },
    {
        "master": "lZxkWmkIE3s",
        "day": "2026-12-03",
        "title": "#5【初見】『無職転生 Ⅱ ~異世界行ったら本気だす~』2期 同時視聴【ホロライブ/兎田ぺこら】",
        "transcript_base_rel": "transcript_corpus/youtube/lZxkWmkIE3s/transcripts/8f01b95bb03092302d970b4e16fd070b6955f13e0853703414c2c167f9e7d856",
        "transcript_id": "8f01b95bb03092302d970b4e16fd070b6955f13e0853703414c2c167f9e7d856",
        "transcript_hash": "7c65daa08585a1802f12f3ce4d0df1c4a0118fe40739307b779d6f4be7ed7ee9",
        "cue_count": 1611,
        "translation_kind": "corpus-artifact",
        "translation_id": "6d045285a3a5bfb366856c28661c3fa0ef33dd594ba3a8d5bd2284b20679c9bb",
        "translation_rel": "transcript_corpus/youtube/lZxkWmkIE3s/translations/6d045285a3a5bfb366856c28661c3fa0ef33dd594ba3a8d5bd2284b20679c9bb.json",
        "translation_quality": "antigravity-owner-complete",
        "public_episode_start": 20,
        "segment_labels": [
            "第 20 集", "第 21 集", "第 22 集", "第 23 集", "第 24 集", "第三季 PV1",
        ],
        "pending_confirmation_count": 0,
    },
)


def canonical_bytes(payload: Any) -> bytes:
    return (json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode()


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def load_approved_sync(approved_root: Path, master: str) -> dict[str, Any]:
    selections = read_json(approved_root / "selections.json")
    if not isinstance(selections, dict) or selections.get("schema_version") != APPROVED_SYNC_SELECTIONS_SCHEMA:
        raise ValueError("approved sync selections schema mismatch")
    selected = selections.get("selections")
    if not isinstance(selected, dict) or master not in selected:
        raise ValueError(f"{master} has no selected approved sync")
    relative = selected[master]
    if not isinstance(relative, str) or not relative.startswith("versions/") or ".." in Path(relative).parts:
        raise ValueError(f"{master} approved sync selection path is invalid")
    artifact = read_json(approved_root / relative)
    if not isinstance(artifact, dict) or artifact.get("schema_version") != APPROVED_SYNC_SCHEMA:
        raise ValueError(f"{master} approved sync artifact is malformed")
    identity = artifact.get("approved_sync_id")
    identity_payload = {key: value for key, value in artifact.items() if key != "approved_sync_id"}
    if not isinstance(identity, str) or sha256(canonical_bytes(identity_payload)) != identity:
        raise ValueError(f"{master} approved sync identity mismatch")
    if artifact.get("master_video_id") != master:
        raise ValueError(f"{master} approved sync master mismatch")
    approval_version = artifact.get("approval_version")
    if not isinstance(approval_version, int) or approval_version < 1:
        raise ValueError(f"{master} approved sync approval_version is invalid")
    sources = artifact.get("source_video_ids")
    host_starts = artifact.get("host_start_ms")
    source_starts = artifact.get("source_start_ms")
    if not isinstance(sources, list) or not isinstance(host_starts, list) or not isinstance(source_starts, list):
        raise ValueError(f"{master} approved sync lists are missing")
    if not sources or len(sources) != len(host_starts) or len(sources) != len(source_starts):
        raise ValueError(f"{master} approved source/start cardinality mismatch")
    if len(set(sources)) != len(sources):
        raise ValueError(f"{master} approved sources are not unique")
    if any(not isinstance(value, int) or value < 0 for value in host_starts + source_starts):
        raise ValueError(f"{master} approved sync timing is invalid")
    if host_starts != sorted(host_starts) or len(set(host_starts)) != len(host_starts):
        raise ValueError(f"{master} approved host starts are not strictly increasing")
    artifact["_relative_path"] = relative
    return artifact


def transcript_paths(source_root: Path, session: dict[str, Any]) -> tuple[Path, Path]:
    configured = session.get("transcript_base_rel")
    base = (
        source_root / str(configured)
        if configured
        else source_root / "data/watchalong/transcripts/youtube" / session["master"] / "transcripts" / session["transcript_id"]
    )
    return base / "metadata.json", base / "segments.json"


def validate_segments(session: dict[str, Any], metadata: dict[str, Any], rows: list[dict[str, Any]]) -> None:
    expected = {
        "video_id": session["master"],
        "transcript_id": session["transcript_id"],
        "content_hash": session["transcript_hash"],
        "segment_count": session["cue_count"],
    }
    for key, value in expected.items():
        if metadata.get(key) != value:
            raise ValueError(f"{session['master']} transcript {key} mismatch")
    if len(rows) != session["cue_count"]:
        raise ValueError(f"{session['master']} cue count mismatch")
    cue_ids: set[str] = set()
    last_start = -1
    for index, row in enumerate(rows):
        cue_id = str(row.get("segment_id", ""))
        start, end = row.get("start_ms"), row.get("end_ms")
        if not cue_id or cue_id in cue_ids:
            raise ValueError(f"{session['master']} invalid cue id at {index}")
        if not isinstance(start, int) or not isinstance(end, int) or start < last_start or end <= start:
            raise ValueError(f"{session['master']} invalid cue timing at {index}")
        if not str(row.get("source_text", "")).strip():
            raise ValueError(f"{session['master']} empty source cue at {index}")
        cue_ids.add(cue_id)
        last_start = start


def checkpoint_identity(rows: list[dict[str, Any]]) -> str:
    payload = {
        "source": [[row["start_ms"], row["end_ms"], row["source_text"], "manual-paste"] for row in rows],
        "provider": "gemini:gemini-3.5-flash-lite",
        "target_language": "zh-TW",
        "max_segments": 20,
        "max_chars": 2000,
    }
    return sha256(json.dumps(payload, ensure_ascii=False, sort_keys=True).encode())


def load_translations(source_root: Path, session: dict[str, Any], rows: list[dict[str, Any]]) -> list[str]:
    artifact = read_json(source_root / session["translation_rel"])
    if session["translation_kind"] == "resumable-checkpoint":
        if checkpoint_identity(rows) != session["translation_id"] or artifact.get("identity") != session["translation_id"]:
            raise ValueError(f"{session['master']} checkpoint identity mismatch")
        batches = artifact.get("batches")
        if artifact.get("status") != "ready" or not isinstance(batches, list):
            raise ValueError(f"{session['master']} checkpoint is not ready")
        translations: list[str] = []
        cursor = 0
        for batch in batches:
            values = batch.get("translations")
            if batch.get("status") != "ready" or batch.get("start") != cursor or batch.get("end") != cursor + len(values or []):
                raise ValueError(f"{session['master']} checkpoint coverage gap")
            translations.extend(values)
            cursor = int(batch["end"])
    else:
        identity = artifact.get("identity") or {}
        if artifact.get("artifact_id") != session["translation_id"]:
            raise ValueError(f"{session['master']} translation artifact mismatch")
        if identity.get("transcript_hash") != session["transcript_hash"]:
            raise ValueError(f"{session['master']} translation fingerprint mismatch")
        translations = artifact.get("translations")
    if not isinstance(translations, list) or len(translations) != len(rows):
        raise ValueError(f"{session['master']} translation coverage mismatch")
    if any(not isinstance(value, str) or not value.strip() for value in translations):
        raise ValueError(f"{session['master']} contains an empty translation")
    return [value.strip() for value in translations]


def build_event(source_root: Path, session: dict[str, Any], approved: dict[str, Any]) -> dict[str, Any]:
    metadata_path, segments_path = transcript_paths(source_root, session)
    metadata, rows = read_json(metadata_path), read_json(segments_path)
    if not isinstance(metadata, dict) or not isinstance(rows, list):
        raise ValueError(f"{session['master']} malformed transcript files")
    validate_segments(session, metadata, rows)
    translations = load_translations(source_root, session, rows)
    if approved.get("transcript_id") != session["transcript_id"]:
        raise ValueError(f"{session['master']} approved sync transcript id mismatch")
    if approved.get("transcript_hash") != session["transcript_hash"]:
        raise ValueError(f"{session['master']} approved sync transcript hash mismatch")
    playlist_id = str(approved.get("playlist_id", "")).strip()
    playlist_start = approved.get("playlist_start_index")
    status = str(approved.get("status", ""))
    note = str(approved.get("note", "")).strip()
    if not playlist_id or not isinstance(playlist_start, int) or playlist_start < 1:
        raise ValueError(f"{session['master']} approved playlist identity is invalid")
    if status not in {"PRESENT", "REPAIRED"}:
        raise ValueError(f"{session['master']} approved sync status is invalid")
    sources = approved["source_video_ids"]
    host_starts = approved["host_start_ms"]
    source_starts = approved["source_start_ms"]
    segment_labels = session.get("segment_labels")
    if segment_labels is not None and (
        not isinstance(segment_labels, list)
        or len(segment_labels) != len(sources)
        or any(not isinstance(value, str) or not value.strip() for value in segment_labels)
    ):
        raise ValueError(f"{session['master']} segment label cardinality mismatch")

    subtitles = [
        {
            "cue_id": row["segment_id"],
            "start_ms": row["start_ms"],
            "end_ms": row["end_ms"],
            "start_seconds": row["start_ms"] / 1000,
            "end_seconds": row["end_ms"] / 1000,
            "original": row["source_text"],
            "translation": translations[index],
        }
        for index, row in enumerate(rows)
    ]
    sync_payload = [
        {
            "segment_id": f"episode-{index + 1:02d}",
            "label": (
                segment_labels[index]
                if segment_labels is not None
                else f"第 {session.get('public_episode_start', playlist_start) + index} 集"
            ),
            "host_start_ms": host_start,
            "host_start_seconds": host_start / 1000,
            "source_start_ms": source_start,
            "source_start_seconds": 0 if source_start == 0 else source_start / 1000,
            "source_video_id": source,
        }
        for index, (source, host_start, source_start) in enumerate(
            zip(sources, host_starts, source_starts, strict=True)
        )
    ]
    return {
        "schema_version": SCHEMA,
        "event_id": session["master"],
        "session_day": session["day"],
        "title": session["title"],
        "master_video_id": session["master"],
        "playlist_id": playlist_id,
        "playlist_start_index": playlist_start,
        **(
            {"public_episode_start": session["public_episode_start"]}
            if "public_episode_start" in session
            else {}
        ),
        "source_video_ids": list(sources),
        "subtitle_timeline": "host",
        "segments": sync_payload,
        "subtitles": subtitles,
        "artifacts": {
            "transcript": {
                "transcript_id": session["transcript_id"],
                "content_hash": session["transcript_hash"],
                "cue_count": session["cue_count"],
                "source": f"TranscriptCorpus/youtube/{session['master']}/{session['transcript_id']}",
            },
            "translation": {
                "artifact_id": session["translation_id"],
                "transcript_hash": session["transcript_hash"],
                "coverage": "COMPLETE",
                "quality": session["translation_quality"],
                "translated_cues": len(translations),
                **(
                    {"pending_confirmation_count": session["pending_confirmation_count"]}
                    if "pending_confirmation_count" in session
                    else {}
                ),
                "source": session["translation_rel"],
            },
            "sync": {
                "identity": sha256(canonical_bytes(sync_payload)),
                "status": status,
                "note": note,
                "approved_sync_id": approved["approved_sync_id"],
                "approval_version": approved["approval_version"],
                "source": f"watchalong_approved_sync/{approved['_relative_path']}",
            },
        },
        "completeness": {
            "transcript": "COMPLETE",
            "translation": "COMPLETE",
            "sync": status,
        },
    }


def export(source_root: Path, approved_sync_root: Path, output_root: Path, *, check: bool) -> None:
    event_dir = output_root / "events"
    outputs: dict[Path, bytes] = {}
    manifest_events: list[dict[str, Any]] = []
    for session in SESSIONS:
        approved = load_approved_sync(approved_sync_root, session["master"])
        event = build_event(source_root, session, approved)
        data = canonical_bytes(event)
        relative = Path("events") / f"{session['master']}.json"
        outputs[output_root / relative] = data
        manifest_events.append({
            "event_id": session["master"],
            "session_day": session["day"],
            "title": session["title"],
            "master_video_id": session["master"],
            "source_video_id": event["source_video_ids"][0],
            "source_count": len(event["source_video_ids"]),
            "cue_count": session["cue_count"],
            "transcript_hash": session["transcript_hash"],
            "translation_artifact_id": session["translation_id"],
            "translation_status": "COMPLETE",
            "path": "/data/watchalong/" + relative.as_posix(),
            "sha256": sha256(data),
        })
    manifest = {
        "schema_version": MANIFEST_SCHEMA,
        "generated_from": "8501 read-only artifacts",
        "event_count": len(manifest_events),
        "events": manifest_events,
    }
    outputs[output_root / "manifest.json"] = canonical_bytes(manifest)

    expected = {output_root / "manifest.json", *(output_root / "events" / f"{item['master']}.json" for item in SESSIONS)}
    if check:
        for path, data in outputs.items():
            if not path.exists() or path.read_bytes() != data:
                raise ValueError(f"generated asset differs: {path}")
        extras = set(event_dir.glob("*.json")) - (expected - {output_root / "manifest.json"})
        if extras:
            raise ValueError(f"unexpected exported events: {sorted(str(path) for path in extras)}")
        return

    event_dir.mkdir(parents=True, exist_ok=True)
    for path, data in outputs.items():
        path.write_bytes(data)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-root", required=True, type=Path)
    parser.add_argument("--approved-sync-root", type=Path)
    parser.add_argument("--output-root", type=Path, default=Path("watchalong-static/data/watchalong"))
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        source_root = args.source_root.resolve()
        approved_sync_root = (
            args.approved_sync_root.resolve()
            if args.approved_sync_root is not None
            else source_root / "watchalong_approved_sync"
        )
        export(source_root, approved_sync_root, args.output_root.resolve(), check=args.check)
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
        print(f"watchalong export failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
