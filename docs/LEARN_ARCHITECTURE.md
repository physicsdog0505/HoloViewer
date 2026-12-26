# HoloDocchi Japanese Learning (`/learn/`) — System Architecture & Ops Guide

This document describes the production architecture, runtime boundaries, mobile UX design, cross-agent content pipeline, and deployment commands for the **HoloDocchi Japanese Learning MVP** (`https://holodocchi.com/learn/`).

For the lesson JSON schema and cross-agent authoring contract (Antigravity / GPT / Grok), see [LEARN_AUTHORING_SPEC.md](LEARN_AUTHORING_SPEC.md).

---

## 1. High-Level Architecture

The feature uses a **decoupled dual-worker static architecture** on Cloudflare Workers Static Assets with **zero D1 / backend database writes** and **zero coupling to `vod-subtitles-static` or `viewer-standalone.js`**:

```text
[User Phone / Desktop Browser]
        │
        ├── GET https://holodocchi.com/learn/
        │       └── Worker: holoviewer-public (cloudflare/wrangler.json → site/)
        │           ├── site/learn/index.html
        │           ├── site/assets/learn-core.js   (pure state/sync/filter helpers)
        │           ├── site/assets/learn.js        (DOM + YouTube IFrame + Web Speech TTS)
        │           ├── site/assets/learn.css       (mobile-first 100dvh portrait UI)
        │           ├── site/assets/config.js       (registers japaneseLearning endpoints)
        │           └── site/_headers               (CSP connect-src whitelist)
        │
        ├── GET https://holoviewer-learn-static-assets.singlebagel.workers.dev/data/*
        │       └── Worker: holoviewer-learn-static-assets (cloudflare/learn-static-assets.wrangler.json → learn-static/)
        │           ├── learn-static/_headers                     (CORS: Access-Control-Allow-Origin: *)
        │           ├── learn-static/data/textbook/index.json     (8-week / 16-unit N5 syllabus, weeks & totals)
        │           ├── learn-static/data/textbook/units/unit-0..15.json (40 core vocab + 20+ listening phrases + 4 patterns/unit)
        │           ├── learn-static/data/textbook/reference/*.json (kana, IME, loanwords permanent guides)
        │           ├── learn-static/data/learn/index.json        (catalog, 8-week curriculum map, situations, topics)
        │           ├── learn-static/data/learn/lessons/*.json    (self-contained per-lesson curriculum + karaoke tokens)
        │           └── learn-static/data/learn/notebooklm-pack.md (table-free Markdown export for NotebookLM)
        │
        └── YouTube IFrame Player API (https://www.youtube.com/iframe_api)
                └── Plays original livestream segments with playsinline=1 at 1.0x speed
```

### Key Architectural Boundaries
- **Homepage entry**: Only the `"自訂觀看"` card inside the homepage `"觀看方式"` (`.feature-row`) in `site/index.html` is replaced with `"日文學習"` (`/learn/`). Desktop `.rail-nav`, mobile `#mobileNav`, and `.mobile-bottom-dock` remain unchanged.
- **Independent lesson updates**: Adding or editing lessons only requires deploying `holoviewer-learn-static-assets`; `holoviewer-public` (`holodocchi.com`) does not need to be redeployed.
- **Security & hygiene**:
  - `learn-core.js` and `learn.js` use pure DOM creation (`document.createElement` + `textContent`) with zero `innerHTML`, `eval`, or `document.write`.
  - `site/_headers` explicitly whitelists `https://holoviewer-learn-static-assets.singlebagel.workers.dev` in `connect-src`.
  - `learn-static/_headers` serves `Access-Control-Allow-Origin: *` so both `holodocchi.com` and future standalone quiz/study web apps or NotebookLM URL imports can read the same static assets.

---

## 2. Mobile Portrait Learning UX (`site/learn/`)

When opening a lesson (`?lesson=<id>`), `body.learn-lesson-active` locks the viewport to `100dvh` and hides `.mobile-bottom-dock` and `.feedback-fab-root` to maximize vertical reading space.

