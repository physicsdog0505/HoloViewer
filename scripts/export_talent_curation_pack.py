#!/usr/bin/env python3
"""Export a Talent's full video metadata + zh-TW subtitle excerpts into clean
batches for outsourced Gemini curation (Google Drive / Scheduled Action).
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
from pathlib import Path
from typing import Any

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
DEFAULT_OUT_DIR = Path("/Users/hsuhsunshun/Holodocchi-Antigravity-Translation/working/ayame-curation-pack")
AYAME_CHANNEL_ID = "UC7fk0CB07ly8oSl0aqKkqFg"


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
    # Strip boilerplate URLs/hashtags noise while keeping top lines with game/collab info
    lines = [ln.strip() for ln in desc.splitlines() if ln.strip()]
    kept: list[str] = []
    for ln in lines[:12]:
        if any(skip in ln for skip in ["Twitter", "メンバーシップ", "ホロライブ公式", "グッズ", "規約", "ガイドライン"]):
            continue
        kept.append(ln)
    return " | ".join(kept)[:320]


def build_curation_prompt(batches: list[dict[str, Any]]) -> str:
    batch_lines = "\n".join(
        f"- `{b['batch_id']}`：`{b['input_file']}`（{b['count']} 支｜{b['date_range']}）→ 輸出 `outputs/{b['output_file']}`"
        for b in batches
    )
    return f"""# 百鬼大小姐專區（百鬼あやめ）全歷史影片分類與整理外包任務指令

你正在協助 **HoloDocchi「百鬼大小姐專區」** 進行 2018–2026 全歷史影片的精準分類、遊戲名稱正規化、連動成員核對與單集一句話看點整理。

## 為什麼需要你處理？
先前的關鍵字規則會把「雜談」誤判為「遊戲」（例如把括號裡的梗當成一款單集遊戲）、也會把部分「遊戲實況」誤判成雜談，且描述欄常有固定連結造成連動成員誤判。
這份資料包已經附上每支影片的 **YouTube 標題、說明欄重點、時長，以及已翻譯完成的繁體中文字幕開場／中段摘錄**，請你根據「實際影片內容」做 100% 語意判斷！

---

## 資料夾結構與工作方式
- `batches/`：共 {len(batches)} 個批次檔（每批約 45–60 支影片）
- `outputs/`：請將每個完成批次的結果 JSON 上傳至此資料夾
- `QUEUE.json`：批次總清單

### 批次清單
{batch_lines}

---

## 嚴格分類與輸出規範（必讀）

### 1. 主分類 `category`（只能選以下 8 種之一）
**直播 VOD（會出現在專區直播分頁）**：
- `game`：**確實有在玩電子遊戲／桌遊／測驗遊戲** 的直播。
- `zatsudan`：雜談、閒聊、朝活、晩酌、讀 SC、食レポ／開箱、工商介紹、回顧感想、書法／繪畫等非遊戲單人談話直播。
- `singing`：歌枠、耐久歌回、歌回接力、3D LIVE、生日／週年演唱會（以唱歌為主）。
- `event`：非歌回型的重大紀念／企劃（生日倒數、週年倒數、新衣裝發表、3D 披露、凸待、同時視聽 Watchalong、大型非遊戲連動企劃）。

**頻道非直播作品（僅顯示於專區音樂／非直播分頁，不混入 VOD）**：
- `music_original`：原創曲 MV（如《宵の余、良い！》、《夢花火》、《melting》、《花吹雪》）。
- `music_cover`：翻唱曲 MV（歌ってみた）。
- `non_live_special`：非直播特別影片（例如 3D LIVE 單曲剪輯、聖誕短片）。
- `shorts`：YouTube Shorts 直式短片。

