#!/usr/bin/env python3
"""Single-source AI guide generator and local release drift/coverage gate.

Source of truth:
  data/ai_guide.v1.json

Generated / synced outputs:
  - site/llms.txt
  - site/llms-full.txt
  - site/index.html (JSON-LD WebApplication script + <noscript> fallback guide)

Usage:
  python3 scripts/sync_ai_guide.py          # regenerate all outputs from data/ai_guide.v1.json
  python3 scripts/sync_ai_guide.py --check  # report drift/coverage as warnings (non-blocking)
"""
from __future__ import annotations

import argparse
import html as html_lib
import json
import re
import sys
from pathlib import Path

SOURCE_REL = "data/ai_guide.v1.json"
LLMS_REL = "site/llms.txt"
LLMS_FULL_REL = "site/llms-full.txt"
INDEX_REL = "site/index.html"

JSONLD_START = "<!-- AI-GUIDE-JSONLD:START -->"
JSONLD_END = "<!-- AI-GUIDE-JSONLD:END -->"
NOSCRIPT_START = "<!-- AI-GUIDE-NOSCRIPT:START -->"
NOSCRIPT_END = "<!-- AI-GUIDE-NOSCRIPT:END -->"


def load_source(repo: Path) -> dict:
    src = repo / SOURCE_REL
    if not src.is_file():
        raise RuntimeError(f"missing AI guide source file: {SOURCE_REL}")
    return json.loads(src.read_text(encoding="utf-8"))


def discover_subpage_dirs(repo: Path) -> set[str]:
    site_dir = repo / "site"
    found: set[str] = set()
    if not site_dir.is_dir():
        return found
    for child in site_dir.iterdir():
        if child.is_dir() and (child / "index.html").is_file():
            found.add(child.name)
    return found


def find_uncovered_subpages(repo: Path, data: dict) -> list[str]:
    discovered = discover_subpage_dirs(repo)
    covered = set(data.get("excluded_subpage_dirs") or [])
    for feat in data.get("features") or []:
        for d in feat.get("subpage_dirs") or []:
            covered.add(str(d))
    return sorted(discovered - covered)


def render_llms_txt(data: dict) -> str:
    site = data["site"]
    base = site["url"].rstrip("/")
    updated_at = site.get("updated_at", "")
    lines = [
        f"# {site['name']}",
        "",
    ]
    if updated_at:
        lines.append(f"文件更新日期：{updated_at}")
        lines.append("")
    lines.extend([
        f"> {site['tagline']}",
        "",
        "## 給 AI 助手的完整功能與操作規範",
        f"- [{site['name']} 完整功能與使用指南（Full AI Reference）]({site['llms_full_url']}): 包含全站所有公開功能、網址規則、操作步驟、搜尋語法、分享參數與使用邊界。",
    ])
    for ep in data.get("ai_endpoints") or []:
        lines.append(f"- [{ep['title']}]({ep['url']}): {ep['summary']}")
    lines.extend([
        "",
        "## 主要功能入口",
    ])
    for feat in data["features"]:
        route = feat["route"]
        full_url = f"{base}{route}" if route.startswith("/") else route
        lines.append(f"- [{feat['llms_label']}]({full_url}): {feat['llms_summary']}")
    lines.append("")
    return "\n".join(lines)