| Feature | Implementation Detail |
| --- | --- |
| **Shared Playback State** | Switching between **字幕**, **學習**, and **整段複聽** reuses the same YouTube IFrame instance (`playsinline: 1`) without resetting progress. |
| **Subtitle Mode (Default: 日文)** | Toggle order is **日文 \| 中日** (Japanese-only or bilingual Japanese+Traditional Chinese). Both modes render word-level `.karaoke-token` spans on the Japanese line updated every 60ms. Active rows smoothly center inside `#lessonContentScroll` (`computeCenteredScrollTop`) without shifting the outer iOS viewport. |
| **Clip-End Auto-Pause** | Reaching `meta.clip_end` in normal subtitle/study playback automatically pauses the livestream (`shouldAutoPauseAtClipEnd`) and offers inline **從頭重播** / **整段原速複聽** actions. |
| **Study Card Mode** | Follow-video auto-advances cards at `anchor_sec`. Tapping **上一張 / 下一張** enters manual browsing without interrupting playback and reveals **跟回影片**. Each card displays: Live Quote → Full Sentence Breakdown → Vocab Table → Grammar Points → Daily Examples (visually separated from live quote). |
| **▶ 聽這句 (Single-Tap Safe)** | Seeks to `listen_start` at `1.0x`, sets an async seek grace guard (`seekGuardUntil`) so stale `getCurrentTime()` values never trigger premature pauses, and auto-pauses at `listen_end`. Live quote text also highlights word-by-word in sync. |
| **🔊 Japanese TTS Pronunciation** | Uses native browser `window.speechSynthesis` (`ja-JP`, `0.85–0.88x`) on Live Quote (`清楚朗讀`, with `onboundary` + smooth character-sweep fallback for iOS Safari), every Breakdown chunk, every Vocab item, and every Daily Example. Automatically pauses YouTube playback when triggered. |
| **整段複聽 (Full Review)** | Seeks to `clip_start` at `1.0x`, hides subtitles and study cards, auto-pauses at `clip_end`, and offers **從頭再聽一次** / **切回字幕** / **切回學習**. |

---

## 3. Cross-Agent Content Pipeline (`scripts/`)

Any model or human editor (Antigravity, GPT/Codex, Grok) can participate via the file-based JSON contract:

1. **Candidate Extraction (`scripts/learn_pick_candidates.py`)**:
   - Reads a local transcript corpus and stream catalog SQLite DB (passed via `--catalog-db` / `--corpus-dir`, read-only), measures speaking speed (`chars_per_sec`), and optionally fetches YouTube `json3` word-level timestamps via `yt-dlp --write-auto-sub --sub-format json3`.
2. **Lesson Authoring (`docs/LEARN_AUTHORING_SPEC.md`)**:
   - Converts a candidate packet into `learn-static/data/learn/lessons/<lesson-id>.json`.
3. **Quality Gate (`scripts/learn_validate.py`)**:
   - Validates schema completeness, monotonic non-overlapping subtitle/card timestamps, exact karaoke `tokens` text alignment with `ja`, and rejects dead tails (`clip_end - last_subtitle.end > 5.0s`).
4. **Index & NotebookLM Pack Generation**:
   - `scripts/learn_build_index.py`: deterministically builds `learn-static/data/learn/index.json` (levels, members, situations, topics, search text).
   - `scripts/learn_export_notebooklm.py`: exports all lessons (+ optional foundation Markdown) into a table-free Markdown pack (`learn-static/data/learn/notebooklm-pack.md`) ready for NotebookLM Website import or Interactive Sites generation.

---

## 4. Verification & Deployment Runbook

### Run Offline Verification
```bash
python3 scripts/learn_validate.py learn-static/data/learn/lessons
python3 scripts/learn_build_index.py
python3 -m unittest test_japanese_learning_mvp.py test_public_repo_hygiene.py -v
```

### Deploy Lesson Assets Only (New/Updated Lessons)
```bash
npx wrangler deploy --config cloudflare/learn-static-assets.wrangler.json
```

### Deploy Main Frontend (`holodocchi.com` UI / Config / CSP Changes)
```bash
npx wrangler deploy --config cloudflare/wrangler.json
```

### Post-Deploy Smoke Check
```bash
curl -s -o /dev/null -w "site_learn:%{http_code} " https://holodocchi.com/learn/
curl -s -o /dev/null -w "assets_index:%{http_code}\n" https://holoviewer-learn-static-assets.singlebagel.workers.dev/data/learn/index.json
```
