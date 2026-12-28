# HoloDocchi 工程工單：七項新功能

- 目標網站：https://holodocchi.com/
- Repo：physicsdog0505/HoloViewer（公開 repo，預設分支 main）
- 工單日期：2026-12-28（台北時間）
- 查證基準：repo main `9cb08a27`（2026-12-28 10:31 台北時間，feat(oshi): auto-deploy miko Talent Zone）
- 範圍：以下七項功能已由站長拍板，請依建議順序實作、各自驗收。

## 七項功能總覽

| # | 功能 | 主要影響範圍 | 預估難度 | 建議開發順序 | 時效 |
|---|---|---|---|---|---|
| 1 | WebMCP 工具補安全標記＋「Agent 能做什麼」說明頁 | 首頁、/viewer/、/m/ 的 5 支 Agent 工具檔，新增說明頁 | 小 | **1（最先）** | ⏰ **2027/1/5 Chrome 160 進入穩定版**，之前要完成 |
| 2 | 「ホロ新春ゲーム祭2027」活動頁（分隊／分種目一鍵開多視角＋練習台追蹤） | 新增活動頁與活動 JSON，首頁卡片 | 中 | **2** | ⏰ **2027/1/7 本番**；練習台現在就在進行，越早上線越有用 |
| 3 | 首頁「不存檔（UNARCHIVED）」高醒目紅標＋內容類型快篩 | 首頁 app.js、relay-core.js | 小 | 3 | 年末不存檔場次密集 |
| 4 | Docchi News（/daily/）靜態 RSS／Atom 與 JSON Feed 訂閱源 | /daily/、首頁 head、新增建置腳本 | 小 | 4 | 無硬性期限 |
| 5 | 繁中「Hololive 用語・梗字典」＋字幕內用語提示 | 新增字典頁與詞條 JSON、/learn/、/viewer/ 字幕 | 中 | 6 | 無硬性期限 |
| 6 | 補檔／待看清單（原「稍後再看」概念）＋依空檔時間挑片（**未登入存本機，登入後雲端同步**） | 首頁、/viewer/、/me/ 或新清單頁、user-system.js、Cloudflare Worker／D1 | 中 | 5 | 無硬性期限 |
| 7 | 推し周邊（官方グッズ）截止日曆＋推し專區「即將截止」提醒 | 新增周邊資料與頁面、/oshi/、首頁 | 小～中 | 7 | 無硬性期限 |

建議排程：
- **12/28～1/4**：完成工單 1（WebMCP），並完成工單 2 的最小版本（分隊／分種目一鍵開多視角＋練習台標註），趕在 1/5 與 1/7 之前。
- **1/5～1/7**：補齊工單 2 的本番當天與結束後模式。
- **1/7 之後**：依序做工單 3、4、6、5、7。工單 6 排在工單 5 前面，是因為它牽涉後端與 D1，需要站長另外同意才能套用到正式資料庫，越早提出越好。

---

## 0. 開工前必讀：實查到的現況（2026-12-28 上午，以 repo main `9cb08a27` 為準）

### 0.1 分支、PR 與部署規範（務必遵守）
- **不要直接在 `main` 上修改、commit 或 push，也不要自行合併到 `main`。**
- 請依功能或批次**各自開分支**，例如 `feat/webmcp-annotations`、`feat/shinshun-2027`、`feat/home-unarchived-filter`、`feat/daily-feed`、`feat/catchup-list`、`feat/glossary`、`feat/merch-calendar`，完成後開 PR 給站長審核。
- 不要部署到 Cloudflare 或正式站，不要修改正式 D1 資料，除非站長另外同意（repo 根目錄 `AGENTS.md` 第 2 條）。
- 回報時請區分 `CODED`、`TESTED`（寫出實際執行的指令）、`DEPLOYED`、`HUMAN ACCEPTED`（`AGENTS.md` 第 3 條）。測試通過不等於已部署或已通過人工驗收。
- 只改本次範圍內的檔案，不重構無關程式，不更動既有公開網址與資料格式，不新增外部相依套件（`AGENTS.md` 第 4 條）。

### 0.2 檔案路徑對照
每日快照裡的檔名是扁平化命名（例如 `assets_agent-discovery.js`），repo 內的實際路徑如下。**請一律以 repo 實際路徑為準**：