### 2. 遊戲欄位規範（極重要！徹底杜絕假遊戲！）
- **若 `category !== "game"`**：`game_id`、`game_name`、`game_genre` **一律必須為 `null`**！絕不可把雜談括號標籤（如 `【おはなし】`、`【母なきり】`、`【雑談】`、`【謹賀新年】`）當成遊戲。
- **若 `category === "game"`**：
  - 同一款遊戲（跨年份、跨日文／英文／縮寫標題）**必須統一使用相同的 `game_id` 與繁體中文 `game_name`**！
  - 常用標準對照表（請優先沿用，新遊戲比照小寫英文 kebab-case slug 命名）：
    - `valorant` → `VALORANT 特戰英豪` (`fps`)
    - `apex` → `Apex Legends` (`fps`)
    - `minecraft` → `Minecraft` (`sandbox`)
    - `vcr-rust` → `VCR RUST / RUST` (`survival`)
    - `mario-kart` → `瑪利歐賽車 8DX / 世界` (`nintendo`)
    - `splatoon` → `漆彈大作戰 Splatoon` (`nintendo`)
    - `monster-hunter` → `魔物獵人 Monster Hunter` (`action`)
    - `fall-guys` → `Fall Guys 糖豆人` (`party`)
    - `among-us` → `Among Us` (`party`)
    - `resident-evil` → `惡靈古堡 Resident Evil` (`horror`)
    - `papers-please` → `Papers, Please` (`indie`)
    - `repo` → `R.E.P.O.` (`horror`)
    - `fast-food-sim` → `Fast Food Simulator` (`indie`)
    - `dave-the-diver` → `潛水員戴夫 DAVE THE DIVER` (`indie`)
    - `pokemon` → `寶可夢 Pokémon` (`nintendo`)
    - `animal-crossing` → `集合啦！動物森友會` (`nintendo`)
    - `mario-tennis` → `瑪利歐網球` (`nintendo`)
    - `street-fighter-6` → `快打旋風 6` (`action`)
    - `palworld` → `幻獸帕魯 Palworld` (`survival`)
    - `7dtd` → `7 Days to Die` (`survival`)
    - `mahjong` → `雀魂／麻將` (`party`)
    - `sekiro` → `隻狼 SEKIRO` (`action`)
    - `elden-ring` → `艾爾登法環 Elden Ring` (`action`)
    - `genshin` → `原神 Genshin Impact` (`action`)
    - `phasmophobia` → `恐鬼症 Phasmophobia` (`horror`)
    - `dead-by-daylight` → `黎明死線 Dead by Daylight` (`horror`)
    - `lethal-company` → `Lethal Company` (`horror`)
    - `exit-8` → `8號出口／8號月台` (`horror`)
  - `game_genre` 只能選：`fps` | `horror` | `nintendo` | `sandbox` | `party` | `action` | `survival` | `indie` | `other`。

### 3. 其他欄位規範
- `sub_tags`（字串陣列，1–2 個繁體中文短標籤）：
  - 雜談推薦：`日常閒聊`、`貓咪日常`、`吃播／晩酌`、`朝活`、`慶祝回顧`、`工商／企劃`、`家族趣事`
  - 歌回推薦：`一般歌回`、`耐久／接力`、`3D LIVE／紀念`
  - 企劃推薦：`生日／週年`、`新衣裝／3D`、`同時視聽`、`凸待`、`特別企劃`
  - 遊戲推薦：`單人實況`、`多人連動`、`大賽／活動`、`初見`（選填）
- `is_milestone`（boolean）：是否為重要里程碑（出道、週年、生日、新衣裝、3D、訂閱紀念、重大發表）。
- `collabs`（字串陣列）：**僅列出該場實際同台連動／語音參與的 hololive 成員 ID**（不要把單純在雜談提到、或說明欄固定連結的成員放進來）。常用 ID：`subaru`, `mio`, `fubuki`, `shion`, `aqua`, `choco`, `okayu`, `korone`, `roboco`, `miko`, `suisei`, `sora`, `azki`, `matsuri`, `haato`, `aki`, `pekora`, `marine`, `flare`, `noel`, `kanata`, `watame`, `towa`, `luna`, `lamy`, `nene`, `botan`, `polka`, `laplus`, `lui`, `koyori`, `chloe`, `iroha`, `ao`, `kanade`, `ririka`, `raden`, `hajime`, `vivi`, `riona`, `niko`, `su`, `chihaya`。無連動請填 `[]`。
- `summary_zh`（字串，18–40 字繁體中文）：一句話看點摘要，讓粉絲一看就知道這場在幹嘛（台灣 VTuber 社群用語，自然不生硬）。