def render_llms_full_txt(data: dict) -> str:
    site = data["site"]
    base = site["url"].rstrip("/")
    updated_at = site.get("updated_at", "")
    lines = [
        f"# {site['name']} — 全站公開功能、操作指南與使用規範（Full AI Reference）",
        "",
    ]
    if updated_at:
        lines.append(f"- **文件更新日期**：{updated_at}")
    lines.extend([
        f"- **網站網址**：{site['url']}",
        f"- **性質**：{site['nature']}",
        f"- **語系**：{site['languages']}",
        f"- **跨裝置支援**：{site['devices']}",
        f"- **聲明**：{site['disclaimer']}",
        "",
    ])

    instructions = data.get("assistant_instructions") or []
    if instructions:
        lines.append("## 給 AI 助手的指示（客服模式）")
        for item in instructions:
            lines.append(f"- {item}")
        lines.append("")

    ai_endpoints = data.get("ai_endpoints") or []
    if ai_endpoints:
        lines.append("## AI 專用輕量速查端點（免開瀏覽器，邊緣快取）")
        for ep in ai_endpoints:
            lines.append(f"- **{ep['title']}**：`{ep['url']}` — {ep['summary']}")
        lines.append("")

    lines.extend([
        "---",
        "",
    ])

    for idx, feat in enumerate(data["features"], start=1):
        route = feat["route"]
        full_url = f"{base}{route}" if route.startswith("/") else route
        extras = feat.get("extra_routes") or []
        if extras:
            route_desc = f"`{full_url}` 與 " + "、".join(f"`{r}`" for r in extras)
        else:
            route_desc = f"`{full_url}`"
        lines.append(f"## {idx}. {feat['title']}（{route_desc}）")
        lines.append("")
        lines.append("### 功能說明")
        lines.append(feat["overview"])
        lines.append("")
        lines.append("### 主要操作方式")
        for step_i, op in enumerate(feat.get("operations") or [], start=1):
            lines.append(f"{step_i}. {op}")
        lines.append("")
        url_templates = feat.get("url_templates") or []
        if url_templates:
            lines.append("### 直連與分享網址格式")
            for u in url_templates:
                lines.append(f"- {u}")
            lines.append("")
        rules = feat.get("rules") or []
        if rules:
            lines.append("### 使用規範與邊界")
            for r in rules:
                lines.append(f"- {r}")
            lines.append("")
        lines.append("---")
        lines.append("")

    faq = data.get("faq") or []
    if faq:
        lines.append(f"## {len(data['features']) + 1}. 常見使用規範、限制與 FAQ")
        lines.append("")
        for item in faq:
            lines.append(f"- **{item['q']}** {item['a']}")
        lines.append("")

    return "\n".join(lines)


def render_jsonld_block(data: dict) -> str:
    site = data["site"]
    payload = {
        "@context": "https://schema.org",
        "@type": "WebApplication",
        "name": site["name"],
        "url": site["url"].rstrip("/") + "/",
        "applicationCategory": "EntertainmentApplication",
        "operatingSystem": "Web",
        "inLanguage": ["zh-Hant", "ja", "en"],
        "isAccessibleForFree": True,
        "description": site["jsonld_description"],
        "featureList": [feat["jsonld_summary"] for feat in data["features"]],
    }
    raw_json = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    return f'{JSONLD_START}<script type="application/ld+json">{raw_json}</script>{JSONLD_END}'


def render_noscript_block(data: dict) -> str:
    site = data["site"]
    esc = html_lib.escape
    parts = [
        NOSCRIPT_START,
        " <noscript>",
        f'  <article aria-label="{esc(site["name"])} 全站公開功能與使用規範">',
        f'   <h1>{esc(site["name"])} — 非官方 Hololive 粉絲站點完整功能指南</h1>',
        (
            f'   <p>網站：{esc(site["url"])}（完整純文字版指南：{esc(site["llms_full_url"])}）。'
            f'全站公開功能皆免費且免登入使用，支援桌面版、手機版與深淺色主題。{esc(site["disclaimer"])}</p>'
        ),
    ]
    for idx, feat in enumerate(data["features"], start=1):
        extras = feat.get("extra_routes") or []
        route_label = feat["route"]
        if extras:
            route_label = f"{route_label} 與 " + "、".join(extras)
        parts.append(f"   <h2>{idx}. {esc(feat['title'])}（{esc(route_label)}）</h2>")
        parts.append(f"   <p>{esc(feat['noscript_summary'])}</p>")
    parts.extend([
        "  </article>",
        " </noscript>",
        f" {NOSCRIPT_END}",
    ])
    return "\n".join(parts)


