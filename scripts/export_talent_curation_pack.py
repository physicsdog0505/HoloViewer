#!/usr/bin/env python3
"""Export any Hololive Talent's full video metadata + zh-TW subtitle excerpts into
clean batches for outsourced Gemini curation (Google Drive / Scheduled Action).

Supports:
  - Single or multiple talents via --talent (short slug, member_key, or channel_id)
  - All 68 registered talents via --all
  - Incremental delta mode via --incremental (skips video_ids already in outputs/*.json)
  - Listing all registered talents + SQLite video counts via --list-talents
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SQLITE = Path.home() / ".holoviewer" / "hololive_history_66.sqlite3"
DEFAULT_STAGED_SUBS = (
    Path.home()
    / ".holoviewer"
    / "vod-subtitle-publication"
    / "staged-assets"
    / "data"
    / "subtitles"
    / "videos"
)
DEFAULT_REGISTRY = REPO_ROOT / "site" / "assets" / "oshi" / "oshi-registry-all-68.json"
DEFAULT_TAXONOMY = REPO_ROOT / "scripts" / "talent_game_taxonomy.json"
DEFAULT_OUT_ROOT = REPO_ROOT / "working" / "talent-curation-packs"

# Explicit short-slug aliases matching existing routes/collab IDs
SHORT_SLUG_OVERRIDES: dict[str, str] = {
    "01_tokino_sora": "sora",
    "02_roboco": "roboco",
    "03_azki": "azki",
    "04_sakura_miko": "miko",
    "05_hoshimachi_suisei": "suisei",
    "06_aki_rosenthal": "aki",
    "07_akai_haato": "haato",
    "08_shirakami_fubuki": "fubuki",
    "09_natsuiro_matsuri": "matsuri",
    "10_nakiri_ayame": "ayame",
    "11_yuzuki_choco": "choco",
    "12_oozora_subaru": "subaru",
    "13_ookami_mio": "mio",
    "14_nekomata_okayu": "okayu",
    "15_inugami_korone": "korone",
    "16_usada_pekora": "pekora",
    "17_shiranui_flare": "flare",
    "18_shirogane_noel": "noel",
    "19_houshou_marine": "marine",
    "20_tsunomaki_watame": "watame",
    "21_tokoyami_towa": "towa",
    "22_himemori_luna": "luna",
    "23_yukihana_lamy": "lamy",
    "24_momosuzu_nene": "nene",
    "25_shishiro_botan": "botan",
    "26_omaru_polka": "polka",
    "27_laplus_darknesss": "laplus",
    "28_takane_lui": "lui",
    "29_hakui_koyori": "koyori",
    "30_kazama_iroha": "iroha",
}


def derive_short_slug(member_key: str) -> str:
    if member_key in SHORT_SLUG_OVERRIDES:
        return SHORT_SLUG_OVERRIDES[member_key]
    raw = re.sub(r"^\d+_", "", member_key)
    parts = [p for p in raw.split("_") if p]
    if len(parts) >= 2:
        return parts[-1]
    return raw


def load_registry(path: Path) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    members = data.get("members") or []
    result: list[dict[str, Any]] = []
    seen_slugs: set[str] = set()
    for m in members:
        mkey = str(m.get("member_key") or "")
        slug = derive_short_slug(mkey)
        if slug in seen_slugs:
            slug = re.sub(r"^\d+_", "", mkey).replace("_", "-")
        seen_slugs.add(slug)
        entry = dict(m)
        entry["slug"] = slug
        result.append(entry)
    return result


def load_taxonomy(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def parse_iso_duration(dur: str | None) -> int:
    if not dur:
        return 0
    m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", str(dur))
    if not m:
        return 0
    return int(m.group(1) or 0) * 3600 + int(m.group(2) or 0) * 60 + int(m.group(3) or 0)


def extract_subtitle_excerpt(sub_path: Path) -> str:
    if not sub_path.exists():
        return ""
    try:
        data = json.loads(sub_path.read_text(encoding="utf-8"))
    except Exception:
        return ""
    cues = data.get("cues") or data.get("segments") or data.get("items") or []
    texts: list[str] = []
    for c in cues:
        if isinstance(c, dict):
            t = str(c.get("zh_tw") or c.get("text") or "").strip()
            if t:
                texts.append(t)
    if not texts:
        return ""
    n = len(texts)
    opening = " ".join(texts[:18])[:260]
    mid_idx = max(18, n // 3)
    mid = " ".join(texts[mid_idx : mid_idx + 10])[:160] if n > 30 else ""
    parts = [f"[開場] {opening}"]
    if mid:
        parts.append(f"[中段] {mid}")
    return " / ".join(parts)


def clean_description(desc: str | None) -> str:
    if not desc:
        return ""
    lines = [ln.strip() for ln in desc.splitlines() if ln.strip()]
    kept: list[str] = []
    for ln in lines[:12]:
        if any(skip in ln for skip in ["Twitter", "メンバーシップ", "ホロライブ公式", "グッズ", "規約", "ガイドライン"]):
            continue
        kept.append(ln)
    return " | ".join(kept)[:320]


def load_existing_curated_ids(outputs_dir: Path) -> set[str]:
    done: set[str] = set()
    if not outputs_dir.exists():
        return done
    for p in sorted(outputs_dir.glob("*.json")):
        try:
            payload = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        items = payload.get("items") if isinstance(payload, dict) else payload
        if isinstance(items, list):
            for it in items:
                if isinstance(it, dict) and it.get("video_id"):
                    done.add(str(it["video_id"]))
    return done


def build_curation_prompt(
    member: dict[str, Any],
    batches: list[dict[str, Any]],
    taxonomy: dict[str, Any],
    all_slugs: list[str],
) -> str:
    slug = member["slug"]
    name_zh = member.get("name_zh") or member.get("name_jp") or slug
    name_jp = member.get("name_jp") or name_zh
    unit = member.get("unit") or ""
    batch_lines = "\n".join(
        f"- `{b['batch_id']}`：`{b['input_file']}`（{b['count']} 支｜{b['date_range']}）→ 輸出 `outputs/{b['output_file']}`"
        for b in batches
    )
    game_lines = "\n".join(
        f"    - `{gid}` → `{info['name_zh']}` (`{info['genre']}`)"
        for gid, info in taxonomy.get("games", {}).items()
    )
    genres_str = " | ".join(f"`{g}`" for g in taxonomy.get("allowed_game_genres", []))
    collab_list = ", ".join(f"`{s}`" for s in all_slugs if s != slug)
    return f"""# {name_zh}（{name_jp}｜{unit}）全歷史影片分類與整理外包任務指令

