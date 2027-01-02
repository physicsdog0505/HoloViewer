#!/usr/bin/env python3
"""Build consolidated Flashcard SRS deck (flashcards.v1.json) and Listening Drills pack
(listening-drills.v1.json) from textbook units, livestream lessons, and glossary terms.

Zero backend / D1 writes; purely static JSON generation for learn-static/data/learn/.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any


def _clean_text(value: Any) -> str:
    return str(value or "").strip()


def _stable_id(prefix: str, key: str) -> str:
    digest = hashlib.sha1(key.encode("utf-8")).hexdigest()[:10]
    return f"{prefix}-{digest}"


def _pick_cloze_target(card: dict[str, Any]) -> tuple[str, str, str]:
    """Choose a pedagogically meaningful cloze target (contraction/particle/verb/vocab)
    from a lesson card's quote_ja + breakdown/vocab."""
    quote_ja = _clean_text(card.get("quote_ja"))
    if not quote_ja:
        return "", "", ""

    # 1. Prefer colloquial contractions or high-value chunks in breakdown
    contraction_re = re.compile(
        r"(てる|てた|てない|ちゃう|ちゃった|とく|といた|なきゃ|なくちゃ|じゃん|でしょ|ってば|んだもん|わけない|かな|よね|かも|みたい)"
    )
    breakdown = card.get("breakdown") or []
    for item in breakdown:
        chunk = _clean_text(item.get("chunk"))
        if 2 <= len(chunk) <= 10 and chunk in quote_ja and contraction_re.search(chunk):
            hint = _clean_text(item.get("role") or item.get("meaning") or "直播口語重點")
            prompt = quote_ja.replace(chunk, "＿＿＿＿", 1)
            return chunk, hint, prompt

    # 2. Fallback to first matching vocab word in quote_ja
    for v in card.get("vocab") or []:
        word = _clean_text(v.get("word")).split("／")[0].split("/")[0].replace("～", "").replace("〜", "").strip()
        if 2 <= len(word) <= 10 and word in quote_ja:
            hint = f"{_clean_text(v.get('pos') or '詞彙')}・{_clean_text(v.get('meaning'))}"
            prompt = quote_ja.replace(word, "＿＿＿＿", 1)
            return word, hint, prompt

    # 3. Fallback to longest reasonable breakdown chunk
    candidates = [
        item for item in breakdown
        if 2 <= len(_clean_text(item.get("chunk"))) <= 10 and _clean_text(item.get("chunk")) in quote_ja
    ]
    if candidates:
        pick = candidates[len(candidates) // 2]
        chunk = _clean_text(pick.get("chunk"))
        hint = _clean_text(pick.get("meaning") or pick.get("role") or "關鍵詞")
        prompt = quote_ja.replace(chunk, "＿＿＿＿", 1)
        return chunk, hint, prompt

    return "", "", quote_ja


def build_flashcards(
    textbook_dir: Path,
    lessons_dir: Path,
    glossary_path: Path | None,
) -> dict[str, Any]:
    cards: list[dict[str, Any]] = []
    seen_words: dict[str, int] = {}
    units_meta_out: list[dict[str, str]] = []

    # 1. Textbook units (N5 + N4)
    tb_index_path = textbook_dir / "index.json"
    if tb_index_path.is_file():
        tb_index = json.loads(tb_index_path.read_text(encoding="utf-8"))
        for u_meta in tb_index.get("units", []):
            uid = _clean_text(u_meta.get("id"))
            if not uid:
                continue
            unit_num = int(u_meta.get("unit_number", 0))
            is_n4 = unit_num >= 16 or "N4" in _clean_text(u_meta.get("level"))
            level_tag = "n4" if is_n4 else "n5"
            units_meta_out.append({
                "id": uid,
                "label": f"{u_meta.get('badge', uid)}：{u_meta.get('title', '')}",
                "level": level_tag,
            })
            unit_file = textbook_dir / "units" / f"{uid}.json"
            if not unit_file.is_file():
                continue
            unit = json.loads(unit_file.read_text(encoding="utf-8"))
            # Collect sample phrases for context lookup
            listening_phrases = unit.get("listening_phrases") or []
            for grp in unit.get("vocab_groups") or []:
                grp_title = _clean_text(grp.get("title"))
                for item in grp.get("items") or []:
                    word = _clean_text(item.get("word"))
                    meaning = _clean_text(item.get("meaning"))
                    if not word or not meaning:
                        continue
                    reading = _clean_text(item.get("reading"))
                    pos = _clean_text(item.get("pos") or "單字")
                    note = _clean_text(item.get("note") or item.get("tip") or "")
                    # Find a matching listening phrase as daily/live example
                    ex_ja = _clean_text(item.get("example_ja") or "")
                    ex_zh = _clean_text(item.get("example_zh") or "")
                    if not ex_ja:
                        stem = word.split("／")[0].split("/")[0].replace("～", "").replace("〜", "").strip()
                        if len(stem) >= 2:
                            for lp in listening_phrases:
                                if stem in _clean_text(lp.get("ja")):
                                    ex_ja = _clean_text(lp.get("ja"))
                                    ex_zh = _clean_text(lp.get("zh"))
                                    break
                    key = f"{word}|{reading}"
                    tags = [level_tag, uid]
                    if is_n4 or "口語" in grp_title or "直播" in grp_title or "實況" in grp_title:
                        tags.append("stream")
                    if key in seen_words:
                        existing = cards[seen_words[key]]
                        for t in tags:
                            if t not in existing["tags"]:
                                existing["tags"].append(t)
                        continue
                    seen_words[key] = len(cards)
                    cards.append({
                        "id": _stable_id("fc-tb", f"{uid}:{word}:{reading}"),
                        "word": word,
                        "reading": reading,
                        "pos": pos,
                        "meaning": meaning,
                        "level": level_tag,
                        "tags": tags,
                        "unit_id": uid,
                        "lesson_id": "",
                        "live_quote_ja": "",
                        "live_quote_zh": "",
                        "daily_example_ja": ex_ja,
                        "daily_example_zh": ex_zh,
                        "note": note,
                    })

    # 2. Livestream lessons vocab (merges live_quote_ja/zh & daily_example onto matching cards or adds new)
    for lpath in sorted(lessons_dir.glob("*.json")):
        lesson = json.loads(lpath.read_text(encoding="utf-8"))
        lid = _clean_text(lesson.get("id"))
        meta = lesson.get("meta") or {}
        tb_units = [str(u) for u in meta.get("textbook_units") or [] if str(u).strip()]
        is_n4 = any(int(u.split("-")[1]) >= 16 for u in tb_units if u.startswith("unit-") and u.split("-")[1].isdigit())
        lv = "n4" if (is_n4 or meta.get("level") == "natural") else "n5"

        for card in lesson.get("cards") or []:
            q_ja = _clean_text(card.get("quote_ja"))
            q_zh = _clean_text(card.get("quote_zh"))
            d_exs = card.get("daily_examples") or []
            d_ja = _clean_text(d_exs[0].get("ja")) if d_exs else ""
            d_zh = _clean_text(d_exs[0].get("zh")) if d_exs else ""
            for v in card.get("vocab") or []:
                word = _clean_text(v.get("word"))
                meaning = _clean_text(v.get("meaning"))
                if not word or not meaning:
                    continue
                reading = _clean_text(v.get("reading"))
                pos = _clean_text(v.get("pos") or "詞彙")
                key = f"{word}|{reading}"
                tags = ["stream", lv] + tb_units
                if key in seen_words:
                    existing = cards[seen_words[key]]
                    for t in tags:
                        if t not in existing["tags"]:
                            existing["tags"].append(t)
                    if not existing["live_quote_ja"] and q_ja:
                        existing["live_quote_ja"] = q_ja
                        existing["live_quote_zh"] = q_zh
                        existing["lesson_id"] = lid
                    if not existing["daily_example_ja"] and d_ja:
                        existing["daily_example_ja"] = d_ja
                        existing["daily_example_zh"] = d_zh
                    continue
                seen_words[key] = len(cards)
                cards.append({
                    "id": _stable_id("fc-ls", f"{lid}:{word}:{reading}"),
                    "word": word,
                    "reading": reading,
                    "pos": pos,
                    "meaning": meaning,
                    "level": lv,
                    "tags": list(dict.fromkeys(tags)),
                    "unit_id": tb_units[0] if tb_units else "",
                    "lesson_id": lid,
                    "live_quote_ja": q_ja,
                    "live_quote_zh": q_zh,
                    "daily_example_ja": d_ja,
                    "daily_example_zh": d_zh,
                    "note": f"出處：{meta.get('member_name', '')}《{meta.get('title', '')}》",
                })

    # 3. Glossary terms (terms.v1.json)
    if glossary_path and glossary_path.is_file():
        gdata = json.loads(glossary_path.read_text(encoding="utf-8"))
        for term in gdata.get("terms") or []:
            word = _clean_text(term.get("term_ja"))
            meaning = _clean_text(term.get("meaning_zh"))
            if not word or not meaning:
                continue
            reading = _clean_text(term.get("reading"))
            origin = _clean_text(term.get("origin_zh"))
            cat = _clean_text(term.get("category") or "用語")
            key = f"{word}|{reading}"
            if key in seen_words:
                existing = cards[seen_words[key]]
                if "glossary" not in existing["tags"]:
                    existing["tags"].append("glossary")
                if not existing["note"] and origin:
                    existing["note"] = origin
                continue
            seen_words[key] = len(cards)
            cards.append({
                "id": _stable_id("fc-gl", _clean_text(term.get("term_id") or word)),
                "word": word,
                "reading": reading,
                "pos": f"用語・{cat}",
                "meaning": meaning,
                "level": "stream",
                "tags": ["glossary", "stream"],
                "unit_id": "",
                "lesson_id": "",
                "live_quote_ja": "",
                "live_quote_zh": "",
                "daily_example_ja": "",
                "daily_example_zh": "",
                "note": origin,
            })

    tz_tpe = timezone(timedelta(hours=8))
    return {
        "version": 1,
        "updated_at": datetime.now(tz_tpe).isoformat(timespec="seconds"),
        "total_cards": len(cards),
        "decks": [
            {"id": "all", "label": "全部單字"},
            {"id": "due", "label": "到期與錯題"},
            {"id": "n5", "label": "N5 基礎"},
            {"id": "n4", "label": "N4 進階實況"},
            {"id": "stream", "label": "直播口語"},
            {"id": "glossary", "label": "Hololive 用語"},
        ],
        "units": units_meta_out,
        "cards": cards,
    }


def build_listening_drills(
    textbook_dir: Path,
    lessons_dir: Path,
) -> dict[str, Any]:
    raw_drills: list[dict[str, Any]] = []

    # 1. Real YouTube audio clip drills from all livestream lessons
    for lpath in sorted(lessons_dir.glob("*.json")):
        lesson = json.loads(lpath.read_text(encoding="utf-8"))
        lid = _clean_text(lesson.get("id"))
        meta = lesson.get("meta") or {}
        vid = _clean_text(meta.get("video_id"))
        member_name = _clean_text(meta.get("member_name"))
        level = _clean_text(meta.get("level") or "basic")
        tb_units = [str(u) for u in meta.get("textbook_units") or [] if str(u).strip()]
        is_n4 = any(int(u.split("-")[1]) >= 16 for u in tb_units if u.startswith("unit-") and u.split("-")[1].isdigit())
        tags = ["stream", "n4" if (is_n4 or level == "natural") else "n5"] + tb_units

        for c_idx, card in enumerate(lesson.get("cards") or []):
            ja = _clean_text(card.get("quote_ja"))
            zh = _clean_text(card.get("quote_zh"))
            reading = _clean_text(card.get("quote_reading"))
            l_start = card.get("listen_start")
            l_end = card.get("listen_end")
            if not ja or not zh or not isinstance(l_start, (int, float)) or not isinstance(l_end, (int, float)):
                continue
            cloze_target, cloze_hint, cloze_prompt = _pick_cloze_target(card)
            breakdown = [
                {
                    "chunk": _clean_text(b.get("chunk")),
                    "reading": _clean_text(b.get("reading")),
                    "meaning": _clean_text(b.get("meaning")),
                }
                for b in (card.get("breakdown") or [])
                if _clean_text(b.get("chunk"))
            ]
            wvs = card.get("written_vs_spoken")
            if not isinstance(wvs, dict):
                wvs = None
            trap = _clean_text(card.get("listening_trap") or "")
            raw_drills.append({
                "id": _stable_id("ld-yt", f"{lid}:{c_idx}:{ja}"),
                "source": "lesson",
                "level": level,
                "tags": list(dict.fromkeys(tags)),
                "lesson_id": lid,
                "unit_id": tb_units[0] if tb_units else "",
                "member_name": member_name,
                "video_id": vid,
                "listen_start": round(float(l_start), 2),
                "listen_end": round(float(l_end), 2),
                "ja": ja,
                "reading": reading,
                "zh": zh,
                "cloze_target": cloze_target,
                "cloze_hint": cloze_hint,
                "cloze_prompt": cloze_prompt,
                "breakdown": breakdown,
                "written_vs_spoken": wvs,
                "listening_trap": trap,
            })

    # 2. Textbook TTS drills (sample 4 high-value listening phrases + patterns per unit, especially N4)
    tb_index_path = textbook_dir / "index.json"
    if tb_index_path.is_file():
        tb_index = json.loads(tb_index_path.read_text(encoding="utf-8"))
        for u_meta in tb_index.get("units", []):
            uid = _clean_text(u_meta.get("id"))
            unit_num = int(u_meta.get("unit_number", 0))
            is_n4 = unit_num >= 16 or "N4" in _clean_text(u_meta.get("level"))
            unit_file = textbook_dir / "units" / f"{uid}.json"
            if not unit_file.is_file():
                continue
            unit = json.loads(unit_file.read_text(encoding="utf-8"))
            for p_idx, pat in enumerate(unit.get("patterns") or []):
                comps = pat.get("comparisons") or []
                stream_comp = next((c for c in comps if c.get("tag") == "stream"), comps[-1] if comps else None)
                if not stream_comp:
                    continue
                ja = _clean_text(stream_comp.get("ja"))
                zh = _clean_text(stream_comp.get("zh"))
                reading = _clean_text(stream_comp.get("reading"))
                if not ja or not zh:
                    continue
                chunks = stream_comp.get("chunks") or []
                breakdown = [
                    {"chunk": _clean_text(ch.get("text")), "reading": "", "meaning": _clean_text(ch.get("meaning"))}
                    for ch in chunks
                    if _clean_text(ch.get("text"))
                ]
                cloze_target = ""
                cloze_hint = _clean_text(pat.get("meaning"))
                cloze_prompt = ja
                for ch in chunks:
                    t = _clean_text(ch.get("text"))
                    if 2 <= len(t) <= 10 and t in ja:
                        cloze_target = t
                        cloze_hint = _clean_text(ch.get("meaning") or pat.get("meaning"))
                        cloze_prompt = ja.replace(t, "＿＿＿＿", 1)
                        break
                wvs = pat.get("written_vs_spoken") if isinstance(pat.get("written_vs_spoken"), dict) else None
                traps = pat.get("listening_traps")
                trap = _clean_text(traps[0]) if isinstance(traps, list) and traps else ""
                raw_drills.append({
                    "id": _stable_id("ld-tb", f"{uid}:p{p_idx}:{ja}"),
                    "source": "textbook",
                    "level": "natural" if is_n4 else "basic",
                    "tags": ["n4" if is_n4 else "n5", uid],
                    "lesson_id": "",
                    "unit_id": uid,
                    "member_name": f"{u_meta.get('badge', uid)} 教材例句",
                    "video_id": "",
                    "listen_start": 0,
                    "listen_end": 0,
                    "ja": ja,
                    "reading": reading,
                    "zh": zh,
                    "cloze_target": cloze_target,
                    "cloze_hint": cloze_hint,
                    "cloze_prompt": cloze_prompt,
                    "breakdown": breakdown,
                    "written_vs_spoken": wvs,
                    "listening_trap": trap,
                })

    # Attach 3 deterministic distractors (zh & ja & cloze) to every drill
    n = len(raw_drills)
    for idx, d in enumerate(raw_drills):
        d_zh: list[str] = []
        d_ja: list[str] = []
        d_cloze: list[str] = []
        step = 7 if n > 10 else 1
        cursor = (idx + step) % n
        tries = 0
        while (len(d_zh) < 3 or len(d_ja) < 3 or len(d_cloze) < 3) and tries < n:
            cand = raw_drills[cursor]
            if cand["id"] != d["id"]:
                if len(d_zh) < 3 and cand["zh"] != d["zh"] and cand["zh"] not in d_zh:
                    d_zh.append(cand["zh"])
                if len(d_ja) < 3 and cand["ja"] != d["ja"] and cand["ja"] not in d_ja:
                    d_ja.append(cand["ja"])
                ct = cand.get("cloze_target") or ""
                if len(d_cloze) < 3 and ct and ct != d.get("cloze_target") and ct not in d_cloze:
                    d_cloze.append(ct)
            cursor = (cursor + step) % n
            tries += 1
        d["distractors_zh"] = d_zh
        d["distractors_ja"] = d_ja
        d["distractors_cloze"] = d_cloze

    tz_tpe = timezone(timedelta(hours=8))
    return {
        "version": 1,
        "updated_at": datetime.now(tz_tpe).isoformat(timespec="seconds"),
        "total_drills": len(raw_drills),
        "drills": raw_drills,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Build flashcards.v1.json and listening-drills.v1.json")
    parser.add_argument("--textbook-dir", type=Path, default=Path("learn-static/data/textbook"))
    parser.add_argument("--lessons-dir", type=Path, default=Path("learn-static/data/learn/lessons"))
    parser.add_argument("--glossary", type=Path, default=Path("site/data/glossary/terms.v1.json"))
    parser.add_argument("--out-dir", type=Path, default=Path("learn-static/data/learn"))
    args = parser.parse_args()

    fc = build_flashcards(args.textbook_dir, args.lessons_dir, args.glossary)
    ld = build_listening_drills(args.textbook_dir, args.lessons_dir)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    fc_path = args.out_dir / "flashcards.v1.json"
    ld_path = args.out_dir / "listening-drills.v1.json"
    fc_path.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    ld_path.write_text(json.dumps(ld, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Built {fc_path} ({fc['total_cards']} cards) and {ld_path} ({ld['total_drills']} drills)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