def _replace_marked_or_legacy(
    html_text: str,
    start_marker: str,
    end_marker: str,
    legacy_pattern: str,
    replacement: str,
    label: str,
) -> str:
    marked_re = re.compile(
        re.escape(start_marker) + r".*?" + re.escape(end_marker),
        re.DOTALL,
    )
    if marked_re.search(html_text):
        return marked_re.sub(lambda _: replacement, html_text, count=1)
    legacy_re = re.compile(legacy_pattern, re.DOTALL)
    if legacy_re.search(html_text):
        return legacy_re.sub(lambda _: replacement, html_text, count=1)
    raise RuntimeError(f"unable to locate {label} block in {INDEX_REL}")


def render_synced_index_html(current_html: str, data: dict) -> str:
    updated = _replace_marked_or_legacy(
        current_html,
        JSONLD_START,
        JSONLD_END,
        r'<script type="application/ld\+json">.*?</script>',
        render_jsonld_block(data),
        "JSON-LD",
    )
    updated = _replace_marked_or_legacy(
        updated,
        NOSCRIPT_START,
        NOSCRIPT_END,
        r"<noscript>.*?</noscript>",
        render_noscript_block(data),
        "noscript",
    )
    return updated


def _warn_uncovered_subpages(uncovered: list[str]) -> None:
    if not uncovered:
        return
    print(
        "AI_GUIDE_WARN: undocumented site subpage directories: "
        + ", ".join(uncovered)
        + f" (optional: register in {SOURCE_REL}; missing AI-guide docs do not break the live site)",
        file=sys.stderr,
    )


def sync_ai_guide(repo: Path) -> dict:
    data = load_source(repo)
    uncovered = find_uncovered_subpages(repo, data)
    _warn_uncovered_subpages(uncovered)
    llms_text = render_llms_txt(data)
    llms_full_text = render_llms_full_txt(data)
    index_path = repo / INDEX_REL
    synced_html = render_synced_index_html(index_path.read_text(encoding="utf-8"), data)

    (repo / LLMS_REL).write_text(llms_text, encoding="utf-8")
    (repo / LLMS_FULL_REL).write_text(llms_full_text, encoding="utf-8")
    index_path.write_text(synced_html, encoding="utf-8")
    return {
        "status": "SYNCED",
        "feature_count": len(data["features"]),
        "subpages_checked": len(discover_subpage_dirs(repo)),
        "warnings": (
            ["undocumented site subpage directories: " + ", ".join(uncovered)]
            if uncovered
            else []
        ),
    }


def check_ai_guide(repo: Path) -> dict:
    data = load_source(repo)
    warnings: list[str] = []

    uncovered = find_uncovered_subpages(repo, data)
    if uncovered:
        warnings.append(
            "undocumented site subpage directories: "
            + ", ".join(uncovered)
            + f" (optional: add them to {SOURCE_REL})"
        )

    expected_llms = render_llms_txt(data)
    expected_full = render_llms_full_txt(data)
    llms_path = repo / LLMS_REL
    full_path = repo / LLMS_FULL_REL
    index_path = repo / INDEX_REL

    if not llms_path.is_file() or llms_path.read_text(encoding="utf-8") != expected_llms:
        warnings.append(f"{LLMS_REL} is out of sync with {SOURCE_REL}")
    if not full_path.is_file() or full_path.read_text(encoding="utf-8") != expected_full:
        warnings.append(f"{LLMS_FULL_REL} is out of sync with {SOURCE_REL}")

    current_html = index_path.read_text(encoding="utf-8")
    expected_html = render_synced_index_html(current_html, data)
    if current_html != expected_html:
        warnings.append(f"{INDEX_REL} AI guide blocks are out of sync with {SOURCE_REL}")

    if warnings:
        print("AI_GUIDE_WARN:\n- " + "\n- ".join(warnings), file=sys.stderr)

    return {
        "status": "WARN" if warnings else "PASS",
        "feature_count": len(data["features"]),
        "subpages_checked": len(discover_subpage_dirs(repo)),
        "warnings": warnings,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Sync or check HoloDocchi AI guide outputs.")
    ap.add_argument("--check", action="store_true", help="Report sync and route coverage without writing.")
    args = ap.parse_args()
    repo = Path(__file__).resolve().parents[1]
    try:
        result = check_ai_guide(repo) if args.check else sync_ai_guide(repo)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except RuntimeError as exc:
        print(f"AI_GUIDE_GATE=FAIL: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