你正在協助 **HoloDocchi「{name_zh} 推し專區」**（slug: `{slug}`）進行全歷史影片的精準分類、遊戲名稱正規化、連動成員核對與單集一句話看點整理。

## 資料夾結構與工作方式
- `batches/`：共 {len(batches)} 個批次檔（每批約 50 支影片）
- `outputs/`：請將每個完成批次的結果 JSON 上傳至此資料夾
- `QUEUE.json`：批次總清單

### 批次清單
{batch_lines}

---

## 嚴格分類與輸出規範（必讀）

### 1. 主分類 `category`（只能選以下 8 種之一）
**直播 VOD（會出現在專區直播分頁）**：
- `game`：**確實有在玩電子遊戲／桌遊／測驗遊戲** 的直播。
- `zatsudan`：雜談、閒聊、朝活、晩酌、讀 SC、食レポ／開箱、工商介紹、回顧感想、繪畫／手作等非遊戲單人談話直播。
- `singing`：歌枠、耐久歌回、歌回接力、3D LIVE、生日／週年演唱會（以唱歌為主）。
- `event`：非歌回型的重大紀念／企劃（生日倒數、週年倒數、新衣裝發表、3D 披露、凸待、同時視聽 Watchalong、大型非遊戲連動企劃）。

**頻道非直播作品（僅顯示於專區音樂／非直播分頁，不混入 VOD）**：
- `music_original`：原創曲 MV。
- `music_cover`：翻唱曲 MV（歌ってみた）。
- `non_live_special`：非直播特別影片（例如 3D LIVE 單曲剪輯、特別短片、官方宣傳片）。
- `shorts`：YouTube Shorts 直式短片。