| 快照檔名 | 站上路徑 | repo 路徑 |
|---|---|---|
| assets_agent-discovery.js / .css | /assets/agent-discovery.js | site/assets/agent-discovery.js / .css |
| assets_agent-session.js | /assets/agent-session.js | site/assets/agent-session.js |
| assets_playback-tabs.js | /assets/playback-tabs.js | site/assets/playback-tabs.js |
| assets_viewer-controls.js / .css | /assets/viewer-controls.js | site/assets/viewer-controls.js / .css |
| assets_music-studio.js / .css | /assets/music-studio.js | site/assets/music-studio.js / .css |
| assets_app.js / .css | /assets/app.js | site/assets/app.js / .css |
| home.html | / | site/index.html |
| assets_relay-core.js | /assets/relay-core.js | site/assets/relay-core.js |
| assets_home-relay.js | /assets/home-relay.js | site/assets/home-relay.js |
| assets_daily-digest.js / .css / -i18n.js | /assets/daily-digest.js | site/assets/daily-digest.js 等 |
| daily.html | /daily/ | site/daily/index.html |
| assets_user-system.js / .css | /assets/user-system.js | site/assets/user-system.js / .css |
| （/me/ 頁面） | /me/ | site/me/index.html、site/assets/me-dashboard.js |
| assets_learn.js / learn-core.js | /assets/learn.js | site/assets/learn.js、site/assets/learn-core.js |
| learn.html | /learn/ | site/learn/index.html |
| （/oshi/ 頁面） | /oshi/ | site/oshi/index.html |
| assets_oshi_oshi-presence.js | /assets/oshi/oshi-presence.js | site/assets/oshi/oshi-presence.js |
| assets_viewer-standalone.js | /assets/viewer-standalone.js | site/assets/viewer-standalone.js |
| viewer.html | /viewer/ | site/viewer/index.html |
| music.html | /m/ | site/m/index.html |
| ptt-today.html | /ptt-today/ | site/ptt-today/index.html |
| assets_config.js | /assets/config.js | site/assets/config.js |
| （CSP 設定） | 回應標頭 | site/_headers |
| （使用者 API 與 D1） | /api/user/*、/auth/* | cloudflare/worker.js、cloudflare/user-auth-api.js、cloudflare/user-db-schema.sql |

各 Agent 工具檔目前由哪些頁面載入：
- `site/index.html`（首頁）：`agent-discovery.js`、`playback-tabs.js`（`data-page="home"`）、`agent-session.js`。
- `site/viewer/index.html`：`viewer-controls.js`、`playback-tabs.js`（`data-page="viewer"`）、`agent-session.js`。
- `site/m/index.html`：`music-studio.js`、`playback-tabs.js`（`data-page="music"`）、`agent-session.js`。
- `site/assets/config.js` 內的 `window.HOLOVIEWER_AGENT_FLAGS` 可關閉各組工具：`discovery`、`tabs`、`viewerControl`、`musicTransport`、`musicStudio` 目前都是 `true`；`showHumanButtons` 是 `false`（一般使用者看不到 Agent 面板按鈕，但工具仍會註冊）。

### 0.3 CSP（site/_headers，線上回應標頭一致）
- default-src 'none'；manifest-src 'self'
- script-src 'self' https://www.youtube.com https://static.cloudflareinsights.com https://www.clarity.ms https://scripts.clarity.ms
- **style-src 'self'**（未設 font-src，外部字型會落到 default-src 'none'）
- img-src 'self' data: https:
- connect-src 'self' 加上 public-api、discussion-api、各 PTT／YouTube／watchalong／VOD 字幕／daily-digest／learn／talent 靜態資產 Worker，以及 `wss://holodocchi.com`
- frame-src https://www.youtube-nocookie.com https://www.youtube.com
- form-action 'none'；frame-ancestors 'none'

因此：
- 不可新增 inline script、inline `style` 屬性、`element.style.cssText` 或 `<style>` 區塊；動態樣式請用 CSSOM（`element.style.setProperty`）或外部 CSS class。
- 不可載入外部字型，不可用 HTML form 送出，一律用 JS 事件加 fetch。
- **本次七項功能都不應修改 CSP。** 新增頁面需要的資料都應來自同源靜態檔或已在 connect-src 內的來源。
- 注意：既有 `site/assets/playback-tabs.js` 的分頁面板用了 `dialog.style.cssText=...`，`agent-session.js` 也有 `input.style.width`。這是既有程式，本次不要擴大使用；若順手改掉可以，但不是必要項目。

### 0.4 YouTube 嵌入規範
- 不可在 YouTube 影片畫面上疊加任何自製覆蓋物（按鈕、面板、提示條、字典「ⓘ」都要放在播放器外框之外）。
- 每個播放器最小 200×200px。`site/assets/multiview-grid24-core.js` 已有防呆，新增多視角入口時不可把影片格壓到小於 200×200。
- 播放器由 `site/assets/youtube-embed-policy.js` 的 `HoloViewerYoutubeEmbed.mount()` 建立，請沿用，不要自行建立 iframe。

### 0.5 既有資料來源與 API（本次會用到的）
- 今日直播清單：`GET https://holoviewer-public-api.singlebagel.workers.dev/v1/catalog/today`，回傳 `{ schema_version, as_of, freshness, completeness, checkpoint, streams: [...] }`。
  - streams 每筆欄位（2026-12-28 實查）：`video_id, title, channel_id, channel_name, group, lifecycle_state, observed_at, start_at, avatar_url, member_accent, member_accent_dual, support_mode, support_color_source, source_label, stale`。
  - `lifecycle_state` 實際出現的值：live、upcoming、waiting、ended、stale。首頁以 `app.js` 的 `homeLifecycleBucket()` 分桶：live 且 stale 視為 unknown；upcoming 與 waiting 都算 upcoming。
  - **今日清單沒有時長、結束時間或 availability 欄位。**
- 歷史直播靜態資料：`https://holoviewer-youtube-static-assets.singlebagel.workers.dev`（`config.js` 的 `youtubeStaticBase`）。
  - `/youtube/v1/manifest.json` 的 `months[]` 內有 `month` 與實際 `path`（內容定址）。
  - 月份檔結構：`{ month, schema_version, videos: [...] }`，每筆欄位：`video_id, title, channel_id, availability, duration, is_live, published_at, scheduled_start, actual_start, actual_end`。
  - `duration` 是 ISO 8601 長度（例如 `PT3H22M31S`；`P0D` 代表未知或尚未結束）。
  - `availability` 實際出現的值：`public`、`unavailable`、`unlisted`、`unknown`。
- 中文章節：`https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev`（`config.js` 的 `vodSubtitleAvailability`）。
  - 索引 `/data/chapters/index.json`（`videos[]`：`video_id, chapter_count`）。
  - 單支影片 `/data/chapters/videos/{videoId}.json`，含 `chapters[]`（`id, start_ms, end_ms, title, summary, i18n`）。
- Docchi News 靜態資料：`https://holoviewer-daily-digest-static-assets.singlebagel.workers.dev`（`config.js` 的 `dailyDigest`）。
  - 月份檔 `/data/daily-digest/months/{month}.json`：`{ kind: "holodocchi.daily_digest_month", month, schema_version: 1, days: { "YYYY-MM-DD": 日報 } }`。
  - 每日日報 `kind` 為 `holodocchi.daily_digest`，欄位含 `target_day, timezone, overview, categories, stories, announcements, streams, unverified`。
  - `announcements[]` 欄位：`id, rank, title, summary, type, event_date_text, follow_up_dates, member_names, action_items, video_ids`，少數有 `sources`（網址陣列，可能含官方商店連結）。
  - 另有 `/data/daily-digest/months/ja/{month}.json` 與 `/data/daily-digest/months/en/{month}.json`。
  - `/daily/?date=YYYY-MM-DD` 由 `daily-digest.js` 的 `selectedDay()` 讀取。
- 成員資料：`/data/channels/profiles.v1.json`；68 位成員的推し資料：`/assets/oshi/oshi-registry-all-68.json`（`members[]` 含 `member_key, channel_id, name_jp, name_zh, nickname_zh, branch, fan_name` 等）。
- 登入與帳號：
  - 前端 `window.HoloUser`（`site/assets/user-system.js`）：`getState()` 回傳 `{ loaded, configured, authenticated, user, favorites, favoriteVideos, primaryOshi, ... }`；另有 `showLoginPrompt(message)`、`subscribe(fn)`、`isFavoriteVideo()`、`toggleFavoriteVideo()`、`setPrimaryOshi()`。
  - 登入入口：`/auth/google/start?next=...`、`/auth/discord/start?next=...`。
  - 後端 `cloudflare/user-auth-api.js`：`GET /api/user/me`（含 `favorites`）、`POST`／`DELETE /api/user/favorites`、`POST /api/user/watch` 等。寫入類 API 會先經過 `isSameOriginMutation()`，未登入回 401 `unauthorized`。
  - D1 結構在 `cloudflare/user-db-schema.sql`。`favorites` 表：`user_id, target_type（'channel' 或 'video'）, target_id, is_primary, meta_json, created_at`。`watch_history` 表有 `last_position`、`watch_seconds`。
  - **既有的「收藏影片」本來就限定登入**：`toggleFavoriteVideo()` 在未登入時只呼叫 `showLoginPrompt("登入 Google 帳號即可跨裝置收藏影片")` 並回傳 false，不會寫入本機。`/me/` 有「我的收藏」分頁（`#mePaneSaved`），可依成員與觀看狀態篩選。工單 6 的補檔清單**不採用**這個登入限定模式：未登入時存在本機，登入後才同步到雲端（詳見工單 6）。另外，補檔清單**不要和收藏混在一起**。
  - 可參考的既有同步做法：`syncOshiEngineWithAccount()`（登入後比對雲端與本機的主推並同步）；`maybeMergeAnonData()` 會把本機匿名觀看紀錄透過 `POST /api/user/watch/merge` 合併到帳號，成功後清除本機資料；`logout()` 會移除帳號同步快取 `SYNC_CACHE_KEY` 並清掉 `/me/` 快取。

### 0.6 /viewer/ 既有參數
- 影片參數：`stream`、`v`（可重複）、`streams`（逗號分隔）；另有 `relay`、`grid`／`holodex`、`layout`（equal／primary／grid24）、`primary`、`audio`、`mode=multi`、`ptt`、`t`／`start`（起始秒數，由 `parseTimeParam()` 解析）、`collab_event`、`w`（存檔時間窗）等。
- 解析後的影片 ID 會去重，程式中沒有看到數量上限；多畫面時可用 `layout=grid24`。
- `updateUrl()` 會重建查詢字串，新增參數時必須同步納入，否則會被清掉。
- 連動同步：`collabStartMs(row)` 依 `actual_start` 對齊同場連動；`#collabAutoSyncControl` 只在多視角且為連動直播時顯示。

### 0.7 既有測試與驗證
- 本機預檢：`bash scripts/check_public_local.sh`。
- **注意：在目前的 main `9cb08a27` 上，這個預檢本來就會失敗**，原因是 AI guide 同步檢查：`undocumented site subpage directories: miko, subaru`，以及 `site/llms.txt`、`site/llms-full.txt` 與 `data/ai_guide.v1.json` 不同步。這不是本次七項功能造成的，請在開工前先跑一次並記錄基準結果。
- 新增頁面目錄（例如 `site/agents/`、`site/event/`、`site/glossary/`）時，必須同步登記到 `data/ai_guide.v1.json` 並執行 `python3 scripts/sync_ai_guide.py`，否則會多出新的 undocumented 錯誤。是否順便補登 `miko`、`subaru`，請先問站長，不要自行擴大範圍。
- 其他相關測試：`node test_five_features_workorder.mjs`、`node test_frontend_behavioral_outcomes.mjs`、`node test_user_auth_system.js`、`python3 -m unittest test_daily_digest_monthly_publish test_daily_digest_static_release_gate test_public_repo_hygiene`。

### 0.8 通用要求
- 不部署、不合併到 main、不改動正式資料，除非站長另外同意。
- 新增 UI 文字使用繁體中文，風格與現有頁面一致，並支援 `site-dark.css` 深色模式與推し主題。
- 所有新功能都要能在功能失敗時安靜降級，不影響原本觀看流程。
- 直播標題、PTT 推文、字幕、日報內容等外部文字顯示時一律用 `textContent`，不可用 `innerHTML` 塞入。
- 手機寬度（約 375px）與桌機寬度都要檢查。

---

## 工單 1：WebMCP 工具補安全標記＋「Agent 能做什麼」說明頁

⏰ **時效最高：Chrome 160 預計 2027/1/5 進入穩定版。**

### 1.1 背景與目標
12/28 站上線了 WebMCP 瀏覽器 Agent 工具，分散在 5 支檔案。實查這 5 支檔案，`annotations`、`readOnlyHint`、`untrustedContentHint`、`outputSchema`、`waitForToolsUntil` 都是 0 次。結果是：
- Agent 無法區分「只是查資料」和「會改動播放」。
- Agent 不知道直播標題、PTT 推文、字幕、歌名等是外部文字，可能含有提示注入。
- 工具都是非同步註冊，Agent 可能在註冊完成前就讀取清單，誤以為網站沒有工具。

依據：Chrome for Developers〈WebMCP API updates〉（https://developer.chrome.com/docs/ai/webmcp/updates ），本次已重新開啟確認：
- `untrustedContentHint` 自 Chrome 149 起可用；`consequentialHint` 自 Chrome 154 起可用，用於高風險、不可逆的動作。
- `registerTool()` 自 Chrome 159 起支援 `outputSchema`。
- `document.modelContext.waitForToolsUntil(promise)` 自 Chrome 160 起可用；可呼叫多次，所有 promise 完成或逾時（目前 10 秒）後才視為就緒。
- Chrome 160 起 `getTools()` 回傳 `Tool` 介面，`window` 改名為 `source`；`JSON.stringify(tool)` 會得到 `"{}"`，spread 也複製不到屬性；未設定的 `inputSchema`、`outputSchema`、`annotations` 會是 `null`。官方範例寫 `const source = tool.source ?? tool.window;`。

### 1.2 實查到的工具清單（請逐一標記）
| 檔案 | 工具名稱 | 實際行為 | 建議 annotations |
|---|---|---|---|
| site/assets/agent-discovery.js | `holodocchi_search` | 搜尋直播，回傳標題、成員等外部文字 | `readOnlyHint: true`、`untrustedContentHint: true` |
| site/assets/agent-discovery.js | `holodocchi_prepare_viewer` | 只組出同站觀看網址，不播放 | `readOnlyHint: true`、`untrustedContentHint: true`（若回傳內容含標題） |
| site/assets/playback-tabs.js | `holodocchi_tabs_scan` | 列出同站有回應的分頁摘要 | `readOnlyHint: true` |
| site/assets/playback-tabs.js | `holodocchi_tabs_here` | 讀取本頁狀態，tracks 內含 `label` | `readOnlyHint: true`、`untrustedContentHint: true` |
| site/assets/viewer-controls.js | `holodocchi_viewer_read` | 讀取觀看頁視角與可用動作，含 label | `readOnlyHint: true`、`untrustedContentHint: true` |
| site/assets/viewer-controls.js | `holodocchi_viewer_control` | seek、加減視角、音量、播放／暫停、切換側欄 | `readOnlyHint: false` |
| site/assets/agent-session.js | `holodocchi_session_guide` | 回傳本頁可用動作與操作指引 | `readOnlyHint: true` |
| site/assets/agent-session.js | `holodocchi_session_read` | 讀取 tabId、revision、佇列或 mixer，含 metadata | `readOnlyHint: true`、`untrustedContentHint: true`（觀看頁與 /m/；首頁若只回狀態可不標） |
| site/assets/agent-session.js | `holodocchi_session_run` | 觀看頁 mix／restore；/m/ previous／next／select／pause／resume／order | `readOnlyHint: false` |
| site/assets/music-studio.js | `holodocchi_music_capabilities` | 回報頁面功能 | `readOnlyHint: true` |
| site/assets/music-studio.js | `holodocchi_music_open` | 開啟歌單編輯器（改變畫面，不改帳號） | `readOnlyHint: false` |
| site/assets/music-studio.js | `holodocchi_music_find` | 依歌名、演唱者找演唱片段，回傳外部文字 | `readOnlyHint: true`、`untrustedContentHint: true` |
| site/assets/music-studio.js | `holodocchi_music_draft` | 讀取本機草稿，含歌名等 metadata | `readOnlyHint: true`、`untrustedContentHint: true` |
| site/assets/music-studio.js | `holodocchi_music_edit` | 修改本機草稿 | `readOnlyHint: false` |
| site/assets/music-studio.js | `holodocchi_music_set_times` | 修改草稿切點 | `readOnlyHint: false` |
| site/assets/music-studio.js | `holodocchi_music_listen` | 試聽或播放草稿 | `readOnlyHint: false` |

說明：
- 以上是依程式碼判斷的建議值，實作時請再逐一核對每個工具實際回傳的欄位。只要回傳內容含直播標題、成員或頻道名稱、label、歌名、PTT 推文、字幕或章節文字，就標 `untrustedContentHint: true`。
- 目前這些工具都不會寫入帳號、不會刪除資料，因此原則上**不需要** `consequentialHint: true`。若核對後發現某個工具會覆寫或刪除使用者資料，再標 `consequentialHint: true` 並在回報中說明。
- `music-studio.js` 的儲存到帳號是由頁面上的「建立私人歌單」按鈕處理，沒有對應的 Agent 工具；請確認沒有任何工具能直接寫入帳號。

### 1.3 使用者看到的畫面／體驗
- 一般使用者：畫面不變（Agent 面板按鈕目前本來就隱藏）。新增一個說明頁，讓想用瀏覽器 Agent 的人知道網站提供哪些工具。
- 使用 Chrome 瀏覽器 Agent 的進階使用者：Agent 能分辨唯讀與會改動播放的工具，並把外部文字當資料而不是指令。

### 1.4 技術規格
1. **annotations**：在每支檔案既有的工具建立函式中加入 `annotations`。
   - `agent-discovery.js` 與 `viewer-controls.js` 各自有區域函式 `tool(name, description, properties, required, run)`；`music-studio.js` 有 `tool(name, description, properties, required, run)`；`agent-session.js` 有 `register(name, description, props, required, fn)`；`playback-tabs.js` 直接在迴圈中組工具物件。
   - 建議讓這些建立函式多收一個 annotations（或完整的額外欄位）參數，避免重複程式碼。
2. **outputSchema**：至少替搜尋與狀態讀取工具宣告回傳格式，例如 `holodocchi_search`、`holodocchi_tabs_scan`、`holodocchi_tabs_here`、`holodocchi_viewer_read`、`holodocchi_session_read`、`holodocchi_music_draft`。
   - **注意：目前所有工具的 `execute` 都回傳 `JSON.stringify(...)` 後的字串。** 請不要為了 outputSchema 改變回傳格式（會影響既有 Agent）。outputSchema 請描述實際回傳值；若 schema 描述的是解析後的 JSON 物件，請在工具 description 註明「回傳為 JSON 字串」，並在回報中說明採用哪一種寫法。
3. **waitForToolsUntil 非同步註冊包裝**：
   - 目前寫法：`agent-discovery.js` 在 `register()` 內 `await registerTool`；`viewer-controls.js` 在 `register(doc)` 內註冊；`agent-session.js`、`playback-tabs.js`、`music-studio.js` 用 `Promise.resolve().then(() => registerTool(...))`。
   - 請把每支檔案的註冊流程整理成一個 promise，並在 `document.modelContext` 存在時呼叫 `document.modelContext.waitForToolsUntil?.(註冊Promise)`。舊版 Chrome 沒有這個方法時，optional chaining 會直接略過，行為與現在相同。
   - 註冊 promise 必須在失敗時也會 settle（沿用既有的 catch），避免拖到 10 秒逾時。
   - 可以新增一支共用小檔（例如 `site/assets/agent-tool-meta.js`）集中處理包裝與標記；若新增，請確認載入順序在 5 支工具檔之前，並維持 CSP。若不新增共用檔，也可以各自實作，但寫法要一致。
4. **相容 Chrome 160 的 Tool 介面**：
   - 實查 repo 內目前**沒有**任何地方呼叫 `getTools()`。若本次或之後新增讀取工具清單的程式，必須用 `tool.source ?? tool.window` 取得來源，逐一讀取需要的屬性，**不可**對 tool 使用 spread（`{...tool}`）或 `JSON.stringify(tool)`，也不可用 `structuredClone(tool)`。
5. **「Agent 能做什麼」說明頁**：
   - 建議新增靜態頁 `site/agents/index.html`（網址 `/agents/`）。若站長偏好不開新頁，也可以做成說明面板，但要有可直接分享的網址。
   - 內容至少包含：
     1. 工具清單（依頁面分組：首頁、觀看頁、/m/），每個工具一句繁中說明，並標示「只讀取」或「會改變播放／畫面／草稿」。
     2. 隱私保證：工具不讀取帳號資料、登入狀態、Cookie；/m/ 的音量分析只在本機進行，「Agent 可讀取音量摘要，不會收到音檔」（沿用 `site/m/index.html` 既有說法）；分頁探索頻道不傳遞影片 ID、標題、歌單或憑證（`playback-tabs.js` 註解）。
     3. 安全說明：直播標題、PTT 推文、字幕等屬於外部內容，已標記為不可信內容。
     4. 實驗階段提示：WebMCP 目前是 Chrome 的實驗／origin trial 功能，需要支援的瀏覽器或擴充功能才看得到。
     5. 降級替代方案：看不到工具時，可以照常使用網站介面；/m/ 可用「產生本曲 AI 指令」（`#labAsk`）把指令複製給自己的 AI 助手；也可參考 `/llms.txt`。
   - 頁面樣式使用外部 CSS，沿用 `shared-shell.css` 與站台外殼；同步登記到 `data/ai_guide.v1.json` 並更新 sitemap（若 sitemap 由腳本產生，請依既有流程）。
   - 入口：可放在頁尾（首頁頁尾已有「隱私權政策・使用條款・問題回報」）或 AI 說明浮動按鈕（`site/assets/ai-help.js`）內，擇一即可，不要新增顯眼按鈕。

### 1.5 實作邊界與安全注意事項
- 不改變任何工具的名稱、參數、回傳格式與既有 revision／requestId 防重送機制。
- 不改變 `HOLOVIEWER_AGENT_FLAGS` 的預設值，不把隱藏的 Agent 按鈕顯示出來。
- 不修改 CSP。
- 標記只是提示，不能取代既有的參數驗證；不要因為加了標記就放寬驗證。

### 1.6 驗收標準
1. 5 支檔案中每一個 `registerTool` 註冊的工具都有 `annotations.readOnlyHint`，值與 1.2 表格一致（若不同，回報中說明理由）。
2. 所有會回傳直播標題、label、歌名、PTT 或字幕等外部文字的工具都有 `untrustedContentHint: true`。
3. 搜尋與狀態讀取工具有 `outputSchema`，且工具回傳格式與修改前相同。
4. 在支援 `waitForToolsUntil` 的環境中，每頁的註冊流程都會呼叫它；在不支援的環境中沒有錯誤，工具照常註冊。
5. repo 內若有讀取 `getTools()` 的程式，使用 `tool.source ?? tool.window`，且沒有對 tool 使用 spread 或 `JSON.stringify`。
6. `/agents/` 說明頁可開啟，列出全部工具與唯讀／會改動標示、隱私保證、實驗階段提示與降級方案；桌機與手機寬度、深色模式顯示正常。
7. 首頁、/viewer/、/m/ 的 Console 沒有 CSP 錯誤或新的 JavaScript 錯誤。
8. 新增一支測試（或擴充既有測試），檢查每個工具定義都含有 annotations，避免之後新增工具時漏標。

---

## 工單 2：「ホロ新春ゲーム祭2027」活動頁（分隊／分種目一鍵開多視角＋練習台追蹤）

⏰ **時效高：本番 2027/1/7（週四）。** 建議先交付最小版本（分隊／分種目一鍵開多視角＋練習台標註）。

### 2.1 背景與目標
- ホロ新春ゲーム祭2027 於 2027/1/7 本番，成員分成春・夏・秋・冬 4 隊，進行 8 個種目；本番前已有大量練習台。
- 官方隊伍與種目發表影片：「【 #ホロ新春ゲーム祭2027 】チーム＆ゲーム発表だ!!【常闇トワ 一条莉々華 / ホロライブ】」https://www.youtube.com/watch?v=GQNtzOwTjNY
- **最終 56 人名單、4 隊分組與 8 種目陣容，請以這支官方發表影片（以及官方後續公告）核對為準。** 先前「56 人、4 隊、8 種目」的說法來自非官方整理帖，尚未驗證。資料未核對完成前，活動頁要顯示「陣容以官方發表為準」，不要放推測的名單。
- 站上目前沒有任何活動頁（實查 repo 搜不到「新春」「ゲーム祭」相關頁面）。

### 2.2 使用者看到的畫面／體驗
1. 活動頁（建議 `/event/shinshun-2027/`，repo 路徑 `site/event/shinshun-2027/index.html`）：
   - 頂部：活動名稱、本番日期、官方發表影片連結。
   - 4 隊（春・夏・秋・冬）成員列表，每隊一顆「一鍵開多視角」。
   - 8 個種目列表，每個種目列出出場成員，並有「一鍵開多視角」。
   - 練習台區塊：依種目分組列出練習台。
2. 首頁：屬於這個活動的練習台卡片加上「練習台」小標，並可從首頁進入活動頁（入口要低調，例如首頁公告區 `#home-announcements` 或活動期間的小卡）。
3. 本番當天：活動頁頂部置頂顯示台北時間的開播時刻與各隊／各種目目前可看的直播，一鍵開多視角。
4. 本番結束後：活動頁自動轉為「依種目補檔」清單，列出各種目各視角的存檔，並提供多視角補檔連結。

### 2.3 技術與資料規格
1. **通用活動 JSON schema**（建議放 `site/data/events/shinshun-2027.json`，之後 CUP、運動會直接套用）：
```json
{
  "schema_version": 1,
  "kind": "holodocchi.event",
  "event_id": "shinshun-2027",
  "title": "ホロ新春ゲーム祭2027",
  "hashtags": ["ホロ新春ゲーム祭2027"],
  "timezone_display": "Asia/Taipei",
  "main_start_at": "2027-01-07T00:00:00+09:00",
  "main_end_at": null,
  "official_sources": ["https://www.youtube.com/watch?v=GQNtzOwTjNY"],
  "verified_at": null,
  "teams": [
    { "team_id": "spring", "name": "春", "channel_ids": [] }
  ],
  "segments": [
    { "segment_id": "s1", "name": "", "order": 1, "channel_ids": [], "practice_keywords": [] }
  ],
  "practice_rules": { "title_keywords": ["練習"], "hashtags": ["ホロ新春ゲーム祭2027"] },
  "streams": { "practice": [], "main": [] }
}
```
   - `teams[].channel_ids`、`segments[].channel_ids` 使用 YouTube 頻道 ID，對照 `/assets/oshi/oshi-registry-all-68.json` 或 `/data/channels/profiles.v1.json`。
   - `streams.practice` 與 `streams.main` 可由人工填入 video_id，或由前端依規則比對今日清單與歷史資料自動補上；自動比對結果若無法確定屬於哪個種目，放到「未分類」。
   - `verified_at` 記錄人工核對日期。
2. **一鍵開多視角**：
   - 活動頁本身不知道每個人的直播 video_id 時，從 `/v1/catalog/today`（本番當天）或歷史靜態資料（補檔）找出該隊或該種目成員的 video_id。
   - 產生既有格式的觀看頁網址：`/viewer/?streams=ID1,ID2,...&mode=multi`，人數多時加上 `layout=grid24`。可參考首頁 `app.js` 的 `standaloneViewerUrl()`。
   - 音控台設定：`site/assets/viewer-mixer.js` 的設定存在本機 `hv_viewer_mixer_v1`，沒有對應的網址參數。因此「帶入音控台設定」的意思是沿用使用者原本的音控台設定，**不要新增 mixer 網址參數**。可以指定主畫面 `primary` 與主音源 `audio`（索引值）。
   - 若某隊或某種目目前找不到任何直播或存檔，按鈕停用並顯示原因，不要產生空的觀看頁連結。
3. **練習台判定**（保守，寧可漏抓也不要誤抓）：
   - 標題經 NFKC 正規化後，含 `#ホロ新春ゲーム祭2027`，或同時含「新春ゲーム祭」與「練習」，才視為練習台。
   - 排除只是觀看別人練習的標題（例如含「練習見守」「練習同時視聴」）。
   - 種目分組：依 `segments[].practice_keywords`（遊戲名稱、簡稱）比對；比對不到就歸「未分類」。
   - 今日清單沒有標籤欄位；歷史搜尋用的章節標籤可由 `window.HoloHistoryChaptersSearch?.getVideoTagsText?.(video_id)` 取得，可作為輔助，但不能依賴它一定存在。
4. **本番當天與結束後模式**：
   - 依 `main_start_at`、`main_end_at` 與目前時間切換「賽前（練習台）／本番中／結束後（依種目補檔）」。`main_end_at` 未知時，以本番當天所有相關直播都 ended 作為結束判斷。
   - 時間一律換算成台北時間顯示，並註明「台北時間」。
   - 補檔對齊：沿用觀看頁既有的連動同步（`collabStartMs()` 依 `actual_start` 對齊）與存檔時間窗參數 `w`，不要另做一套對齊引擎。
5. **通用化**：頁面程式只讀活動 JSON，不寫死新春ゲーム祭的隊伍與種目；之後新增活動只要加一份 JSON 與一個頁面目錄（或用 `?event=` 共用同一頁）。

### 2.4 實作邊界與安全注意事項
- 不修改 `/viewer/` 既有參數行為；若真的需要新參數，必須同步加進 `updateUrl()` 使用的查詢字串組合。
- 活動資料屬人工整理，頁面上註明資料來源與「以官方發表為準」。
- 不修改 CSP；外部文字用 `textContent`。
- 新增 `site/event/` 目錄時，登記到 `data/ai_guide.v1.json`。
- 活動結束一段時間後，首頁入口自動隱藏；活動頁本身保留作為補檔入口。

### 2.5 分階段建議
- **Phase 1（1/7 前，最小版本）**：活動 JSON＋活動頁＋分隊／分種目一鍵開多視角＋首頁與活動頁的練習台標註。
- **Phase 2（本番當天前後）**：本番當天置頂開播時刻、結束後依種目補檔清單。
- **Phase 3（之後）**：整理成通用活動頁，套用到之後的 CUP、運動會。

### 2.6 驗收標準
1. `/event/shinshun-2027/` 可開啟，顯示 4 隊與 8 種目；名單與官方發表影片核對一致，並記錄 `verified_at`。
2. 點某一隊的「一鍵開多視角」，開啟的 `/viewer/` 內含該隊目前可看的所有視角；某種目同理。
3. 使用者原本的音控台設定在從活動頁進入多視角後仍然保留。
4. 以測試資料模擬含 `#ホロ新春ゲーム祭2027` 的練習台標題，首頁卡片與活動頁出現「練習台」標註並依種目分組；「練習同時視聴」類標題不會被標成練習台。
5. 模擬本番當天時間，活動頁頂部顯示台北時間開播時刻。
6. 模擬本番結束後，活動頁顯示依種目補檔清單，補檔連結可開啟對應存檔。
7. 某一隊或某種目沒有可看的直播時，按鈕停用並顯示原因。
8. 換一份其他活動的 JSON 時，頁面不需改程式即可顯示（可用測試 JSON 驗證通用性）。
9. 桌機與手機寬度、深色模式正常；Console 無 CSP 錯誤。

---

## 工單 3：首頁「不存檔（UNARCHIVED）」高醒目紅標＋內容類型快篩

### 3.1 背景與目標
- 首頁目前只有分部篩選。`site/index.html` 的 `.stream-filter` 內有 4 顆按鈕：`data-filter="hololive"`、`holostars`、`mekpark`、`all`；`site/assets/app.js` 第 320 行 `HOME_FILTERS = new Set(['hololive','holostars','mekpark','all'])`，篩選狀態存在 localStorage `holoviewer-live-filter`，由 `applyHomeFilter()` 依 `card.dataset.group` 顯示或隱藏卡片。
- 年末不存檔歌回與限時同時視聽很多，卡片上沒有任何提醒，錯過就無法補檔。例如 2026-12-28 今日清單中就有「【ガンダムF91アニメ映像付き！】アーカイブなし！「機動戦士ガンダムF91」同時視聴会【ホロライブ/宝鐘マリン】」。

### 3.2 使用者看到的畫面／體驗
1. 首頁「現在直播中」與「即將開始」卡片上，若是不存檔直播，顯示高對比的「⚠️ 不存檔」紅標，並加上醒目框線，讓人一眼看到。
2. 分部篩選下方新增一排內容類型快篩膠囊：`全部｜🎤 歌回｜📺 同時視聽｜🎧 ASMR｜💬 雜談｜🎉 慶祝／記念｜⚠️ 不存檔`，每顆顯示目前符合的場次數量。
3. 內容類型快篩與分部篩選可以同時生效（例如 hololive＋歌回）。

### 3.3 技術與資料規格
1. **不存檔判定**：
   - `site/assets/relay-core.js` 第 44 行的 `UNEMBEDDABLE_PATTERNS` 內容為：`メン限`、`メンバー限定`、`members only`、`member only`、`members-only`、`unarchived`、`アーカイブなし`、`アーカイブ無し`、`ノーアーカイブ`。
   - **注意：這份清單同時包含會員限定關鍵字。** 對外的 `HoloViewerRelayCore.isPotentiallyUnembeddable(item)` 會把メン限也判為 true（接力功能用它做 `unembeddableHint`），而且 `UNEMBEDDABLE_PATTERNS` 本身沒有匯出。
   - 因此**不要直接用 `isPotentiallyUnembeddable()` 決定「不存檔」紅標**，否則會員限定直播會被誤標成不存檔。
   - 建議做法：在 `relay-core.js` 內把不存檔關鍵字拆成獨立清單（`unarchived`、`アーカイブなし`、`アーカイブ無し`、`ノーアーカイブ`，並補上繁中 `不存檔`、`無存檔`、`不會留檔`、`沒有存檔`），新增並匯出例如 `isUnarchived(item)`；原本的 `UNEMBEDDABLE_PATTERNS` 與 `isPotentiallyUnembeddable()` 行為保持不變，避免影響接力功能。
   - 比對前使用既有的 `normalizeTitle()`（NFKC＋小寫）。
   - 會員限定可以另外做一個低調的「會員限定」小標（可選），但不要和「不存檔」混用。
2. **紅標位置**：首頁卡片由 `app.js` 的 `homeCard()` 產生，縮圖覆蓋層是 `.thumb-overlay`，狀態徽章是 `.thumb-badge`。紅標可放在 `.thumb-overlay` 內或標題旁，但不要擋住既有的收藏按鈕、`▶ 直接看` 按鈕與 `YouTube ↗` 連結。只在非歷史卡片、且分桶為 live 或 upcoming 時顯示。
3. **內容類型判定**（純前端標題關鍵字，NFKC 正規化、大小寫不拘）：
   - 🎤 歌回：`歌枠`、`karaoke`、`singing`、`歌回`、`唱歌`
   - 📺 同時視聽：`同時視聴`、`watchalong`、`watch along`、`同時視聽`
   - 🎧 ASMR：`asmr`
   - 💬 雜談：`雑談`、`zatsudan`、`free talk`、`雜談`
   - 🎉 慶祝／記念：`誕生日`、`記念`、`周年`、`anniversary`、`birthday`、`慶祝`
   - ⚠️ 不存檔：依第 1 點
   - 一場直播可以同時屬於多個類型（例如不存檔歌回）。
   - 關鍵字表請集中放在一個常數，方便之後調整。
4. **計數與篩選**：
   - 計數以「目前分部篩選下、屬於直播中或即將開始」的卡片為準，首頁每次 30 秒重新載入後同步更新。
   - 內容類型篩選狀態可存在 localStorage（另用新的 key），或只保留在當次頁面；請在回報中說明選擇。
   - `applyHomeFilter()` 目前會隱藏沒有可見卡片的區塊，加入內容類型後要一起考慮，避免區塊錯誤隱藏或顯示空白。
   - 首頁接力區塊（`home-relay.js`）與左側直播頻道列是否跟著篩選，請保持與分部篩選一致的行為。
5. 膠囊列使用 `<button type="button">`，加上 `aria-pressed`，樣式放在外部 CSS。

### 3.4 實作邊界與安全注意事項
- 不改後端 API，不改今日清單格式。
- 不改變分部篩選的既有行為與預設值。
- 判定只是依標題推測，紅標可加上提示文字「依標題判斷，實際以直播說明為準」（可選）。
- 不修改 CSP；標題文字用 `textContent`。

### 3.5 驗收標準
1. 標題含「アーカイブなし」「unarchived」「不存檔」「無存檔」的直播中／即將開始卡片顯示「⚠️ 不存檔」紅標。
2. 標題只含「メン限」「MEMBERSHIP」「MEMBERS ONLY」的卡片**不會**顯示「不存檔」紅標。
3. 接力功能原本的 `unembeddableHint` 行為不變（既有接力測試仍通過）。
4. 分部篩選下方出現 7 顆內容類型膠囊，各顯示正確的即時場次數量。
5. 點「🎤 歌回」只顯示歌回；再切換分部篩選時，兩個條件同時生效。
6. 點「全部」回到只套用分部篩選的狀態。
7. 首頁每 30 秒更新後，紅標、計數與篩選結果仍正確。
8. 紅標不遮住收藏、直接看、YouTube 連結；桌機與手機寬度、深色模式正常；Console 無 CSP 錯誤。

---

## 工單 4：Docchi News（/daily/）靜態 RSS／Atom 與 JSON Feed 訂閱源

### 4.1 背景與目標
- 首頁已移除原本的 Docchi News 預覽區塊，`/daily/` 變成獨立頁，回訪使用者容易忘記每天點進去。
- 實查 `https://holodocchi.com/daily/feed.xml` 目前回 404，站上沒有任何 RSS／Atom／JSON Feed。
- 目標：提供靜態訂閱源，讓 RSS 閱讀器與粉絲 Discord／Telegram 群自動轉貼每日繁中速報，導流回 `/daily/`。

### 4.2 使用者看到的畫面／體驗
1. `/daily/` 頁頭（`.daily-digest-page-head` 的標題列附近）出現一顆低調的「RSS 訂閱」按鈕，點擊複製 `https://holodocchi.com/daily/feed.xml`，並顯示「已複製」與一句提示：「可加入 Feedly、Inoreader，或設定 Discord RSS Bot 自動轉貼」。
2. 閱讀器或瀏覽器可透過 `/daily/` 與首頁 `<head>` 內的 `<link rel="alternate">` 自動發現訂閱源。

### 4.3 技術與資料規格
1. **資料來源**：`https://holoviewer-daily-digest-static-assets.singlebagel.workers.dev/data/daily-digest/months/{month}.json`（`kind: holodocchi.daily_digest_month`，`days` 以日期為 key）。2026-12-28 實查 2026-12 與 2026-11 月份檔可讀取。
   - repo 內的 `daily-digest-static/data/daily-digest/months/` 只有 `.gitkeep`，正式資料在獨立的靜態資產 Worker，不在主站 repo。
2. **建置腳本**：
   - 既有發佈流程：`scripts/daily_digest_publish_candidate_v2.py` 產生候選，`scripts/daily_digest_monthly_publish.py` 以 `--receipt`、`--candidate`、`--asset-root`、`--execute` 合併進月份檔。
   - 建議**新增一支獨立腳本**（例如 `scripts/build_daily_digest_feed.py`），讀取月份 JSON（本機 `--asset-root` 或上述公開網址），輸出 `site/daily/feed.xml` 與 `site/daily/feed.json`。這樣不必改動既有的審核發佈流程，每日資料更新後再執行一次即可。
   - 若你認為直接接在 `daily_digest_monthly_publish.py` 尾端比較好，請在回報中說明，並確保不改變該腳本既有輸出。
3. **輸出位置**：`/daily/feed.xml` 與 `/daily/feed.json` 必須在 `https://holodocchi.com` 底下，所以輸出到主站靜態目錄 `site/daily/`。不要輸出到 daily-digest 靜態資產 Worker，否則網址會不同。
4. **feed.xml**：建議使用 Atom 1.0（`application/atom+xml`），或 RSS 2.0，擇一並在回報中說明。
   - 收錄最近 14～30 天（建議 30 天），每天一則，依日期新到舊排序。
   - 每則：
     - 標題：例如「Docchi News 2026-12-27」加上當日頭條標題（取 `overview.highlights[0].title`，沒有時用第一則 story 或 announcement 的標題）。
     - 摘要：繁中重點摘要，取 `overview.highlights[]` 的 `short_title`／`summary`，最多 3～5 則。
     - 連結：`https://holodocchi.com/daily/?date=YYYY-MM-DD`。
     - ID：使用同一個永久連結；更新時間：使用該日日期（台北時間）或資料產生時間。
   - XML 必須正確跳脫（使用 XML 函式庫產生，不要手動拼字串）。
5. **feed.json**：JSON Feed 1.1（`"version": "https://jsonfeed.org/version/1.1"`），欄位含 `title`、`home_page_url: https://holodocchi.com/daily/`、`feed_url`、`language: zh-TW`，`items[]` 含 `id`、`url`、`title`、`summary` 或 `content_text`、`date_published`。
6. **自動探索**：
   - `site/daily/index.html` 與 `site/index.html` 的 `<head>` 加入 `<link rel="alternate" type="application/atom+xml" title="Docchi News" href="/daily/feed.xml">`（若採 RSS 2.0 則 type 用 `application/rss+xml`），以及 `<link rel="alternate" type="application/feed+json" title="Docchi News" href="/daily/feed.json">`。
   - 這兩個頁面目前已有 `<link rel="alternate" type="text/markdown" href="/llms.txt">`，新增時不要移除。
7. **多語 feed（選配）**：可另外產生 `/daily/feed-ja.xml`、`/daily/feed-en.xml`，資料來源為 `months/ja/{month}.json`、`months/en/{month}.json`。第一版可以不做。
8. **Content-Type**：若靜態資產回應的 XML 類型不正確，可在 `site/_headers` 為 `/daily/feed.xml` 加上 `Content-Type: application/atom+xml; charset=utf-8`（這不是 CSP，可以加）；`feed.json` 可用 `application/feed+json; charset=utf-8`。

### 4.4 實作邊界與安全注意事項
- 不修改日報 JSON 格式，不修改 `daily-digest.js` 的讀取邏輯（除非按鈕需要）。
- 複製按鈕使用 `navigator.clipboard.writeText`，失敗時提供可手動選取的網址文字。
- 不修改 CSP；日報文字寫入 XML／JSON 時正確跳脫。
- 腳本只產生檔案，不上傳、不部署。正式站要更新 feed，需要站長同意後依既有發佈流程處理。

### 4.5 驗收標準
1. 執行新腳本後產生 `site/daily/feed.xml` 與 `site/daily/feed.json`，內容可通過 XML 解析與 JSON 解析。
2. feed 收錄最近 14～30 天，每天一則，日期新到舊。
3. 每則都有標題、繁中重點摘要，連結為 `https://holodocchi.com/daily/?date=YYYY-MM-DD`，且該連結能開啟對應日期的日報。
4. `/daily/` 與首頁 `<head>` 有自動探索 link，原本的 llms.txt alternate 仍在。
5. `/daily/` 頁頭有低調的「RSS 訂閱」複製鈕，複製成功有提示，並顯示 Feedly／Inoreader／Discord RSS Bot 說明。
6. 用至少一個 RSS 閱讀器或 feed 驗證工具確認 feed 可正常讀取（附截圖）。
7. 日報缺某天或某欄位時，腳本不會中斷，該天略過或使用替代標題。
8. 新增腳本的測試，確認輸出格式與跳脫正確。

---

## 工單 5：繁中「Hololive 用語・梗字典」＋字幕內用語提示

### 5.1 背景與目標
- 靠繁中字幕入坑的新粉、正在上 `/learn/` 日文課的人，看得懂字面意思，卻常不懂成員的固定招呼語、粉絲名或圈內老梗。
- HoloIndex 在 12/27 重做了用語集，但以日文為主、英文為輔，沒有繁中。
- `/learn/` 已改為 8 週 16 單元課表：`site/assets/learn.js` 有「按 8 週單元」分頁（`catalogTab === "curriculum"`），資料來自 learn 靜態資料的 `index.json`（`curriculum_units` 共 16 筆），課程可連到 `/textbook/?unit=`。

### 5.2 使用者看到的畫面／體驗
**Phase 1：字典頁**
1. 新增 `/glossary/`（或放在 `/learn/` 底下，例如 `/learn/glossary/`；請在回報中說明選擇）。
2. 分類：招呼語／口頭禪、梗／名場面、看台基本用語（應援、看直播、SC 與會員）。
3. 可依成員篩選（「這是誰的話？」），也可輸入關鍵字搜尋。
4. 每個詞條顯示：日文原文、讀音、繁中意思、由來、所屬成員、出處影片與時間碼；出處可直接用 HoloDocchi 觀看頁開啟。
5. `/learn/` 課程中的「直播常用語」可連到對應詞條。

**Phase 2：字幕內提示**
1. 觀看頁播放繁中字幕時，若字幕或原文命中詞條，在字幕旁或互動字幕側欄顯示小「ⓘ」。
2. 點「ⓘ」跳出解釋，不暫停、不中斷播放。

### 5.3 技術與資料規格
1. **詞條 JSON**（建議 `site/data/glossary/terms.v1.json`）：
```json
{
  "schema_version": 1,
  "kind": "holodocchi.glossary",
  "updated_at": "YYYY-MM-DD",
  "terms": [
    {
      "term_id": "example-id",
      "term_ja": "",
      "reading": "",
      "aliases": [],
      "meaning_zh": "",
      "origin_zh": "",
      "category": "greeting",
      "member_keys": [],
      "sources": [{ "video_id": "", "t": 0, "note": "" }],
      "learn_lesson_ids": [],
      "reviewed": false
    }
  ]
}
```
   - `category`：`greeting`（招呼語／口頭禪）、`meme`（梗／名場面）、`basic`（看台基本用語）。
   - `member_keys` 對照 `/assets/oshi/oshi-registry-all-68.json` 的 `member_key`；共通用語可留空。
   - 出處連結：`/viewer/?v={video_id}&t={秒數}`（`t` 由觀看頁 `parseTimeParam()` 解析）。
   - `learn_lesson_ids` 對照 learn 靜態資料 `index.json` 的 `lessons[].id`。
2. **內容數量與品質**：第一版收錄 50～100 條常用詞。詞條內容必須人工確認，不能直接採用 AI 生成而未查證的由來；未確認的詞條保持 `reviewed: false` 並不公開顯示，或標示「待確認」。
3. **頁面**：純前端讀取 JSON，支援分類、成員、關鍵字篩選；可用網址參數（例如 `?member=`、`?term=`）直接開啟某個詞條，方便從課程或字幕連過來。
4. **與 /learn/ 串接**：在課程頁或課表中，替有對應詞條的用語加上連到字典的連結；不要改動課程資料格式，可在字典 JSON 內用 `learn_lesson_ids` 反向對應。
5. **Phase 2 字幕比對**：
   - 觀看頁字幕由 `loadViewerVodSubtitle()` 透過 `HoloViewerVodSubtitles.load()` 載入；互動字幕側欄是 `#vodTranscriptPane`（清單 `#vodTranscriptList`）；手機字幕在 `#mobileSubtitlePanel` 的 `#mobileSubtitleText`。
   - 「ⓘ」優先放在互動字幕側欄的逐字稿列表，以及播放器**外框之外**的字幕區；**不可疊在 YouTube 影片畫面上**。
   - 使用者自行載入的本機字幕（`#viewerLocalSubtitlePanel`）可以不顯示提示。
   - 比對時注意短詞誤判（例如單一字元或常見助詞），可要求詞條長度至少 2～3 個字，或只比對完整詞。
   - 字典 JSON 只在需要時載入，失敗時不影響字幕顯示。

### 5.4 實作邊界與安全注意事項
- 不修改 CSP；詞條文字用 `textContent`。
- 新增頁面目錄時登記到 `data/ai_guide.v1.json`。
- 不引用或重製其他網站的用語集內容；詞條由站方自行撰寫。

### 5.5 驗收標準
1. 字典頁可開啟，顯示至少 50 條已確認詞條，三個分類都能篩選。
2. 依成員篩選時，只顯示該成員相關詞條。
3. 關鍵字可搜尋日文原文、讀音與繁中意思。
4. 每個有出處的詞條，點出處會在 HoloDocchi 觀看頁從該時間點開始播放。
5. `/learn/` 至少有一個入口或連結可以到字典，相關課程能連到對應詞條。
6. （Phase 2）播放有命中詞條的繁中字幕時，側欄或字幕區出現「ⓘ」，點擊顯示解釋，影片持續播放。
7. （Phase 2）「ⓘ」不覆蓋 YouTube 影片畫面；字典載入失敗時字幕照常顯示。
8. 桌機與手機寬度、深色模式正常；Console 無 CSP 錯誤。

---

## 工單 6：補檔／待看清單（原「稍後再看」概念）＋依空檔時間挑片

### 6.1 背景與目標
- 上班族與學生平常跟不到直播，想補的存檔越積越多。YouTube 的「稍後觀看」不會分成員，也不會依當下剩多少空檔幫忙挑片。
- HoloDocchi 目前沒有專門的待看清單。站上已有的「收藏影片」是登入限定的書籤功能，`/me/` 的「我的收藏」可依成員與觀看狀態篩選，但沒有依空檔時間挑片、待看進度等整理功能。
- 目標：讓所有使用者（不論是否登入）都能把想補的直播收進一份清單，並在有空時快速找到「現在這段時間看得完」的內容；登入的使用者還能跨裝置同步。

### 6.2 ⭐ 站長指定需求（必須遵守）
1. **未登入存本機、登入後雲端同步**（站長 2026-12-28 調整後的規格）：
   - **未登入使用者可以直接使用補檔清單**，資料存在使用者本機瀏覽器（`localStorage`）。**不強制登入、不擋操作**，點擊加入按鈕時不要跳出要求登入的提示。
   - 未登入時，清單頁可放一句低調提示：「登入帳號即可跨裝置同步清單」，附登入連結即可，不要做成彈窗或阻擋畫面。
   - **已登入使用者**的清單存到雲端（Cloudflare D1），並跨裝置同步，讓手機與電腦的清單無縫接軌。沿用 `site/assets/user-system.js` 與現有後端 API 的設計模式。
   - **登入當下自動合併**：如果本機 `localStorage` 已經有清單項目，登入後自動合併／上傳到雲端帳號，以 `video_id` 去重。同步思路可參考 `syncOshiEngineWithAccount()`，以及既有把本機匿名資料合併到帳號的 `maybeMergeAnonData()`（透過 `POST /api/user/watch/merge`）。
   - **登出後切回本機模式，且不外洩帳號資料**：登出後畫面改回顯示這台裝置自己的本機清單，不可繼續顯示帳號的雲端清單，也不可把雲端清單複製到本機清單。
2. **文案與命名交由 Antigravity 自由發揮**：
   - **不要直接寫死「稍後再看」四個字**作為按鈕或頁面名稱。
   - 請構思更貼合 HoloDocchi「追台／補檔」調性的按鈕與頁面措辭。以下只是方向參考，**請自由發揮**：
     - 「加入補檔清單」「待補」「等等再補」
     - 「補檔口袋」「補檔筆記」「想補的台」
     - 「有空再看」「存起來補」
   - 請提出 2～3 組候選名稱（按鈕文字＋頁面標題＋空狀態文案），並說明推薦哪一組與理由，最後由站長決定。
3. **延伸玩法開放發揮**：
   - 「依空檔時間挑片」是核心亮點之一：讓使用者選「現在有多少時間？」（30 分／1 小時／2 小時／3 小時以上），依存檔長度挑出放得進去的影片；太長的直播可搭配既有的中文章節，只推薦精華段。
   - 除此之外，**請自由發揮其他好用的補檔整理點子**，例如：
     - 依成員／主推篩選（主推可用 `HoloUser.getState().primaryOshi`）。
     - 已看完自動移出或移到「已看完」。
     - 存檔被下架、轉私人或無法播放時標示狀態。
     - 會員限定或不存檔影片在加入前提醒可能無法補檔。
     - 其他你認為能讓補檔更輕鬆的整理方式。
   - 請把你的延伸點子列在回報中，標示哪些已實作、哪些只是建議。

### 6.3 使用者看到的畫面／體驗（基本要求）
1. 首頁卡片、觀看頁（以及適合的歷史卡片）出現加入清單的按鈕。`/ptt-today/` 實查沒有影片卡片或觀看頁連結，若該頁沒有適合的位置，可以不加，並在回報中說明。
2. 未登入：點擊即可加入或移出清單，資料存在本機 `localStorage`，不會被要求登入。
3. 已登入：點擊即可加入或移出清單，資料存到雲端帳號，狀態立即反映在按鈕上。
4. 不論是否登入，按鈕的加入／已加入狀態都要正確反映目前使用中的清單（未登入看本機清單，已登入看雲端清單）。
5. 清單頁（可新增獨立頁，或放在 `/me/` 新分頁；請說明選擇）。不論放在哪裡，未登入使用者也要能開啟並使用清單頁：
   - 上方有「現在有多少時間？」選項：30 分／1 小時／2 小時／3 小時以上。
   - 列出清單項目：縮圖、標題、成員、存檔長度、加入時間、狀態。
   - 可依成員或主推篩選。
   - 未登入時可顯示低調提示「登入帳號即可跨裝置同步清單」。
6. 已看完的項目自動移出或移到「已看完」區，並可復原。

### 6.4 技術與資料規格
1. **登入狀態判斷**：使用 `window.HoloUser.getState().authenticated`；登入狀態尚未載入完成時（`loaded === false`）先不要判斷為未登入，可透過 `HoloUser.subscribe()` 等待狀態更新，避免登入使用者在載入期間先看到或寫入本機清單。
2. **本機儲存（未登入模式）**：
   - 使用新的 localStorage key，例如 `hv_local_watch_queue_v1`，不要和既有的 `hv_anon_watch_v1`、`hv_anon_favs_v1`、`hv_anon_fav_videos_v1` 混用。
   - 每筆至少保存 `video_id`、`channel_id`、`channel_name`、`video_title`、`status`、`added_at`，以 `video_id` 去重。
   - 讀寫都要包 try/catch；localStorage 不可用（例如無痕模式限制）時安靜降級，不影響觀看流程。
   - 本機清單也要設筆數上限（例如 500 筆）。
3. **登入合併規則**：
   - 登入狀態確認為已登入後，讀取本機清單；若有項目，送到雲端合併，以 `video_id` 去重。
   - 同一個 `video_id` 兩邊都有時，建議保留較早的 `added_at`；狀態若其中一邊是 `done`，請在回報中說明採用哪一邊，建議以較新的操作為準。
   - 合併成功後，本機清單的處理方式請擇一並在回報中說明：
     - 保留登入前的本機清單原樣，登出後回到這份清單；登入期間的新增、移除、完成只寫雲端。
     - 或合併成功後清空本機清單（類似 `maybeMergeAnonData()` 成功後清除本機觀看紀錄），登出後本機清單為空。
   - 合併失敗（離線、API 錯誤）時不要清除本機清單，下次載入再重試；期間畫面以雲端清單為準，並可低調提示尚未合併。
   - 合併只能執行一次或可重複執行而不產生重複項目。
4. **登出處理**：
   - 登出後立即切回本機清單，並清除記憶體中與任何本機快取中的帳號清單資料。
   - 若登入期間為了加速而快取雲端清單在本機，必須使用獨立 key，並在登出時清除（可參考 `logout()` 移除 `SYNC_CACHE_KEY` 的做法）。
5. **後端與 D1**（只供登入使用者使用；需要站長同意才能套用到正式 D1）：
   - 建議新增獨立資料表，例如 `watch_queue`，不要直接塞進 `favorites`，以免和「收藏影片」及其字幕通知功能混在一起：
```sql
CREATE TABLE IF NOT EXISTS watch_queue (
  user_id TEXT NOT NULL,
  video_id TEXT NOT NULL,
  channel_id TEXT NOT NULL DEFAULT '',
  channel_name TEXT NOT NULL DEFAULT '',
  video_title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'done')),
  added_at INTEGER NOT NULL,
  done_at INTEGER,
  PRIMARY KEY (user_id, video_id)
);
```
   - 新增 API 時沿用 `cloudflare/user-auth-api.js` 的既有模式：先檢查 `isSameOriginMutation()`（寫入時）、`isAuthConfigured()`、`getSessionUserId()`，未登入回 401 `unauthorized`（前端收到 401 時改用本機清單，不顯示錯誤）；ID 驗證沿用既有的 `VIDEO_ID_RE`、`CHANNEL_ID_RE`；文字欄位用 `cleanText()` 限制長度。
   - 路由加在 `user-auth-api.js` 既有的路徑判斷區（例如 `/api/user/favorites` 附近）。路徑名稱請自行決定，例如 `/api/user/watch-queue`，並在回報中列出。
   - 讀取清單可用 `GET`；新增、標記完成、移除用 `POST`／`PATCH`／`DELETE`。
   - 建議另外提供合併用的 API（例如 `POST /api/user/watch-queue/merge`，內容為 `{ items: [...] }`），或由前端逐筆上傳；合併時在伺服器端以 `(user_id, video_id)` 去重。
   - `cloudflare/wrangler.json` 的 `run_worker_first` 已包含 `/api/user/*`，新路徑若放在這個前綴下就不需要改設定。
   - 每位使用者的清單筆數請設上限（例如 500 筆），避免濫用。
6. **前端**：
   - 可在 `user-system.js` 的 `window.HoloUser` 新增方法（例如讀取、加入、移除、標記完成、合併），或新增一支獨立前端檔案。對外提供同一組方法，內部依登入狀態決定寫入本機或雲端。
   - 雲端寫入失敗或回 401 時，不要遺失使用者的操作：可以改寫本機清單或提示稍後重試，並在回報中說明。
   - 首頁卡片的收藏按鈕是 `homeCard()` 內的 `.card-bookmark-btn`；觀看頁播放器卡片下方 `.player-chrome-bar` 內有 `.player-bookmark`。新按鈕可放在附近，但不要改變收藏按鈕的既有行為。
7. **存檔長度**：
   - 今日清單 `/v1/catalog/today` 沒有長度欄位。
   - 歷史靜態月份檔（`youtubeStaticBase`，經 `/youtube/v1/manifest.json` 找到月份檔）每筆有 `duration`（ISO 8601，例如 `PT3H22M31S`；`P0D` 視為未知），也可用 `actual_end - actual_start` 估算（首頁 `historyDurationLabel()` 就是這樣計算）。
   - 長度未知的項目仍要列出，並標示「長度未知」，不要從清單消失。
   - 尚未結束或仍在直播的項目，標示「尚未結束」，不納入依時間挑片的結果或另外分區。
8. **依空檔時間挑片**：
   - 30 分：長度 ≤ 30 分鐘；1 小時：≤ 60 分鐘；2 小時：≤ 120 分鐘；3 小時以上：全部，或優先顯示長片。
   - 超過所選時間的長直播，如果有中文章節（先查 `/data/chapters/index.json`，再讀 `/data/chapters/videos/{videoId}.json`），可推薦其中長度放得進所選時間的章節，並附上從該章節開始的連結（`/viewer/?v={video_id}&t={start_ms/1000}`）。
9. **已看完判斷**：登入使用者可參考 `watch_history` 的 `last_position`、`watch_seconds`，或 `/me/` 收藏使用的觀看狀態；未登入使用者可參考 `HoloUser.getAnonWatchHistory()` 的本機觀看紀錄。判定規則請保守，並允許使用者手動標記完成或復原。
10. **無法觀看狀態**：歷史靜態資料的 `availability` 有 `public`、`unavailable`、`unlisted`、`unknown`。`unavailable` 可標示「已無法觀看」；資料不足時不要誤標。
11. **加入前提醒**：標題符合會員限定關鍵字（`メン限`、`メンバー限定`、`members only`、`MEMBERSHIP` 等）或不存檔關鍵字（可共用工單 3 拆出的判斷）時，加入前提醒可能無法補檔。

### 6.5 實作邊界與安全注意事項
- 未登入使用者的清單只存在他自己的瀏覽器，不送到任何伺服器。
- 登出後不可顯示或保留帳號的雲端清單內容在本機模式中。
- 合併時只上傳清單項目本身，不上傳其他本機資料。
- 不修改既有「收藏影片」的資料與行為。
- 不修改正式 D1。請提供 migration SQL 與本機測試方式，由站長決定何時套用。
- API 只能讀寫目前登入者自己的資料，不可接受由前端指定的 user_id。
- 不修改 CSP；標題等外部文字用 `textContent`。
- 新增頁面目錄時登記到 `data/ai_guide.v1.json`。

### 6.6 分階段建議
- **Phase 1**：未登入的本機清單（加入／移出、清單頁）、登入後的雲端同步、登入時合併本機清單、登出後切回本機模式、依空檔時間挑片。
- **Phase 2**：中文章節精華段推薦、已看完處理、無法觀看標示、加入前提醒。
- **Phase 3**：你提出並經站長同意的其他延伸玩法。

### 6.7 驗收標準
1. 未登入時可以加入與移出清單，不會跳出要求登入的提示或被擋住；重新整理後清單仍在，資料存在 localStorage。
2. 未登入時，清單頁可看到低調提示「登入帳號即可跨裝置同步清單」（或意思相同的文字），且不影響操作。
3. 未登入時的操作不會呼叫雲端寫入 API。
4. 登入後可加入與移出清單，重新整理後仍保留；同一帳號在另一個瀏覽器或裝置登入後，看到相同清單。
5. 未登入時先加入幾筆清單，再登入，這些項目會自動合併到雲端帳號；與雲端重複的 `video_id` 只保留一筆。
6. 合併失敗時本機清單不會被清除，之後可以重新合併。
7. 登出後畫面切回本機清單，看不到帳號的雲端清單內容；檢查 localStorage 也沒有殘留帳號清單資料。
8. 未登入直接呼叫新 API 時回 401；跨來源寫入被拒絕。
9. 按鈕與頁面沒有使用「稍後再看」作為名稱，並附上 2～3 組候選名稱與推薦理由。
10. 選擇 30 分／1 小時／2 小時時，只顯示長度放得進去的存檔；長度未知的項目有標示。
11. 長直播若有中文章節，會推薦放得進所選時間的精華段，點擊後從該章節開始播放。
12. 可依成員或主推篩選清單。
13. 已看完的項目依設計移出或移到「已看完」，並可復原。
14. 既有「收藏影片」功能行為不變（`node test_user_auth_system.js` 通過）。
15. 桌機與手機寬度、深色模式正常；Console 無 CSP 錯誤。

---

## 工單 7：推し周邊（官方グッズ）截止日曆＋推し專區「即將截止」提醒

### 7.1 背景與目標
- 生日與周年周邊大多是限時受注，截止時間以日本時間為準，台灣粉絲容易錯過。
- Docchi News 已有周邊相關內容，但只是新聞流，沒有把受付開始、截止、發售日整理成日曆與倒數。
- 實查 2026-12 月份日報的 `announcements[].type`，與周邊相關的值很多且不固定，例如 `merchandise`、`voice_merch`、`collab_merch`、`merch_release`、`birthday_merch_and_music`、`anniversary_merch`、`merch_and_event`、`merch_and_concert`、`campaign_and_merch` 等；前端 `daily-digest.js` 的 `publicTypeLabel()` 會把 `merch_and_event` 顯示為「活動・周邊」。因此不能只靠單一 type 判斷，需要搭配標題與內文關鍵字。
- 少數 announcement 有 `sources` 欄位，內容可能包含官方商店連結，例如 `https://shop.hololivepro.com/products/...`。

### 7.2 使用者看到的畫面／體驗
1. 新增周邊清單與月曆頁（例如 `/goods/` 或 `/merch/`，請在回報中說明選擇）：
   - 頂部「即將截止」依截止時間排序，顯示剩餘天數，時間以台北時間顯示，並可附註日本時間。
   - 月曆上標示受付開始、截止、發售日。
   - 可依主推或成員篩選。
2. `/oshi/` 推し專區與首頁「我的推」相關區塊顯示小卡：「你的推有 N 項周邊將在 3 天內截止」，點擊前往清單頁或官方商店。
3. 每項商品顯示資料確認日期，並提醒「以官方商店為準」。

### 7.3 技術與資料規格
1. **Phase 1 資料來源**：從 Docchi News 既有月份檔（`dailyDigest.base` 的 `/data/daily-digest/months/{month}.json`）抽取。
   - 候選項目：`announcements[]` 中 `type` 含 `merch`、`goods`，或標題／摘要含「グッズ」「周邊」「受注」「販売」等字樣的項目。
   - 日期來源：`event_date_text`（例如「2027-01-12 18:00 JST 周邊截止」「至 2027/01/11 08:59 JST」）與 `follow_up_dates`。
   - 日期文字格式不一致，自動抽取只能當草稿，**必須人工校對**。
2. **結構化資料**（建議 `site/data/goods/deadlines.v1.json`）：
```json
{
  "schema_version": 1,
  "kind": "holodocchi.goods_deadlines",
  "updated_at": "YYYY-MM-DD",
  "items": [
    {
      "item_id": "",
      "title_zh": "",
      "member_keys": [],
      "order_start_at": null,
      "deadline_at": "2027-01-12T18:00:00+09:00",
      "release_at": null,
      "shop_url": "",
      "source_daily_date": "YYYY-MM-DD",
      "source_announcement_id": "",
      "status": "unknown",
      "checked_at": "YYYY-MM-DD",
      "reviewed": false
    }
  ]
}
```
   - 時間一律保存含時區的 ISO 8601（日本時間 `+09:00`），顯示時換算成台北時間（`Asia/Taipei`）。只有日期、沒有時間的截止日，以日本時間當天 23:59 計算，並在畫面上註明。
   - `status`：`upcoming`、`open`、`closed`、`sold_out`、`unknown`。
   - `checked_at` 是狀態確認日期；`reviewed: false` 的項目不公開顯示。
   - `member_keys` 對照 `/assets/oshi/oshi-registry-all-68.json`；`member_names` 是名稱文字，需要轉換成 member_key 或 channel_id。
3. **主推與成員篩選**：
   - 登入使用者的主推可由 `HoloUser.getState().primaryOshi` 取得（channel_id），並由 `syncOshiEngineWithAccount()` 跨裝置同步。
   - 推し主題引擎 `window.HoloOshiEngine` 的本機狀態也有 `primaryOshi`（member_key），未登入時可用本機主推。這個篩選只是顯示偏好，不涉及個人清單，可以讓未登入使用者也使用。
4. **提醒小卡**：
   - `/oshi/`（`site/oshi/index.html`）目前是成員典藏館入口，列出ロボ子さん、百鬼あやめ、兎田ぺこら、大空スバル、さくらみこ等成員卡片；小卡可放在頁面標題區（`.oshi-head`）下方。
   - 首頁沒有固定名稱為「我的推」的區塊；請找首頁與主推或關注成員相關的位置放置，若沒有合適位置，可只放在 `/oshi/`，並在回報中說明。
   - 沒有主推、沒有即將截止的周邊、或資料載入失敗時，不顯示小卡。
   - 小卡可關閉，並記住關閉狀態（這只是 UI 偏好，可以存在本機）。
5. **剩餘天數**：以截止時間減去目前時間計算，不足 1 天顯示「今天截止」或剩餘小時數。

### 7.4 實作邊界與安全注意事項
- Phase 1 不爬官方商店，只使用 Docchi News 既有資料加人工校對。
- 外部連結只允許 `https://`，並使用 `rel="noopener noreferrer"`。
- 不修改 CSP；文字用 `textContent`。
- 新增頁面目錄時登記到 `data/ai_guide.v1.json`。
- 頁面註明「日期與販售狀態以官方商店為準」。

### 7.5 分階段建議
- **Phase 1**：從 Docchi News 抽取＋人工校對的結構化資料、清單與月曆頁、即將截止排序、主推／成員篩選、`/oshi/` 提醒小卡。
- **Phase 2（選配）**：評估是否自動抓取官方商店資料（https://shop.hololivepro.com/ ）。是否有可穩定讀取的商品資料格式尚未驗證，需先確認官方網站的使用條款，並經站長同意後才進行。

### 7.6 驗收標準
1. 產生結構化周邊資料，每筆都有 `checked_at`，未校對的項目不會顯示在頁面上。
2. 清單頁頂部「即將截止」依截止時間排序，顯示剩餘天數，時間以台北時間顯示。
3. 月曆能標示受付開始、截止、發售日。
4. 可依主推或成員篩選；登入使用者的主推與帳號同步一致。
5. `/oshi/` 在主推有 3 天內截止的周邊時顯示「你的推有 N 項周邊將在 3 天內截止」，點擊可前往清單或官方商店。
6. 沒有主推或沒有即將截止項目時，不顯示小卡。
7. 日本時間與台北時間換算正確（例如 2027-01-12 18:00 JST 顯示為台北時間 17:00）。
8. 頁面有「以官方商店為準」與確認日期。
9. 桌機與手機寬度、深色模式正常；Console 無 CSP 錯誤。

---

## 交付回報格式
每一項功能請分別回報：
1. 分支名稱與 PR 連結（確認沒有直接推或合併到 `main`）。
2. 修改與新增的檔案清單。
3. 實作方式與和本工單不同之處（若有）。
4. 測試方式與結果（寫出實際執行的指令，含桌機與手機寬度截圖），並附上開工前的預檢基準結果。
5. 尚未完成或需要站長決定的事項（例如工單 6 的名稱候選、D1 migration 套用時間、工單 2 的陣容核對）。
6. 確認沒有部署到正式站、沒有修改正式 D1、沒有修改 CSP。
