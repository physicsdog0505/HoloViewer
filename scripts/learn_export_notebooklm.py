#!/usr/bin/env python3
"""Export all validated Holodocchi Japanese lessons into a clean, table-free Markdown pack for NotebookLM."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from learn_build_index import LEVEL_RANK


def export_markdown(lessons_dir: Path, extra_md: Path | None = None) -> str:
    lesson_files = sorted(lessons_dir.glob("*.json"))
    lessons = [json.loads(p.read_text(encoding="utf-8")) for p in lesson_files]
    lessons.sort(key=lambda d: (LEVEL_RANK.get(d["meta"]["level"], 99), d["id"]))

    lines: list[str] = [
        "# Holodocchi 日文零基礎 × 8 週（16 單元）直播實戰整合教材包（NotebookLM 專用）",
        "",
        f"這份教材整合了 8 週 16 單元 N5 基礎教材與 {len(lessons)} 堂 Hololive 成員真實雜談原片課。",
        "所有內容採直式清單格式（不使用寬表格），方便在手機上閱讀與生成手機版互動網頁。",
        "",
    ]

    tb_dir = lessons_dir.parents[1] / "textbook"
    tb_index_file = tb_dir / "index.json"
    if tb_index_file.is_file():
        tb_index = json.loads(tb_index_file.read_text(encoding="utf-8"))
        lines.append("## Part 1：8 週（16 單元）核心單字・盲聽片語・基礎文法")
        lines.append("")
        for u_meta in tb_index.get("units", []):
            u_path = tb_dir / "units" / f"{u_meta['id']}.json"
            if not u_path.is_file():
                continue
            unit = json.loads(u_path.read_text(encoding="utf-8"))
            wk_str = f"Week {unit['week']} · " if unit.get("week") else ""
            lines.append(f"### {wk_str}{unit['badge']}：{unit['title']}")
            lines.append(f"- 程度：{unit['level']}")
            lines.append(f"- 學習目標：{unit['can_do']}")
            lines.append(f"- 單元連結：https://holodocchi.com/textbook/?unit={unit['id']}")
            lines.append("")
            lines.append("#### 核心單字：")
            for grp in unit.get("vocab_groups", []):
                lines.append(f"- 【{grp['title']}】")
                for it in grp.get("items", []):
                    lines.append(f"  - {it['word']}（{it['reading']}，{it['pos']}）：{it['meaning']}")
            lines.append("")
            if unit.get("listening_phrases"):
                lines.append("#### 用耳聽懂：直播高頻片語：")
                for lp in unit["listening_phrases"]:
                    lines.append(f"- [{lp.get('category', '高頻')}] {lp['ja']}（{lp['reading']}）→ {lp['zh']}")
                lines.append("")
            lines.append("#### 核心句型：")
            for pat in unit.get("patterns", []):
                lines.append(f"- {pat['formula']}（{pat['meaning']}）：{pat['explanation']}")
            lines.append("")
        lines.append("---")
        lines.append("")
    elif extra_md and extra_md.is_file():
        lines.append("## Part 1：零基礎核心文法與單字入門")
        lines.append("")
        lines.append(extra_md.read_text(encoding="utf-8").strip())
        lines.append("")
        lines.append("---")
        lines.append("")

    lines.append(f"## Part 2：Holodocchi {len(lessons)} 堂真實雜談原片課")
    lines.append("")

    for idx, lesson in enumerate(lessons, 1):
        meta = lesson["meta"]
        url = f"https://holodocchi.com/learn/?lesson={lesson['id']}"
        lines.append(f"### 第 {idx} 課：{meta['title']}")
        lines.append(f"- 程度：{meta['level_label']}")
        lines.append(f"- 成員：{meta['member_name']}（{meta.get('member_nickname', '')}）")
        lines.append(f"- 片長：{meta.get('duration_sec', 0)} 秒")
        if meta.get("learning_outcome"):
            lines.append(f"- 學習成果：{meta['learning_outcome']}")
        lines.append(f"- 原片練習連結：{url}")
        lines.append(f"- 橋段大意：{meta.get('summary', '')}")
        lines.append("")

        for c_idx, card in enumerate(lesson.get("cards", []), 1):
            lines.append(f"#### 重點卡 {c_idx}：{card['title']}")
            lines.append(f"- 直播原句（日文）：{card['quote_ja']}")
            if card.get("quote_reading"):
                lines.append(f"- 讀音：{card['quote_reading']}")
            lines.append(f"- 中文意思：{card['quote_zh']}")

            if card.get("breakdown"):
                lines.append("- 整句結構拆解：")
                for b in card["breakdown"]:
                    lines.append(f"  - {b['chunk']}（{b.get('reading', '')}）[{b.get('role', '')}]：{b['meaning']}")

            if card.get("vocab"):
                lines.append("- 本句單字：")
                for v in card["vocab"]:
                    lines.append(f"  - {v['word']}（{v.get('reading', '')}，{v.get('pos', '')}）：{v['meaning']}")

            if card.get("grammar"):
                lines.append("- 文法重點：")
                for g in card["grammar"]:
                    lines.append(f"  - {g['pattern']}（{g['meaning']}）：{g['explanation']}")

            if card.get("daily_examples"):
                lines.append("- 日常延伸例句：")
                for ex in card["daily_examples"]:
                    lines.append(f"  - {ex['ja']}（{ex.get('reading', '')}）→ {ex['zh']}")
            lines.append("")

        lines.append("---")
        lines.append("")

    return "\n".join(lines).strip() + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Export Holodocchi lessons to a NotebookLM Markdown pack.")
    parser.add_argument("--lessons-dir", type=Path, default=Path("learn-static/data/learn/lessons"))
    parser.add_argument("--extra-md", type=Path, help="Optional extra foundational Markdown file to prepend")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()

    md = export_markdown(args.lessons_dir, args.extra_md)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(md, encoding="utf-8")
    print(f"Exported {args.out} ({len(md)} chars)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