### 2. 遊戲欄位規範（極重要！徹底杜絕假遊戲！）
- **若 `category !== "game"`**：`game_id`、`game_name`、`game_genre` **一律必須為 `null`**！絕不可把雜談括號標籤（如 `【雑談】`、`【朝活】`）當成遊戲。
- **若 `category === "game"`**：
  - 同一款遊戲必須統一使用全站標準 `game_id` 與繁體中文 `game_name`（對照全站 `talent_game_taxonomy.json`，新遊戲請用小寫英文 kebab-case）：
{game_lines}
  - `game_genre` 只能選：{genres_str}。

### 3. 其他欄位規範
- `sub_tags`（字串陣列，1–2 個繁體中文短標籤）
- `is_milestone`（boolean）：是否為重要里程碑（出道、週年、生日、新衣裝、3D、訂閱紀念、重大發表）。
- `collabs`（字串陣列）：**僅列出該場實際同台連動／語音參與的成員 slug**（不可放自己 `{slug}`，也不要把說明欄固定連結誤列入）。可用 slug：{collab_list}。無連動填 `[]`。
- `summary_zh`（字串，18–40 字繁體中文）：一句話看點摘要，台灣 VTuber 社群自然語感。

---

## 輸出 JSON 格式（每個批次檔皆為標準 JSON）

```json
{{
  "batch_id": "batch_01",
  "talent": "{slug}",
  "items": [
    {{
      "video_id": "EXAMPLE_ID",
      "category": "event",
      "sub_tags": ["生日／週年"],
      "game_id": null,
      "game_name": null,
      "game_genre": null,
      "is_milestone": true,
      "collabs": [],
      "summary_zh": "一句話繁體中文看點摘要（18–40字）。"
    }}
  ]
}}
```

