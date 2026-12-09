# HoloDocchi Japanese Learning — Cross-Agent Authoring Spec (v1)

This specification defines the **provider-agnostic JSON contract** for authoring Japanese learning lessons for HoloDocchi (`/learn/`). Any agent (Antigravity, GPT/Codex, Grok, or a human editor) can read a `candidate.json` packet and produce a `lesson.json` that passes `scripts/learn_validate.py`.

## 1. Difficulty Levels

| Level ID | Label | Target Speaking Rate | Clip Length | Vocab Target | Grammar Target | Style |
| --- | --- | --- | --- | --- | --- | --- |
| `zero` | `零基礎入門` (Lv.0) | ~2.0–4.3 chars/s | 45–75s | 8–15 words | 2–5 core patterns | Short sentences, high-frequency daily words, minimal backstory |
| `basic` | `基礎日常` (Lv.1) | ~4.0–5.5 chars/s | 50–90s | 12–22 words | 4–7 core patterns | Complete mini-story arc with natural spoken contractions |
| `natural` | `自然雜談` (Lv.2) | >5.0 chars/s | 60–120s | 15–30 words | 5–10 patterns | Fast banter, multi-speaker collab, or playful retorts |

## 2. Pipeline Workflow (4 Stages)

1. **Candidate Extraction (`scripts/learn_pick_candidates.py`)**:
   - Scans local transcript corpus + stream catalog DB (passed via CLI flags) and exports `candidate.json` containing the raw segment text, measured speaking speed (`chars_per_sec`), and optional YouTube `json3` word-level timestamps (`words[]`).
2. **Lesson Authoring (Any Agent: Antigravity / GPT / Grok)**:
   - Reads `candidate.json` + this spec and writes `learn-static/data/learn/lessons/<lesson-id>.json`.
   - Must correct obvious ASR homophone errors against real context/audio (e.g., `秋症` → `飽き性`).
   - Must preserve accurate timestamps and align karaoke `tokens[]` to the cleaned `ja` subtitle text.
3. **Deterministic Quality Gate (`scripts/learn_validate.py`)**:
   - Validates JSON schema, monotonic non-overlapping timestamps, karaoke token alignment, full sentence breakdown, vocab list, grammar list, and daily example separation.
4. **Index Assembly (`scripts/learn_build_index.py`)**:
   - Reads all validated `lessons/*.json` and deterministically regenerates `learn-static/data/learn/index.json` (including `situations`, `topics`, `members`, `levels`, and `search_text`).

## 3. Required `lesson.json` Structure

```json
{
  "version": 1,
  "id": "member-short-slug",
  "meta": {
    "title": "吸引人的烤肉風中文標題",
    "summary": "2–3 句橋段大意（起承轉合）",
    "member_id": "subaru | ayame | roboco | pekora",
    "member_name": "大空スバル",
    "member_nickname": "486",
    "member_accent": "#3b8bc4",
    "level": "zero | basic | natural",
    "level_label": "零基礎入門",
    "video_id": "11-char YouTube ID",
    "video_title": "Original stream title",
    "clip_start": 360,
    "clip_end": 425,
    "duration_sec": 65,
    "vocab_count": 11,
    "grammar_count": 4,
    "learning_outcome": "一句話說明學完這課會學到什麼",
    "learning_goals": ["具體目標 1", "具體目標 2", "具體目標 3"],
    "situations": [
      { "id": "daily-chat", "title": "聊生活與季節", "description": "...", "usage_note": "本課用法差異說明" }
    ],
    "topics": [
      { "id": "time-countdown", "title": "あと～（再過多久）", "description": "...", "usage_note": "本課用法差異說明" }
    ],
    "key_points": ["あと3日", "忙しい", "毎年"],
    "verification_note": "人工核對備註"
  },
  "subtitles": [
    {
      "id": "s1",
      "start": 360.5,
      "end": 365.2,
      "speaker": "大空スバル",
      "ja": "最近ね、忙しいね。",
      "zh": "最近啊，好忙喔。",
      "tokens": [
        { "text": "最近ね、", "start": 360.5, "end": 362.1 },
        { "text": "忙しいね。", "start": 362.1, "end": 365.2 }
      ]
    }
  ],
  "cards": [
    {
      "id": "c1",
      "anchor_sec": 360.5,
      "listen_start": 360.5,
      "listen_end": 365.2,
      "title": "卡片標題",
      "quote_ja": "最近ね、忙しいね。",
      "quote_reading": "さいきん ね、いそがしい ね。",
      "quote_zh": "最近啊，好忙喔。",
      "breakdown": [
        { "chunk": "最近ね", "reading": "さいきん ね", "role": "時間副詞", "meaning": "最近啊" }
      ],
      "vocab": [
        { "word": "最近", "reading": "さいきん", "pos": "名詞", "meaning": "最近" }
      ],
      "grammar": [
        { "pattern": "～ね", "meaning": "…呢、…喔", "explanation": "向對方尋求共鳴的語尾。" }
      ],
      "daily_examples": [
        { "ja": "今週はちょっと忙しいです。", "reading": "こんしゅう は ちょっと いそがしい です。", "zh": "這週有點忙。" }
      ]
    }
  ]
}
```

## 4. Authoring Rules (Non-Negotiable)

1. **Zero mystery words**: Every content chunk in `quote_ja` must appear in `breakdown[]` in sentence order.
2. **Clear quote vs example separation**: `quote_ja` is strictly the live stream line; `daily_examples[]` are everyday extensions and must never be mixed into `quote_ja`.
3. **Karaoke token integrity**: When `tokens[]` is present, each token must satisfy `start < end`, tokens must be ordered monotonically, and concatenating `token.text` should match `ja` (ignoring whitespace).
4. **Honest verification**: Mark unverified drafts clearly in `verification_note` until a human listens against the original video.
