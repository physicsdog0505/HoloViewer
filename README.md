# HoloDocchi

> **繁體中文 / English**  
> HoloDocchi 是一個非官方 Hololive 粉絲專案，整合直播發現、歷史直播瀏覽、24×24 自由多視角觀看、同時視聽、音樂歌回專區、推し專區、PTT 專串閱讀、字幕、日文學習與日報內容。  
> HoloDocchi is an unofficial Hololive fan project for livestream discovery, historical browsing, 24×24 custom multi-view playback, watchalong experiences, music/karaoke archive, talent zones, PTT discussion timelines, subtitles, Japanese learning, and daily digest content.

**網站 / Website:** https://holodocchi.com  
**討論與許願社群 / Discord Community:** https://discord.gg/YmUbDVNb5M  
**技術手冊 / Technical handbook:** [設計、可重現方法與失敗紀錄 / Design, reproducibility and failed approaches](handbook/README.md)

> [!IMPORTANT]
> 本專案與 COVER Corp.、hololive production、YouTube、Google、PTT 均無隸屬、授權、背書或官方合作關係。  
> This project is not affiliated with, endorsed by, sponsored by, or operated by COVER Corp., hololive production, YouTube, Google, or PTT.

---

## 目錄 / Table of Contents

### 繁體中文
- [HoloDocchi 是什麼](#holodocchi-是什麼)
- [目前功能與頁面總覽](#目前功能與頁面總覽)
- [目錄導覽與本地開發](#目錄導覽與本地開發)
- [為什麼架構長這樣](#為什麼架構長這樣)
- [資料怎麼處理](#資料怎麼處理)
- [資料來源與資料面](#資料來源與資料面)
- [隱私與安全邊界](#隱私與安全邊界)
- [授權與第三方內容](#授權與第三方內容)

### English
- [What HoloDocchi is](#what-holodocchi-is)
- [Current features and route overview](#current-features-and-route-overview)
- [Repository map and quick start](#repository-map-and-quick-start)
- [Why the architecture looks like this](#why-the-architecture-looks-like-this)
- [How data is handled](#how-data-is-handled)
- [Data sources and publication surfaces](#data-sources-and-publication-surfaces)
- [Privacy and security boundaries](#privacy-and-security-boundaries)
- [License and third-party content](#license-and-third-party-content)

---

# 繁體中文

## HoloDocchi 是什麼

HoloDocchi 的目標不是重新託管 Hololive 影片，而是把「觀看 Hololive 直播時常會同時需要的資訊」整理成一個瀏覽介面。

主要使用情境包括：

- 想快速知道現在有哪些直播
- 想查過去某一天或某位成員的直播
- 想同時觀看多個視角
- 想在 Hololive 同時視聽時同步另一個片源
- 想一邊看片、一邊看 PTT 專串或 YouTube Chat
- 想閱讀已整理的中文字幕
- 想快速回顧近期內容與相關剪輯

影片播放主要透過 YouTube 官方 iframe player。HoloDocchi 不把 YouTube 影片下載後重新託管。

---

## 目前功能與頁面總覽

| 頁面路徑 | 功能定位 |
| --- | --- |
| `/` | **今日直播**：正在直播、即將開始、已結束直播總覽與快速篩選（支援 `?lang=zh/ja/en` 多語介面） |
| `/viewer/` | **單人／多人觀看介面**：預設並排、輪播、**24×24 自由多窗（支援拖拉縮放與 Holodex 版面網址匯入）**、單台播放器重載、自動錯誤恢復、直播清單定時靜默更新、字幕與 PTT／YouTube Chat 側欄 |
| `/history` | **歷史直播**：依日期、成員、別名與 VOD 章節搜尋過往直播 |
| `/m` | **HoloDocchi Music（歌回／音樂專區）**：整理歌回、翻唱與原創曲目時間點，支援連續點播與章節跳轉 |
| `/oshi/` | **推し專區（Talent Zone）**：成員專屬頁面（如 `/ayame/`），整合活動公告、官方語音包索引、成員串門留言與精選內容 |
| `/watchalong` | **同時視聽（Watchalong）**：主播時間軸與同步片源對齊、微調、段點切換與字幕彈幕 |
| `/collab` | **多人連動**：同場活動或合作直播多視角整合觀看 |
| `/daily/` | **Docchi News / Daily Digest**：近期直播重點與相關剪輯日報 |
| `/learn/` | **日文學習（Hololive Textbook）**：結合直播語境的日文學習模組 |
| `/ptt-today/` | **PTT 專串**：今日與歷史專串推文時間軸閱讀 |
| `/discuss/` | **討論／問題回報專串 & 站方更新紀錄**：站內匿名回報、更新日誌，亦提供 [Discord 社群入口](https://discord.gg/YmUbDVNb5M) 供許願與交流 |

### 重點體驗細節
- **自由多窗觀看（Grid24）**：參考 [Holodex](https://github.com/HolodexNet/Holodex) 的 24×24 多窗版面概念實作，支援 8 組預設版型、拖拉縮放、貼上 Holodex Multiview 網址直接匯入、以及單台獨立重載 `↻`。
- **VOD 增強**：部分歷史 VOD 支援獨立發布的中文字幕、章節跳轉、歌回曲目表與成員留言彈幕。
- **行動裝置最佳化**：提供手機底部導覽列、亮／暗色主題自動切換與防誤縮放輸入體驗。

---

## 目錄導覽與本地開發

### Repository 目錄結構

```text
.
├── site/                    # 公開前端靜態網站（HTML / CSS / Vanilla JS，部署於 Cloudflare Workers Static Assets）
│   ├── index.html           # 首頁（今日直播）
│   ├── viewer/              # 單人／多人觀看介面（含 Grid24 自由多窗）
│   ├── m/                   # HoloDocchi Music 音樂專區
│   ├── oshi/                # 推し專區（Talent Zone）
│   ├── watchalong/          # 同時視聽
│   ├── daily/               # Docchi News 日報
│   ├── learn/               # 日文學習模組
│   ├── discuss/             # 討論／問題回報與站方更新紀錄
│   └── assets/              # 前端腳本、樣式與前端核心模組
├── cloudflare/              # Cloudflare Worker 路由與安全標頭（CSP、靜態資源整合）
├── handbook/                # 系統設計、可重現方法與工程失敗紀錄手冊
├── docs/                    # 補充設計文件與維運規格
├── scripts/                 # 公開資料建置、發布前檢查與輔助腳本
├── *-static/                # 各獨立資料面靜態發布範例與契約（daily-digest / learn / vod-subtitles / watchalong）
└── test_*.{js,py}           # 前端單元測試（Node）與發布／衛生／契約測試（Python）
```

### 本地預覽與測試

```bash
# 1. 本地靜態預覽前端（或使用 Cloudflare Wrangler）
python3 -m http.server 8080 --directory site
# 或：cd cloudflare && npx wrangler dev

# 2. 執行前端核心單元測試（Node.js >= 20）
node --test test_multiview_grid24_core.js test_viewer_focus_playback.js test_music_zone_core.js test_vod_chapters.js test_vod_member_chats.js

# 3. 執行公開倉庫衛生與靜態契約測試（Python >= 3.11）
python3 -m unittest test_public_repo_hygiene.py test_discussion_frontend.py
```

歡迎透過 [GitHub Issues](https://github.com/physicsdog0505/HoloViewer/issues)、站內 `/discuss/` 或 [Discord 社群](https://discord.gg/YmUbDVNb5M) 參與討論、回報問題或提出功能許願。詳見 [CONTRIBUTING.md](CONTRIBUTING.md)。

---

## 為什麼架構長這樣

HoloDocchi 並沒有把所有資料都塞進同一個後端。

這是刻意的。

直播狀態、歷史直播、PTT、字幕、Watchalong、Daily Digest 的更新頻率、資料量、驗證方式與回滾需求都不同。

如果全部綁在一起，會產生幾個問題：

- 一個服務故障可能影響整站
- 歷史資料與即時資料被迫共用同一生命週期
- 修改字幕時可能必須連同其他功能一起部署
- 大量唯讀歷史資料會增加動態服務成本
- 很難只回滾其中一種資料
- 很難清楚知道某一筆公開資料是怎麼產生的

因此 HoloDocchi 採用：

```text
前端
+
即時資料
+
可靜態化的歷史資料
+
獨立發布的字幕
+
獨立發布的 Watchalong 資料
+
獨立發布的 Daily Digest
```

這些資料面彼此分離，但在 HoloDocchi 網站上整合成單一使用體驗。

### Static-first

對於變動頻率低、可驗證、可重建的資料，HoloDocchi 優先使用靜態發布。

例如：

- 歷史直播資料
- 歷史 PTT
- Watchalong 定義
- VOD 字幕
- Daily Digest
- 搜尋別名

理由是：

- 更容易快取
- 更容易驗證
- 更容易重建
- 更容易獨立回滾
- 不需要每次開頁都重新查詢或重新計算
- 可降低單一後端的負擔

### Publication boundary

資料從來源到公開網站，原則上會經過：

```text
來源
→ 整理
→ 正規化
→ 驗證
→ 建立公開候選資料
→ 發布
→ HoloDocchi
```

也就是說，HoloDocchi 盡量把「資料產生」與「資料公開」分開。

這個做法有兩個目的：

1. 可以先確認資料正確，再對外發布。
2. 公開網站只需要接觸已經允許公開的資料。

### 為什麼強調可重建與可驗證

對歷史資料與字幕來說，重要的不只是「現在看起來能用」，而是未來仍能回答：

> 這份公開資料從哪裡來？  
> 當時實際發布的是哪一版？  
> 如果出錯，能不能單獨修正或回滾？

因此 HoloDocchi 的資料流程會盡量保留版本、manifest、hash 或其他可驗證資訊。

---

## 資料怎麼處理

HoloDocchi 大致把資料分成四種類型。

### A. 即時或近即時資料

例如：

- 目前是否正在直播
- 即將開始的直播
- 需要較新狀態判定的資訊

這些資料適合由動態服務提供。

### B. 可重建的歷史資料

例如：

- 歷史直播
- 歷史 PTT
- 成員與別名資料

這些內容變動頻率較低，適合整理後以靜態方式提供。

### C. 經過整理或審核的內容

例如：

- 中文字幕
- Watchalong 對齊資料
- Daily Digest

這些內容不是「取得來源後立刻公開」，而是經過整理、驗證或審核後再發布。

### D. 不對外公開的營運資料

例如：

- 驗證紀錄
- 內部檢查資料
- 未公開來源資料
- 憑證與金鑰
- 維運用紀錄

這些內容不屬於 HoloDocchi 網站提供給使用者的公開資料。

公開原始碼不代表所有營運資料都應該公開。

---

## 資料來源與資料面

### YouTube

HoloDocchi 使用 YouTube 相關資料來整理直播與歷史影片，影片播放主要透過官方 YouTube player。

HoloDocchi 不主張擁有 YouTube 上的影片、縮圖、聊天室內容或其他第三方素材。

### PTT

HoloDocchi 會整理 PTT 專串與推文時間軸，讓使用者可以在觀看影片時一起閱讀。

PTT 原始文章與推文仍屬原作者及平台規範所涵蓋的內容。

### Watchalong

Watchalong 使用獨立的事件與對齊資料，描述：

- 哪一支 Hololive 影片
- 對應哪一個同步片源
- 何時開始對齊
- 如何切換段落

這些資料與一般直播列表分開管理，因為它們的更新方式與驗證方式不同。

### 字幕

字幕以單一影片為單位管理。

這樣可以讓字幕修正獨立進行，不需要連同整個直播資料一起更新。

### Daily Digest

Daily Digest 屬於整理後內容，更新節奏與直播資料不同，因此獨立處理。

---

## 隱私與安全邊界

HoloDocchi 對外只提供網站功能與必要的公開資料。

以下資訊不屬於公開產品內容：

- API keys
- 帳號憑證
- 私人 cookies / session
- 私有資料庫
- 未公開研究資料
- 內部維運紀錄
- 個人資料
- 其他只用於維護網站的資訊

網站本身不應要求使用者接觸這些資訊。

---

## 授權與第三方內容

### 程式碼

除非個別檔案另有標示，本專案作者擁有並有權授權的程式碼，以 **MIT License** 釋出。

請參閱：

- [LICENSE](LICENSE)（標準 MIT 全文）
- [NOTICE.md](NOTICE.md)（授權邊界與非 MIT 內容聲明）
- [DATA_SOURCES_AND_ATTRIBUTION.md](DATA_SOURCES_AND_ATTRIBUTION.md)
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- [REFERENCES.md](REFERENCES.md)

### 授權範圍（MIT 不代表所有內容都是 MIT）

MIT license 僅適用於本專案作者擁有並有權授權的程式碼，不會自動把第三方內容變成本專案的著作。

尤其以下內容**不在 MIT 授權範圍內**：

- Hololive / HOLOSTARS 名稱、品牌、角色、商標與相關形象素材
- YouTube 影片、縮圖、metadata、chat 內容
- PTT 文章與推文
- 字幕檔與第三方 transcript
- 外部來源圖片與 AI 生成之角色二次創作圖檔（例如音樂成員 OG 圖、成員頭像／立繪／編年史縮圖、像素吉祥物 SVG）；這類圖片均於部署時產生或由私有儲存提供，**不存放於本公開 repo 內**
- 外部服務提供的資料

這些內容仍受各自權利人與平台條款約束。

### Fan project disclaimer

HoloDocchi 是非官方粉絲專案。

本專案沒有聲稱擁有 Hololive / HOLOSTARS 的角色、品牌或原始影音內容。

---

# English

## What HoloDocchi is

HoloDocchi is not intended to re-host Hololive videos. Its goal is to organize the information viewers commonly want while watching Hololive streams into a single browsing and viewing interface.

Typical use cases include:

- quickly seeing what is live right now;
- finding streams from a particular day or member;
- watching multiple perspectives at the same time;
- synchronizing another source while watching a Hololive watchalong;
- watching a video while reading a PTT thread or YouTube Chat;
- reading prepared Traditional Chinese subtitles;
- quickly reviewing recent content and related clips.

Video playback is primarily provided through the official YouTube iframe player. HoloDocchi does not download and re-host YouTube videos.

---

## Current features and route overview

| Route | Purpose |
| --- | --- |
| `/` | **Today's livestreams**: live, upcoming, and ended streams with quick filters and `?lang=zh/ja/en` support |
| `/viewer/` | **Single / multi-view player**: side-by-side, carousel, **24×24 custom grid (`grid24`) with drag/resize and Holodex Multiview URL import**, per-player reload & error recovery, silent live-rail refresh, subtitles, and PTT / YouTube Chat |
| `/history` | **Historical streams**: search past streams by date, member, multilingual aliases, and VOD chapters |
| `/m` | **HoloDocchi Music**: karaoke/song timestamp index, continuous playback, and setlist navigation |
| `/oshi/` | **Talent Zone**: dedicated member hubs (e.g. `/ayame/`) with announcements, voice pack index, member-visit guestbook, and curated archives |
| `/watchalong` | **Watchalong**: synchronized host + secondary source timeline alignment, fine offset controls, segments, and subtitles/danmaku |
| `/collab` | **Multi-perspective collabs**: grouped views for multi-POV events and collaborations |
| `/daily/` | **Docchi News / Daily Digest**: curated daily recaps and related clips |
| `/learn/` | **Japanese Learning (Hololive Textbook)**: stream-contextualized Japanese study modules |
| `/ptt-today/` | **PTT threads**: today's and archived PTT discussion timelines |
| `/discuss/` | **Feedback & Changelog**: in-site feedback board, site changelog, plus our [Discord community](https://discord.gg/YmUbDVNb5M) |

### Highlights
- **24×24 Custom Multiview (`grid24`)**: Inspired by [Holodex](https://github.com/HolodexNet/Holodex)'s open-source multiview grid concept, supporting 8 presets, drag/resize, Holodex Multiview URL import, and independent per-player reload (`↻`).
- **VOD Enhancements**: Independent Traditional Chinese subtitles, chapter navigation, karaoke setlists, and member-chat toast overlays for supported VODs.
- **Mobile-friendly**: Dedicated bottom dock, light/dark themes, and mobile-safe layouts.

---

## Repository map and quick start

### Repository layout

```text
.
├── site/                    # Public frontend (HTML / CSS / Vanilla JS, Cloudflare Workers Static Assets)
│   ├── index.html           # Home (Today's livestreams)
│   ├── viewer/              # Single / multi-view player (including Grid24)
│   ├── m/                   # HoloDocchi Music zone
│   ├── oshi/                # Talent Zone hubs
│   ├── watchalong/          # Watchalong synchronized viewer
│   ├── daily/               # Docchi News daily digest
│   ├── learn/               # Japanese learning modules
│   ├── discuss/             # Feedback board & site changelog
│   └── assets/              # Frontend scripts, stylesheets, and core UI modules
├── cloudflare/              # Cloudflare Worker entry, routing, and CSP security headers
├── handbook/                # Technical handbook: architecture, reproducibility, and failed approaches
├── docs/                    # Additional design notes and operational specs
├── scripts/                 # Public build, verification, and helper scripts
├── *-static/                # Static publication surface contracts (daily-digest / learn / vod-subtitles / watchalong)
└── test_*.{js,py}           # Node frontend unit tests and Python contract / repo hygiene tests
```

### Local preview and tests

```bash
# 1. Serve the frontend locally (or use Wrangler)
python3 -m http.server 8080 --directory site
# or: cd cloudflare && npx wrangler dev

# 2. Run frontend unit tests (Node.js >= 20)
node --test test_multiview_grid24_core.js test_viewer_focus_playback.js test_music_zone_core.js test_vod_chapters.js test_vod_member_chats.js

# 3. Run repo hygiene & frontend contract tests (Python >= 3.11)
python3 -m unittest test_public_repo_hygiene.py test_discussion_frontend.py
```

Feedback, bug reports, and feature requests are welcome via [GitHub Issues](https://github.com/physicsdog0505/HoloViewer/issues), `/discuss/`, or our [Discord community](https://discord.gg/YmUbDVNb5M). See [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Why the architecture looks like this

HoloDocchi does not place all of its data behind a single backend.

This is intentional.

Livestream state, historical streams, PTT data, subtitles, Watchalong data, and Daily Digest content have different update frequencies, data volumes, validation methods, and rollback requirements.

Putting everything together would create several problems:

- one service failure could affect the entire site;
- historical data and live data would be forced to share the same lifecycle;
- correcting subtitles could require deploying unrelated features at the same time;
- large volumes of read-only historical data would increase dynamic-service cost;
- rolling back only one type of data would become difficult;
- it would be harder to determine how a specific public artifact was produced.

HoloDocchi therefore separates:

```text
frontend
+
live data
+
historical data suitable for static publication
+
independently published subtitles
+
independently published Watchalong data
+
independently published Daily Digest data
```

These data surfaces are separate from one another, while HoloDocchi combines them into a single user experience.

### Static-first

For data that changes infrequently and can be validated and rebuilt, HoloDocchi prefers static publication.

Examples include:

- historical stream data;
- historical PTT data;
- Watchalong definitions;
- VOD subtitles;
- Daily Digest content;
- search aliases.

The reasons are:

- easier caching;
- easier validation;
- easier rebuilding;
- easier independent rollback;
- no need to query or recompute the same information every time a page is opened;
- lower load on a single dynamic backend.

### Publication boundary

From source to public website, data generally passes through:

```text
source
→ organization
→ normalization
→ validation
→ public candidate
→ publication
→ HoloDocchi
```

In other words, HoloDocchi tries to separate “producing data” from “publishing data.”

This serves two purposes:

1. Data can be checked before it is made public.
2. The public website only needs access to information that has been approved for public delivery.

### Why rebuildability and verifiability matter

For historical data and subtitles, it is not enough that something “works right now.” The project should still be able to answer later:

> Where did this public data come from?  
> Which exact version was actually published at the time?  
> If something is wrong, can it be corrected or rolled back independently?

For this reason, HoloDocchi's data workflows aim to preserve versions, manifests, hashes, or other verifiable information where appropriate.

---

## How data is handled

HoloDocchi broadly separates data into four categories.

### A. Live or near-live data

Examples include:

- whether a stream is currently live;
- upcoming streams;
- information that requires relatively fresh status evaluation.

This type of data is better suited to dynamic delivery.

### B. Rebuildable historical data

Examples include:

- historical streams;
- historical PTT data;
- member and alias data.

These change less frequently and are suitable for organized static publication.

### C. Organized or reviewed content

Examples include:

- Traditional Chinese subtitles;
- Watchalong alignment data;
- Daily Digest content.

These are not necessarily published immediately after a source is obtained. They can go through organization, validation, or review before publication.

### D. Non-public operational data

Examples include:

- validation records;
- internal inspection data;
- unpublished source material;
- credentials and keys;
- maintenance records.

These are not part of the public data provided to HoloDocchi users.

Open-source code does not mean that all operational data should be public.

---

## Data sources and publication surfaces

### YouTube

HoloDocchi uses YouTube-related information to organize livestreams and historical videos. Video playback is primarily provided through the official YouTube player.

HoloDocchi does not claim ownership of videos, thumbnails, chat content, or other third-party material hosted on YouTube.

### PTT

HoloDocchi organizes PTT threads and push timelines so users can read them while watching videos.

Original PTT articles and pushes remain content covered by their original authors' rights and the platform's applicable rules.

### Watchalong

Watchalong uses separate event and alignment data describing:

- which Hololive video is involved;
- which synchronized source corresponds to it;
- when alignment begins;
- how segments are switched.

This information is managed separately from the general livestream list because its update and validation requirements are different.

### Subtitles

Subtitles are managed on a per-video basis.

This allows subtitle corrections to be handled independently without requiring the entire livestream dataset to be updated at the same time.

### Daily Digest

Daily Digest is organized editorial content with a different update cadence from livestream data, so it is handled separately.

---

## Privacy and security boundaries

HoloDocchi publicly provides only the website features and public data required for those features.

The following are not part of the public product:

- API keys;
- account credentials;
- private cookies / sessions;
- private databases;
- unpublished research material;
- internal maintenance records;
- personal data;
- other information used only to maintain the service.

The website itself should not require users to access this information.

---

## License and third-party content

### Code

Unless otherwise noted in an individual file, code owned by the project authors and eligible for licensing is released under the **MIT License**.

See:

- [LICENSE](LICENSE) (verbatim MIT License)
- [NOTICE.md](NOTICE.md) (scope clarification and non-MIT content notice)
- [DATA_SOURCES_AND_ATTRIBUTION.md](DATA_SOURCES_AND_ATTRIBUTION.md)
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- [REFERENCES.md](REFERENCES.md)

### License scope (MIT does not mean all content is MIT-licensed)

The MIT License applies only to project-owned code and does not automatically turn third-party content into project-owned material.

In particular, the following are **excluded from the MIT License**:

- Hololive / HOLOSTARS names, brands, characters, trademarks, and related likenesses;
- YouTube videos, thumbnails, metadata, and chat content;
- PTT articles and pushes;
- subtitles and third-party transcripts;
- externally sourced images and AI-generated derivative fan illustrations (such as Music member OG images, talent avatars/heroes/chronicle thumbnails, and pixel mascot SVGs), which are generated or supplied at deployment time and are **not committed to this public repository**;
- data provided by external services.

These materials remain subject to the rights of their respective owners and applicable platform terms.

### Fan project disclaimer

HoloDocchi is an unofficial fan project.

The project does not claim ownership of Hololive / HOLOSTARS characters, brands, or original audiovisual content.