## 執行指令（可直接貼給 Gemini 任務模式／排程）
請檢查 `QUEUE.json` 與 `outputs/` 資料夾，找出尚未完成的最前面 1–2 個批次（`batches/batch_XX_*.json`），逐支閱讀每筆影片的標題、說明欄與繁中字幕摘錄，依照上述規範完成分類與摘要，將合法 JSON 存成對應的 `outputs/batch_XX_curated.json` 上傳至 `outputs/` 資料夾。務必確保輸入批次中的每一支 `video_id` 都有 1:1 對應輸出、不可遺漏。
"""


def build_profile_template(member: dict[str, Any], top_videos: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "schema_version": "1.0.0",
        "slug": member["slug"],
        "member_key": member.get("member_key"),
        "channel_id": member.get("channel_id"),
        "name_zh": member.get("name_zh"),
        "name_jp": member.get("name_jp"),
        "nickname_zh": member.get("nickname_zh"),
        "unit": member.get("unit"),
        "branch": member.get("branch"),
        "debut_date": member.get("debut_date"),
        "birthday": member.get("birthday"),
        "fan_name": member.get("fan_name"),
        "greeting": member.get("greeting"),
        "signature_emote": member.get("signature_emote"),
        "official_links": {
            "youtube": member.get("youtube_url"),
            "official_profile": member.get("official_profile_url"),
            "x": "",
        },
        "editorial": {
            "eyebrow_zh": f"{member.get('fan_name') or member.get('name_zh')} 專區 · {member.get('unit') or ''}".strip(" ·"),
            "eyebrow_jp": "",
            "eyebrow_en": "",
            "random_button_zh": f"✨ 隨機看一場 {member.get('name_zh') or member['slug']}",
            "tagline_zh": "",
            "starter_picks": [
                {
                    "video_id": v["video_id"],
                    "title": v["title"],
                    "reason_zh": "（待外包 AI 填寫新手入坑推薦理由，或從 outputs 中改選最具代表性的 5-8 支）",
                }
                for v in top_videos[:5]
            ],
            "milestones_override": [],
        },
    }


def export_one_talent(
    member: dict[str, Any],
    all_slugs: list[str],
    taxonomy: dict[str, Any],
    conn: sqlite3.Connection,
    staged_subs: Path,
    out_root: Path,
    batch_size: int,
    incremental: bool,
) -> dict[str, Any]:
    slug = member["slug"]
    channel_id = member["channel_id"]
    rows = conn.execute(
        """
        SELECT video_id, title, description, published_at, duration
        FROM videos
        WHERE channel_id = ?
        ORDER BY published_at DESC
        """,
        (channel_id,),
    ).fetchall()

    out_dir = out_root / slug
    batches_dir = out_dir / "batches"
    outputs_dir = out_dir / "outputs"
    batches_dir.mkdir(parents=True, exist_ok=True)
    outputs_dir.mkdir(parents=True, exist_ok=True)

    already_curated = load_existing_curated_ids(outputs_dir) if incremental else set()
    records: list[dict[str, Any]] = []
    with_excerpt = 0
    for r in rows:
        vid = r["video_id"]
        if incremental and vid in already_curated:
            continue
        sub_path = staged_subs / f"{vid}.json"
        excerpt = extract_subtitle_excerpt(sub_path)
        if excerpt:
            with_excerpt += 1
        records.append(
            {
                "video_id": vid,
                "date": (r["published_at"] or "")[:10],
                "duration_sec": parse_iso_duration(r["duration"]),
                "title": (r["title"] or "").strip(),
                "description_excerpt": clean_description(r["description"]),
                "has_zh_sub": sub_path.exists(),
                "subtitle_excerpt": excerpt,
            }
        )

    queue_entries: list[dict[str, Any]] = []
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    for idx in range(0, len(records), batch_size):
        chunk = records[idx : idx + batch_size]
        bnum = (idx // batch_size) + 1
        bid = f"batch_delta_{stamp}_{bnum:02d}" if incremental else f"batch_{bnum:02d}"
        d_new = chunk[0]["date"] or "unknown"
        d_old = chunk[-1]["date"] or "unknown"
        in_name = f"{bid}_{d_old[:4]}-{d_new[:4]}.json"
        out_name = f"{bid}_curated.json"
        (batches_dir / in_name).write_text(
            json.dumps({"batch_id": bid, "talent": slug, "count": len(chunk), "items": chunk}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        queue_entries.append(
            {
                "batch_id": bid,
                "input_file": f"batches/{in_name}",
                "output_file": out_name,
                "count": len(chunk),
                "date_range": f"{d_old} ~ {d_new}",
                "status": "pending",
            }
        )

    queue_payload = {
        "schema_version": "2.0.0",
        "talent": slug,
        "member_key": member.get("member_key"),
        "name_zh": member.get("name_zh"),
        "name_jp": member.get("name_jp"),
        "channel_id": channel_id,
        "mode": "incremental" if incremental else "full",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_videos_in_db": len(rows),
        "skipped_already_curated": len(already_curated),
        "exported_videos": len(records),
        "with_subtitle_excerpt": with_excerpt,
        "total_batches": len(queue_entries),
        "batches": queue_entries,
    }
    (out_dir / "QUEUE.json").write_text(json.dumps(queue_payload, ensure_ascii=False, indent=2), encoding="utf-8")
    (out_dir / "CURATION_PROMPT.md").write_text(
        build_curation_prompt(member, queue_entries, taxonomy, all_slugs),
        encoding="utf-8",
    )
    profile_path = out_dir / "PROFILE_TEMPLATE.json"
    if not profile_path.exists():
        profile_path.write_text(
            json.dumps(build_profile_template(member, records[:5]), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
    return queue_payload


def resolve_selected_members(registry: list[dict[str, Any]], selectors: list[str]) -> list[dict[str, Any]]:
    by_slug = {m["slug"].lower(): m for m in registry}
    by_key = {str(m.get("member_key") or "").lower(): m for m in registry}
    by_ch = {str(m.get("channel_id") or ""): m for m in registry}
    selected: list[dict[str, Any]] = []
    seen: set[str] = set()
    for raw in selectors:
        for tok in raw.split(","):
            t = tok.strip()
            if not t:
                continue
            tl = t.lower()
            m = by_slug.get(tl) or by_key.get(tl) or by_ch.get(t)
            if not m:
                raise SystemExit(f"Unknown talent selector: {t!r}. Use --list-talents to see valid slugs.")
            if m["slug"] not in seen:
                seen.add(m["slug"])
                selected.append(m)
    return selected


def main() -> None:
    parser = argparse.ArgumentParser(description="Export Hololive talent curation packs for outsourced Gemini classification.")
    parser.add_argument("--talent", action="append", default=[], help="Talent slug, member_key, or channel_id (repeatable or comma-separated)")
    parser.add_argument("--all", action="store_true", help="Export curation packs for all 68 registered talents")
    parser.add_argument("--list-talents", action="store_true", help="List all registered talents and their SQLite video counts")
    parser.add_argument("--incremental", action="store_true", help="Only export videos not yet present in outputs/*.json")
    parser.add_argument("--sqlite", type=Path, default=DEFAULT_SQLITE)
    parser.add_argument("--staged-subs", type=Path, default=DEFAULT_STAGED_SUBS)
    parser.add_argument("--registry", type=Path, default=DEFAULT_REGISTRY)
    parser.add_argument("--taxonomy", type=Path, default=DEFAULT_TAXONOMY)
    parser.add_argument("--out-root", type=Path, default=DEFAULT_OUT_ROOT)
    parser.add_argument("--batch-size", type=int, default=50)
    args = parser.parse_args()

    registry = load_registry(args.registry)
    taxonomy = load_taxonomy(args.taxonomy)
    all_slugs = [m["slug"] for m in registry]

    conn = sqlite3.connect(str(args.sqlite))
    conn.row_factory = sqlite3.Row

    if args.list_talents:
        counts = dict(conn.execute("SELECT channel_id, COUNT(*) FROM videos GROUP BY channel_id").fetchall())
        conn.close()
        total_vids = 0
        for m in registry:
            c = int(counts.get(m["channel_id"], 0))
            total_vids += c
            b = (c + args.batch_size - 1) // args.batch_size if c else 0
            print(f"{m['no']:>2}  {m['slug']:<14}  {m['channel_id']}  {c:4d} vids ({b:2d} batches)  {m.get('name_zh','')} ({m.get('unit','')})")
        print(f"\nTotal registered: {len(registry)} talents, {total_vids} videos in SQLite.")
        return

    if args.all:
        targets = registry
    elif args.talent:
        targets = resolve_selected_members(registry, args.talent)
    else:
        targets = resolve_selected_members(registry, ["ayame"])

    for m in targets:
        summary = export_one_talent(
            member=m,
            all_slugs=all_slugs,
            taxonomy=taxonomy,
            conn=conn,
            staged_subs=args.staged_subs,
            out_root=args.out_root,
            batch_size=args.batch_size,
            incremental=args.incremental,
        )
        print(
            f"[{summary['talent']}] exported {summary['exported_videos']} videos "
            f"({summary['with_subtitle_excerpt']} with zh-TW subs) into {summary['total_batches']} batches "
            f"-> {args.out_root / summary['talent']}"
        )
    conn.close()


if __name__ == "__main__":
    main()