---

## 輸出 JSON 格式（每個批次檔皆為標準 JSON）

```json
{{
  "batch_id": "batch_01",
  "items": [
    {{
      "video_id": "PF_SyyzvJKY",
      "category": "event",
      "sub_tags": ["生日／週年", "同時視聽"],
      "game_id": null,
      "game_name": null,
      "game_genre": null,
      "is_milestone": true,
      "collabs": [],
      "summary_zh": "2026 百鬼生誕祭特別回，與百鬼組一起欣賞生日祝福剪輯並分享近況。"
    }}
  ]
}}
```

## 執行指令（可直接貼給 Gemini 任務模式／排程）
請檢查 `QUEUE.json` 與 `outputs/` 資料夾，找出尚未完成的最前面 1–2 個批次（`batches/batch_XX_*.json`），逐支閱讀每筆影片的標題、說明欄與繁中字幕摘錄，依照上述規範完成分類與摘要，將合法 JSON 存成對應的 `outputs/batch_XX_curated.json` 上傳至 `outputs/` 資料夾。務必確保輸入批次中的每一支 `video_id` 都有 1:1 對應輸出、不可遺漏。
"""


def main() -> None:
    parser = argparse.ArgumentParser(description="Export Ayame curation pack for outsourced Gemini classification.")
    parser.add_argument("--sqlite", type=Path, default=DEFAULT_SQLITE)
    parser.add_argument("--staged-subs", type=Path, default=DEFAULT_STAGED_SUBS)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--batch-size", type=int, default=55)
    args = parser.parse_args()

    conn = sqlite3.connect(str(args.sqlite))
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        """
        SELECT video_id, title, description, published_at, duration
        FROM videos
        WHERE channel_id = ?
        ORDER BY published_at DESC
        """,
        (AYAME_CHANNEL_ID,),
    ).fetchall()
    conn.close()

    records: list[dict[str, Any]] = []
    with_excerpt = 0
    for r in rows:
        vid = r["video_id"]
        sub_path = args.staged_subs / f"{vid}.json"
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

    out_dir = args.out_dir
    batches_dir = out_dir / "batches"
    outputs_dir = out_dir / "outputs"
    batches_dir.mkdir(parents=True, exist_ok=True)
    outputs_dir.mkdir(parents=True, exist_ok=True)

    queue_entries: list[dict[str, Any]] = []
    for idx in range(0, len(records), args.batch_size):
        chunk = records[idx : idx + args.batch_size]
        bnum = (idx // args.batch_size) + 1
        bid = f"batch_{bnum:02d}"
        d_new = chunk[0]["date"]
        d_old = chunk[-1]["date"]
        in_name = f"{bid}_{d_old[:4]}-{d_new[:4]}.json"
        out_name = f"{bid}_curated.json"
        (batches_dir / in_name).write_text(
            json.dumps({"batch_id": bid, "count": len(chunk), "items": chunk}, ensure_ascii=False, indent=2),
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

    (out_dir / "QUEUE.json").write_text(
        json.dumps(
            {
                "talent": "ayame",
                "channel_id": AYAME_CHANNEL_ID,
                "total_videos": len(records),
                "with_subtitle_excerpt": with_excerpt,
                "total_batches": len(queue_entries),
                "batches": queue_entries,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    (out_dir / "CURATION_PROMPT.md").write_text(build_curation_prompt(queue_entries), encoding="utf-8")

    print(f"Exported {len(records)} Ayame videos ({with_excerpt} with zh-TW subtitle excerpts) into {len(queue_entries)} batches at {out_dir}")
    for q in queue_entries:
        print(f"  {q['batch_id']}: {q['count']:2d} videos ({q['date_range']}) -> {q['input_file']}")


if __name__ == "__main__":
    main()
