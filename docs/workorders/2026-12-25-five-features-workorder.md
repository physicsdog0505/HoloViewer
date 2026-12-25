# HoloDocchi 工程工單：五項新功能

- 目標網站：https://holodocchi.com/
- Repo：physicsdog0505/HoloViewer（公開 repo，預設分支 main）
- 工單日期：2026-12-25（台北時間）
- 範圍：以下五項功能已由站長拍板，請依序實作、各自驗收。

| # | 功能 | 主要影響範圍 |
|---|---|---|
| 1 | 接力直播自動換台（Relay Queue & Auto-Switch） | 首頁、/viewer/ |
| 2 | /me/ 推活回顧卡（PNG）＋免登入本機紀錄 JSON 備份／還原 | /me/ |
| 3 | PWA 系統分享接收（Web Share Target）＋視窗重用（Launch Handler） | manifest、/viewer/ |
| 4 | 多視角「Mixer 音控台」 | /viewer/ 多視角 |
| 5 | AI 翻譯有誤一鍵回報（自動發到討論區＋供排程偵測） | /viewer/ 字幕區、討論 API |

---

## 0. 開工前必讀：實查到的現況（2026-12-25 晚間，以線上站與 repo main 為準）

### 0.1 檔案路徑對照
每日快照裡的檔名是扁平化命名，repo 內的實際路徑如下。**請一律以 repo 實際路徑為準**：

| 快照檔名 | 站上路徑 | repo 路徑 |
|---|---|---|
| manifest.webmanifest | /manifest.webmanifest | site/manifest.webmanifest |
| assets_viewer-standalone.js / .css | /assets/viewer-standalone.js / .css | site/assets/viewer-standalone.js / .css |
| viewer.html | /viewer/ | site/viewer/index.html |
| assets_app.js | /assets/app.js | site/assets/app.js |
| home.html | / | site/index.html |
| assets_user-system.js | /assets/user-system.js | site/assets/user-system.js |
| me-dashboard.js / .css | /assets/me-dashboard.js / .css | site/assets/me-dashboard.js / .css |
| （/me/ 頁面） | /me/ | site/me/index.html |
| assets_oshi_oshi-theme-engine.js | /assets/oshi/oshi-theme-engine.js | site/assets/oshi/ 下同名檔 |
| assets_youtube-embed-policy.js | /assets/youtube-embed-policy.js | site/assets/youtube-embed-policy.js |
| assets_discuss.js | /assets/discuss.js | site/assets/discuss.js |
| discuss.html | /discuss/ | site/discuss/index.html |
| assets_config.js | /assets/config.js | site/assets/config.js |
| （CSP 設定） | 回應標頭 | site/_headers |

注意：線上版的 viewer-standalone.js、user-system.js、app.js 與 12/25 早上的快照內容不同（站上當天仍有更新），請以 repo main 最新版為準。

### 0.2 CSP（site/_headers，線上回應標頭一致）
- default-src 'none'；manifest-src 'self'
- script-src 'self' https://www.youtube.com https://static.cloudflareinsights.com https://www.clarity.ms https://scripts.clarity.ms
- **style-src 'self'**（未設 font-src，字型會落到 default-src 'none'）
- img-src 'self' data: https:
- connect-src 已包含 https://holoviewer-public-api.singlebagel.workers.dev 與 https://holoviewer-discussion-api.singlebagel.workers.dev
- frame-src https://www.youtube-nocookie.com https://www.youtube.com
- form-action 'none'；frame-ancestors 'none'

因此：
- 不可新增 inline script、inline style 屬性或 <style> 區塊；動態樣式請用 CSSOM（element.style.setProperty）或外部 CSS class。
- 不可載入 Google Fonts 或其他外部字型。/assets/oshi/oshi-theme-engine.js 的 ensureGoogleFont() 目前已是空實作，註解也寫明 CSP 不允許外部字型。
- 不可用 HTML form 送出（form-action 'none'），一律用 JS 事件加 fetch。
- **本次五項功能都不應修改 CSP。**

### 0.3 YouTube 嵌入規範
- 不可在 YouTube 影片畫面上疊加任何自製覆蓋物（按鈕、面板、提示條都要放在播放器外框之外）。
- 每個播放器最小 200×200px。/assets/multiview-grid24-core.js 已有 minVideoGridSpan(colW, rowH) 防呆，新增面板時不可把影片格壓到小於 200×200。
- 播放器由 /assets/youtube-embed-policy.js 的 HoloViewerYoutubeEmbed.mount() 建立，請沿用，不要自行建立 iframe。

### 0.4 既有資料來源與 API
- 今日直播清單：GET https://holoviewer-public-api.singlebagel.workers.dev/v1/catalog/today，回傳 { schema_version, as_of, freshness, completeness, checkpoint, streams: [...] }。
- streams 每筆欄位：video_id, title, channel_id, channel_name, group, lifecycle_state, observed_at, start_at, avatar_url, member_accent, member_accent_dual, support_mode, support_color_source, source_label, stale。
- lifecycle_state 實際出現的值：live、upcoming、ended、stale。程式中另有把 waiting 視為待機的判斷。
- start_at 是 ISO 時間（UTC，結尾 Z）；upcoming 時是預定開播時間，已開播時是實際開播時間。少數筆可能缺 start_at。
- 首頁每 30 秒重新載入（app.js 的 homePollTimer）；/viewer/ 的 loadCatalog() 每 120 秒刷新（CATALOG_REFRESH_INTERVAL_MS=120_000），並會優先讀首頁共用快取 holoviewer-home-catalog-v1。
- 成員資料：/data/channels/profiles.v1.json（profiles[]：channel_id, display_name, avatar_url, member_accent…）。

### 0.5 /viewer/ 既有參數與音訊模型
- 影片參數：stream、v（可重複）、streams（逗號分隔）；另有 ch、day/date、grid/holodex、layout（equal/primary/grid24）、workspace（sidebar/focus）、primary、audio、mode=multi、ptt、t/start、collab_event 等。
- extractStreamIdParam() 已能解析純 11 碼 ID，以及 youtube.com / www / m.youtube.com 的 /watch?v=、/live/、/embed/、/shorts/，和 youtu.be/ 短網址。
- updateUrl() 會用 buildViewerQuery() **重建整個查詢字串**，沒被 buildViewerQuery() 納入的參數會在下一次更新網址時被清掉。新增參數時必須同步加進 buildViewerQuery()。
- 音訊目前是「靜音／解除靜音」模型，程式中沒有任何 setVolume()/getVolume() 呼叫：
  - audioMaster：目前發聲的視角索引（URL 參數 audio）。
  - setAudioMaster(index)：只讓該視角 unMute()，其他全部 mute()。
  - equalAudioAll 與 equalAudioMutedIds：equal 版型下 #equalAudioGroup 的「單台發聲／全部開聲」，全部開聲時可逐台切換靜音。
  - focusAudioOnIndex(index)：各卡片 .player-chrome-bar 上的 .player-audio-pick 按鈕行為。
  - syncAudioVisualState()：同步聲音按鈕外觀。
  - 鍵盤 M：切換目前音訊播放器靜音。
- 每張播放器卡片下方有 .player-chrome-bar（含 audioPick、label、bookmark、reload、remove）。
- 多視角工具列 #viewerControls 內有 #layoutGroup、#equalAudioGroup、#collabAutoSyncControl 等。
- 播放器舞台是 #stage.viewer-stage。

### 0.6 通用要求
- 不部署、不合併到 main、不改動正式資料，除非站長另外同意。完成後回報修改檔案清單、測試結果與截圖。
- 新增 UI 文字使用繁體中文，風格與現有頁面一致，並支援 site-dark.css 深色模式。
- 所有新功能都要能在功能失敗時安靜降級，不影響原本觀看流程。

---

## 工單 1：接力直播自動換台（Relay Queue & Auto-Switch）

### 1.1 目標與範圍
接力企劃（例如 12/24 的 #ホロクリスマス歌枠リレー）每 20～30 分鐘換一位成員的頻道開播，觀眾得手動找下一棒。本功能要把同一場接力的各棒排成佇列，在 /viewer/ 自動接續播放，並在活動結束後用同一條連結依序補檔。

包含：自動偵測接力、首頁手動勾選排序、可分享連結、/viewer/ 棒次進度條、10 秒倒數自動換台、VOD 補檔連播。
不包含：多畫面同時播放接力各棒、後端新增資料表（第一版純前端）。

### 1.2 接力怎麼判定（站長不需要手動提供）
以自動偵測為主、手動組成為輔。

**自動偵測規則（保守，寧可漏抓也不要誤抓）：**
1. 資料來源：/v1/catalog/today 的 streams（首頁與 /viewer/ 都已在載入）。
2. 候選條件：標題正規化（全形轉半形、大小寫不拘）後符合以下任一：
   - 含有 hashtag，且該 hashtag 含「リレー」或「relay」，例如 #ホロクリスマス歌枠リレー、#マイクラリレー2026。
   - 標題含「歌枠リレー」「リレー配信」「relay」。
3. 分組鍵：優先使用共同的接力 hashtag（正規化後完全相同）。沒有 hashtag、只有關鍵字的，以「關鍵字＋同一天」暫分一組。
4. 排除誤判：
   - 標題是「觀看別人的接力」，例如實查到的「【メン限】歌枠リレー聞いて作業しながら雑談」。含「リレー聞いて」「リレー同時視聴」「リレー見る」等字樣的排除。
   - 同一 channel_id 在同一組出現多次時，只保留時間最早的一筆（避免同一成員的預告或重播被當成另一棒）。
   - 會員限定、unarchived 的棒次可以保留在清單中，但標記「可能無法嵌入播放」。
5. 序列條件：依 start_at 排序，相鄰兩棒間隔需在 10～45 分鐘之間（典型為 15～30 分鐘）；缺 start_at 的筆不參與自動分組。
6. 一組至少 2 棒才顯示接力卡片。
7. 排序：依 start_at 由早到晚就是棒次順序。

**手動組成（萬用備案）：**
- 首頁「今日直播」區新增「自組接力」入口，進入勾選模式。
- 使用者可勾選多場直播或待機室（也可從歷史日期挑選已結束影片），已選清單可拖曳排序。拖曳可參考 app.js 自訂觀看清單既有的 draggable 實作（.selected-item、dragstart）。手機需提供上移／下移按鈕，因為觸控拖曳不一定可用。
- 按「開始接力觀看」進入 /viewer/ 接力模式，並可「複製接力連結」分享。

### 1.3 URL 規格
- 建議格式：/viewer/?relay=<id1>,<id2>,<id3>&ptt=video（依棒次順序）。
- relay 內每個 ID 都用 extractStreamIdParam() 同等規則驗證，去重，建議上限 40 棒。
- 必須把 relay 納入 buildViewerQuery()，否則 updateUrl() 會把它清掉。
- 進入接力模式時，streams 只載入「目前這一棒」，不要把所有棒同時開成多視角。
- 自動偵測到的接力卡片直接產生上述連結，不需要另存後端資料。

### 1.4 UI/UX 與互動規格
**首頁**
- 偵測到接力時，在今日直播列表上方顯示「接力直播」卡片：企劃 hashtag、棒數、第一棒時間、目前進行到第幾棒、各棒成員頭像列。
- 卡片按鈕：「一鍵追整場接力」。活動已全部結束時，按鈕文字改為「依序補檔整場接力」。

**/viewer/ 接力模式**
- 在播放器舞台 #stage **外部下方**新增一條接力進度條（不可放在影片畫面內，也不可蓋住 .player-chrome-bar 的操作）：
  - 顯示「上一棒（成員）→ 第 N 棒・進行中（成員）→ 下一棒（成員）」。
  - 可橫向捲動查看全部棒次，點任一棒可手動跳轉。
  - 下一棒尚未開播時顯示預定時間（start_at 轉台北時間）。
- 觸發自動換台時，在同一條進度條內顯示：「下一棒 OO 已開始，10 秒後自動切換」，附兩顆按鈕：
  - 「立即前往」
  - 「暫停切換（留在本台聽安可）」
- 暫停後，本棒顯示「已暫停自動切換」，並保留「前往下一棒」按鈕，直到使用者手動切換。
- 切換完成後顯示短暫提示「已切換到第 N 棒：成員名」。

### 1.5 自動換台條件（狀態機）
接力進行中，每 30 秒檢查一次下一棒狀態（可搭配線上既有 catalog 刷新；頁面在背景時暫停檢查）。

觸發倒數的條件（符合任一）：
1. 目前這一棒的播放器狀態變成 YT.PlayerState.ENDED。
2. 目前這一棒在 catalog 中變成 ended。
3. 下一棒由 upcoming 轉為 live，且目前時間已達下一棒的 start_at（容許提前 60 秒，處理提早開播）。

規則：
- 倒數 10 秒，每秒更新。
- 倒數結束後，對目前播放器呼叫 loadVideoById(下一棒 videoId)，並更新 streams、標題、PTT 專串與網址（保留 relay 參數）。若目前是單播放器，也可改為只替換該播放器的影片，不要重建整個頁面。
- 若下一棒到了預定時間仍是 upcoming，繼續等待，不跳過；超過預定時間 15 分鐘仍未 live，進度條顯示「下一棒尚未開播」，並提供「跳到下一棒」。
- 若下一棒無法嵌入（播放器 onError 100/101/150），顯示提示並提供跳到再下一棒。
- 最後一棒結束時顯示「接力已結束」，不再倒數。
- 使用者手動跳棒後，以手動選擇的棒次為目前棒次。

### 1.6 活動結束後的 VOD 補檔連播
- 同一條 relay 連結在所有棒次結束後仍可使用。
- 進入時若全部棒次皆為 ended，進入「補檔連播」模式：從第一棒（或連結指定的棒次）開始播放，該棒 ENDED 後直接載入下一棒，不需等待直播狀態。
- 補檔模式的進度條顯示「補檔連播 第 N / M 棒」，並提供「上一棒」「下一棒」。
- 若某棒沒有存檔或無法嵌入，提示後自動跳到下一棒。
- 注意：/v1/catalog/today 只涵蓋近期直播，較早的接力可能已不在清單中。補檔模式不可依賴 catalog 才能播放，relay 參數中的 ID 本身就足以依序播放。

### 1.7 邊界條件與合規
- 進度條、倒數提示一律在播放器外部下方。
- 自動切換只能換影片，不可自動取消使用者的靜音狀態。
- 自動播放可能被瀏覽器阻擋：若切換後未開始播放，顯示「點一下開始播放」。
- 自動偵測失敗時不顯示卡片即可，不可報錯。
- 不新增後端寫入。

### 1.8 驗收標準
1. 用含 #ホロクリスマス歌枠リレー 的測試資料（可 mock /v1/catalog/today），首頁出現接力卡片，棒次依 start_at 排序。
2. 「歌枠リレー聞いて作業」這類標題不會被併入接力。
3. 手動勾選 3 場、拖曳調整順序後，產生的連結在另一個瀏覽器開啟時順序相同。
4. 接力模式下網址經過 updateUrl()（例如切換版面、分享時間點）後，relay 參數仍保留。
5. 模擬目前棒次 ENDED，進度條出現 10 秒倒數；倒數結束自動切到下一棒。
6. 按「暫停切換」後不會自動切換；按「立即前往」立即切換。
7. 進度條與倒數提示不覆蓋任何 YouTube 影片畫面（桌機與手機寬度都要檢查截圖）。
8. 全部棒次 ended 時，同一連結可從第一棒依序補檔播放到最後一棒。

---

## 工單 2：/me/ 推活回顧卡（PNG 分享圖卡）＋免登入本機紀錄 JSON 備份／還原

### 2.1 目標與範圍
/me/ 已有累計時長、成員佔比、探索星圖（#meConstellation）與成員排行（#meChannelRank），但沒有可以分享成圖片的出口，也沒有本機紀錄備份。本功能補上：
1. 純前端 <canvas> 產生推活回顧卡 PNG。
2. 未登入本機匿名模式的 JSON 匯出備份與匯入還原。

### 2.2 既有資料對照
- 登入狀態：window.HoloUser.getState()。
- 未登入時，/me/ 由 me-dashboard.js 的 buildLocalDashboard() 從 HoloUser.getAnonWatchHistory() 計算；登入時讀 GET /api/user/dashboard?range=...&source=...。
- 區間：currentRange 可為 all、30d、7d、year（搭配 selectedYear）、month（搭配 selectedMonth）；來源 currentSource 可為 all、viewer、music。區間文字由 rangeDisplayLabel() 產生（例如「近 30 天」「2026 年」「全站累計全部」）。
- 統計結果結構：summary.total_seconds、summary.total_videos、summary.total_channels、channels[]（channel_id, channel_name, watch_seconds, video_count, percentage）。
- 本機匿名 localStorage key（定義於 user-system.js）：
  - hv_anon_watch_v1：觀看紀錄陣列，每筆含 video_id, source（viewer/music）, channel_id, channel_name, video_title, watch_seconds, last_position, stat_date, stat_hour, last_watched_at；最多保留 100 筆。
  - hv_anon_favs_v1：關注成員 channel_id 陣列（最多 100）。
  - hv_anon_fav_videos_v1：收藏影片 video_id 陣列（最多 200）。
  - hv_anon_pause_v1："1" 表示暫停本機紀錄。
  - hv_primary_oshi_v1：主推 channel_id。
- Oshi UI Kit 設定：holodocchi.oshi.v2（oshi-theme-engine.js），內容含 mode、primaryOshi、selectedOshis、variants。
- 配色來源：
  - Oshi registry：/assets/oshi/oshi-registry-all-68.json，members[] 內有 member_key、channel_id、name_zh、multi_oshi.penlight_color、variants.default.light / dark（bg, surface, surface_2, primary, secondary, tertiary, brand_main）。
  - 可用 window.HoloOshiEngine.getMember(key)、getMemberByChannel(cid)、loadState()。
- 星圖：#meConstellation 內是 SVG，成員頭像用 SVG <image> 指向 m.avatar_url（多為 https://yt3.ggpht.com/...）。

### 2.3 回顧卡 UI/UX
- 在 /me/ 總覽分頁（#mePaneOverview）統計區附近新增按鈕「產生推活回顧卡」。目前區間沒有觀看紀錄時按鈕停用，並提示「這個區間還沒有觀看紀錄」。
- 點擊後開啟預覽對話框：
  - 比例切換：「X 橫圖 1200×675」／「手機直圖 1080×1350」。
  - 預覽圖。
  - 按鈕：「下載 PNG」「複製圖片」「關閉」。
- 圖卡內容（使用 /me/ 當下選取的區間與來源）：
  - 標題：例如「我的推活回顧」，加上區間文字（rangeDisplayLabel()）與來源（全部／直播／歌回）。
  - 累計觀看時長（小時與分鐘）、觀看影片數、看過的成員數。
  - Top 3～5 成員：名稱、時長、佔比，以橫條或比例條呈現，顏色用各成員 member_accent 或 penlight_color。
  - 探索星圖縮圖。
  - 整體配色套用目前 Oshi UI Kit v2.0 的主推／雙推配色；未設定主推時使用站上預設配色。深色模式下輸出深色版配色。
  - 角落低調浮水印 holodocchi.com。
  - 不放使用者的 Google／Discord 名稱或頭像，除非使用者另外選擇（第一版不放）。
- 下載檔名建議：holodocchi-oshi-recap-<區間>-<橫或直>.png。
- 「複製圖片」使用 navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])。不支援時隱藏此按鈕，只保留下載，並提示可改用下載。

### 2.4 技術實作指引
- 建議新增獨立檔案 site/assets/me-recap-card.js 與對應 CSS，由 site/me/index.html 載入，避免把 me-dashboard.js 撐得更大。資料直接取用 /me/ 目前渲染的統計結果（建議在 renderDashboardData() 保存最近一次的 data 與 state 供圖卡使用）。
- 星圖縮圖做法（擇一，需避免 canvas 被污染）：
  1. 建議：把 #meConstellation 內的 SVG clone 出來，將其中每個 <image> 的外部頭像先以 fetch 取得並轉成 data: URL 後再內嵌，最後序列化成 SVG 以 data:image/svg+xml 載入 Image 畫到 canvas。
  2. 或直接在 canvas 上重畫簡化版星圖（圓點＋成員代表色），頭像載入失敗時畫成員代表色圓點加名字縮寫。
- 跨域圖片：畫任何外部頭像前，Image 必須先設定 crossOrigin = 'anonymous' 再設定 src。實查 yt3.ggpht.com 與 i.ytimg.com 目前回應 access-control-allow-origin: *，但仍要處理失敗情況：載入失敗或逾時就改畫代表色圓點。匯出前用一次測試性的 toBlob() 確認沒有 SecurityError；若被污染，改用不含外部圖片的版本再輸出。
- 字型：canvas 只能使用系統字型堆疊，例如 system-ui, -apple-system, "Segoe UI", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif。不可載入 Google Fonts（CSP 會擋）。
- 輸出解析度固定為 1200×675 與 1080×1350，不隨裝置像素比改變。

### 2.5 本機紀錄 JSON 備份／還原
**位置**：/me/ 設定分頁（#mePaneSettings）的 .me-setting-footer，放在「清空站內觀看紀錄」（#meClearAllBtn）之前，新增「本機紀錄備份」區塊，包含「匯出備份 JSON」與「匯入還原」兩顆按鈕。未登入時顯示；登入使用者的資料在雲端，登入狀態下可隱藏或標示「此備份只包含這台瀏覽器的本機匿名紀錄」。

**匯出格式：**
~~~json
{
  "format": "holodocchi-local-backup",
  "version": 1,
  "exported_at": "2026-12-25T15:00:00.000Z",
  "data": {
    "hv_anon_watch_v1": [],
    "hv_anon_favs_v1": [],
    "hv_anon_fav_videos_v1": [],
    "hv_anon_pause_v1": "0",
    "hv_primary_oshi_v1": "UC...",
    "holodocchi.oshi.v2": {}
  }
}
~~~
- 檔名建議：holodocchi-backup-YYYYMMDD.json。
- 不存在的 key 可省略。

**匯入驗證：**
- 必須是合法 JSON，format 等於 holodocchi-local-backup，version 等於 1。
- hv_anon_watch_v1 必須是陣列，每筆 video_id 符合 ^[A-Za-z0-9_-]{11}$、channel_id 符合 ^UC[A-Za-z0-9_-]{20,30}$，數值欄位轉為非負數。
- hv_anon_favs_v1、hv_primary_oshi_v1 驗證 channel_id 格式；hv_anon_fav_videos_v1 驗證 video_id 格式。
- 檔案大小上限建議 2 MB。
- 驗證失敗時顯示原因，不寫入任何資料。

**匯入方式（讓使用者選）：**
- 先顯示摘要：備份時間、觀看紀錄筆數、關注成員數、收藏影片數。
- 「合併」：
  - 觀看紀錄以 video_id + source 為鍵合併；同一筆取較大的 watch_seconds、較晚的 last_watched_at，其餘欄位以較新的為準。
  - 關注成員與收藏影片取聯集。
  - 合併後仍遵守既有上限（觀看 100、關注 100、收藏影片 200），超過時保留 last_watched_at 較新的。
- 「覆蓋」：以備份內容取代上述本機 key，需再次確認「覆蓋後目前這台的本機紀錄會被取代」。
- 匯入前，先把目前的本機資料自動下載一份「匯入前備份」，或至少在確認框中提醒先匯出。
- 完成後重新載入 /me/ 統計並顯示結果。

### 2.6 邊界條件
- localStorage 不可用（無痕模式或被封鎖）時，按鈕停用並提示。
- 匯入內容一律當作資料處理，不可插入 HTML。
- 匿名觀看紀錄本身最多 100 筆，匯出的就是目前保存的內容；可在備份區加一行說明。

### 2.7 驗收標準
1. 在 /me/ 選擇不同區間（近 7 天、近 30 天、某年、某月、全部），圖卡數字與頁面顯示一致。
2. 可輸出 1200×675 與 1080×1350 兩種 PNG，內容包含時長、Top 成員佔比、星圖縮圖、Oshi 配色與 holodocchi.com 浮水印。
3. 匯出 PNG 時 Console 沒有 CSP 錯誤，也沒有 canvas tainted（SecurityError）。
4. 模擬頭像載入失敗時，圖卡仍能輸出，以代表色圓點代替頭像。
5. 支援的瀏覽器可複製圖片並貼到其他應用程式；不支援時只顯示下載。
6. 匯出的 JSON 符合上述格式；匯入壞檔、錯誤 format、錯誤 ID 時被拒絕且資料不變。
7. 合併不會重複累加同一筆時長；覆蓋前有二次確認。
8. 未登入狀態下可完整使用備份與還原。

---

## 工單 3：PWA 系統分享接收（Web Share Target）＋視窗重用（Launch Handler）

### 3.1 目標與範圍
站上已有 /manifest.webmanifest（display: standalone、兩種尺寸圖示、4 組 shortcuts），但沒有 share_target、launch_handler，也沒有 Service Worker（/sw.js 不存在，會回首頁 HTML）。本功能讓使用者在 YouTube App、X、Discord、LINE 按「分享」後選 HoloDocchi，直接進入 /viewer/；並讓已開啟的 HoloDocchi 視窗被重用，避免重複開窗同時出聲。

### 3.2 manifest 修改
在 site/manifest.webmanifest 保留現有欄位，新增：
~~~json
"share_target": {
  "action": "/viewer/",
  "method": "GET",
  "params": { "title": "title", "text": "text", "url": "url" }
},
"launch_handler": {
  "client_mode": ["focus-existing", "auto"]
}
~~~
- action 使用 /viewer/，因為分享目標必須是實際存在的頁面。未知路徑會因 SPA fallback 回首頁 HTML，不適合作為接收頁。
- 不需要為此新增 Service Worker。

### 3.3 關於 launch_handler 的重要說明
- client_mode 設為 focus-existing 時，瀏覽器只會把既有視窗叫到前景，**不會**把新網址載入該視窗；分享進來的網址要由頁面透過 window.launchQueue.setConsumer() 接收。
- 因此 /viewer/（以及首頁，因為捷徑可能開在首頁）需加入 launchQueue consumer：
  - 取得 launchParams.targetURL，若其中含 title/text/url 分享參數，就執行 3.4 的解析與導向。
  - 若 targetURL 是一般頁面（例如捷徑），就在既有視窗內導向該頁。
- 若不實作 launchQueue consumer，請改用 "client_mode": ["navigate-existing", "auto"]，讓既有視窗直接載入分享網址。二擇一，並在回報中說明採用哪一種。
- 既有視窗若正在 /viewer/ 播放，收到新分享時直接切換到新影片即可，不要再開新視窗。

### 3.4 分享接收處理
在 /viewer/ 初始化解析參數之前處理：
1. 讀取網址中的 url、text、title。三者都不存在時，照原本流程。
2. 依序從 url、text、title 中找出 YouTube 影片 ID：
   - 先看整個欄位是否為網址；text 可能是「標題文字＋網址」，需用正則抽出其中的 http(s) 連結逐一檢查。
   - 支援 youtube.com/watch?v=、m.youtube.com/watch?v=、youtu.be/、youtube.com/live/、youtube.com/shorts/、youtube.com/embed/，以及 music.youtube.com/watch?v=。
   - 可直接擴充或重用既有 extractStreamIdParam()。
   - X 貼文分享通常把連結放在 text 或 url，兩處都要找。
3. 找到 ID：以 history.replaceState 將網址換成 /viewer/?stream=<videoId>&ptt=video，並讓頁面以該影片初始化（或 location.replace 到該網址）。
4. 找不到 ID：不要白畫面。顯示友善引導區塊：「找不到可以播放的 YouTube 影片連結」，列出收到的文字（純文字顯示），並提供：
   - 輸入框讓使用者貼上 YouTube 連結。
   - 「前往今日直播」按鈕連到首頁。
5. 若分享內容本身已是 holodocchi.com/viewer/ 連結，直接解析其中的 stream/streams 參數。

### 3.5 邊界條件與合規
- 不修改 CSP；manifest 仍由同源提供，manifest-src 'self' 不受影響。
- 分享參數視為不可信輸入，顯示時只能用 textContent。
- 支援程度：Android Chrome 與桌機 Chrome／Edge 安裝 PWA 後支援最完整；iOS Safari 不支援 share_target。這是漸進增強，不支援的平台維持原樣。
- 不影響既有 shortcuts。

### 3.6 驗收標準
1. /manifest.webmanifest 仍是合法 JSON，Content-Type 仍為 application/manifest+json，並包含 share_target 與 launch_handler。
2. 直接開啟 /viewer/?url=https://youtu.be/<id> 會進入該影片並帶 ptt=video。
3. /viewer/?text=標題%20https://www.youtube.com/live/<id> 與 m.youtube.com 連結都能正確解析。
4. /viewer/?text=沒有連結的文字 顯示友善引導，不是白畫面。
5. 安裝為 PWA 後，從 YouTube App 分享到 HoloDocchi 可進入對應觀看頁（Android 或桌機實測）。
6. 已開啟 HoloDocchi 視窗時再次從分享或捷徑啟動，不會多開一個新視窗。
7. Console 無 CSP 錯誤。

---

## 工單 4：多視角「Mixer 音控台」

### 4.1 目標與範圍
目前多視角的聲音只有「單台發聲」與「全部開聲」兩種，加上逐台靜音，無法細調各台音量比例。本功能提供像實體混音器的面板：每軌推桿、M 靜音、S 獨奏、主聲道 Ducking、Master 總音量，並可選擇加入多視角同步倍速。全程純前端，使用 YouTube IFrame API。

### 4.2 UI/UX 與互動規格
- 在多視角工具列 #viewerControls 新增按鈕「🎚 音控台」，只在多視角（2 台以上）時顯示。
- 點擊後展開可收合的面板：
  - 桌機：從畫面下方滑出的橫向面板，或右側抽屜。
  - 手機：底部抽屜，推桿區可橫向捲動。
  - 面板必須位於播放器外部，不可覆蓋任何 YouTube 影片畫面；展開後若壓縮舞台高度，仍須確保每個播放器不小於 200×200px。
- 每一個目前活動中的視角一條垂直推桿（Fader）：
  - 頂部：成員頭像或簡稱，並以成員代表色（member_accent）標示。
  - 推桿範圍 0～100%，底部顯示百分比。
  - 操作：滑鼠拖曳、觸控拖曳、滑鼠滾輪微調（每格 2～5%）、鍵盤上下鍵（聚焦時，每格 1%，PageUp/PageDown 每格 10%）。
  - 使用 <input type="range"> 搭配 CSS 旋轉或自訂樣式，保留無障礙屬性（aria-label、aria-valuenow）。
- 每軌兩顆按鈕：
  - **M（靜音）**：按下後該軌靜音，推桿變灰但保留刻度；再按一次回到靜音前的刻度。靜音中拖動推桿視為解除靜音並套用新刻度。
  - **S（獨奏）**：按下後只聽這一軌，其他軌暫時靜音。可允許多軌同時 Solo（只要有任一軌 Solo，非 Solo 軌都暫時靜音）。取消所有 Solo 後，完整還原先前各軌的音量與 M 狀態。Solo 期間的暫時靜音不可改寫各軌原本的 M 狀態。
- **主聲道 Ducking**：
  - 面板上有「主聲道降音」開關，以及選擇主聲道的方式（每軌一顆「設為主聲道」或下拉選單）。
  - 開啟後，主聲道維持其推桿音量，其他背景視角的輸出乘上可調比例，預設 25%，可調範圍建議 10～50%。
  - 背景視角若原本已被 M 靜音，維持靜音。
- **Master 總音量**：最右側一條 Master 推桿，0～100%。調整時等比例縮放所有視角，保留各軌相對比例。例如 A 100%、B 40%，Master 50% 時實際輸出 A 50%、B 20%。
- **選配：同步倍速**：面板頂部提供倍速選單 0.5x、0.75x、1x、1.25x、1.5x、2x，對所有 VOD 播放器呼叫 setPlaybackRate()。直播視角不套用。若既有多視角同步校正有漂移判斷，需把倍速納入計算，避免誤判而重新 seek。
- 「全部重設」按鈕：所有推桿回 100%、清除 M、S、Ducking，Master 回 100%。

### 4.3 音量計算模型
內部把「使用者設定」與「實際輸出」分開：

每軌保存：
- base：基礎比例值 0～100（推桿刻度）。
- muted：M 狀態。
- solo：S 狀態。

全域保存：
- master：0～100。
- duckingEnabled、duckMainVideoId、duckRatio（預設 0.25）。

每軌實際輸出：
~~~
effective = base
if muted: effective = 0
if 任一軌 solo 且本軌沒有 solo: effective = 0
if duckingEnabled 且本軌不是主聲道: effective = effective * duckRatio
output = round(effective * master / 100)
~~~
- 以 videoId 作為每軌的鍵，避免增減視角或改變排序後對錯軌。
- output > 0：player.unMute()，player.setVolume(output)。
- output = 0：player.mute()。
- 播放器 onReady 時套用一次目前計算結果，避免新載入的視角以預設音量出聲。
- 被輪播或焦點模式暫時隱藏的視角，沿用既有隱藏即靜音的行為，Mixer 不可把它們解除靜音。

### 4.4 與既有聲音控制雙向同步
既有邏輯全部以 mute/unMute 運作，Mixer 必須和它們一致：
- 使用者在 .player-chrome-bar 按 .player-audio-pick（focusAudioOnIndex）：
  - 在「單台發聲」模式下，等同把該軌設為 Solo（或把其他軌視為暫時靜音），Mixer 顯示同步更新。
  - 在「全部開聲」模式下，該按鈕是切換單台靜音，等同切換該軌 M。
- 使用者切換 #equalAudioGroup 的「單台發聲／全部開聲」：Mixer 狀態同步更新。
- 使用者按鍵盤 M：同步到對應軌的 M 狀態。
- 反過來，在 Mixer 調整 M、S 後，.player-audio-pick 的外觀（syncAudioVisualState()）與 #equalAudioGroup 狀態也要正確。
- 建議做法：集中由一個音訊狀態模組計算輸出，既有的 setAudioMaster()、setEqualAudioMode()、focusAudioOnIndex() 改為更新這個狀態後統一套用，避免多處直接 mute/unMute 互相覆蓋。修改時要保留單視角模式原本行為。
- 既有 URL 參數 audio 仍代表主聲道索引，需保持相容。

### 4.5 記憶設定
- 新增 localStorage key（建議）：hv_viewer_mixer_v1。
- 內容：{ version: 1, master, duckingEnabled, duckRatio, tracks: { <videoId>: { base, muted } } }。
- Solo 屬於暫時狀態，建議不保存，重新整理後不保留 Solo。
- 以 videoId 記憶，下次開啟相同影片時還原；最多保留最近 50 支影片的設定。
- 讀取失敗或格式錯誤時使用預設值。

### 4.6 邊界條件與合規
- 只用 YouTube IFrame API 的 setVolume、getVolume、mute、unMute、isMuted、setPlaybackRate，不擷取音訊串流。
- 面板不覆蓋影片畫面。
- 手機直向也要能操作推桿。
- 不修改 CSP。

### 4.7 驗收標準
1. 多視角時出現「音控台」按鈕，單視角時不出現。
2. 拖曳、滾輪、觸控、鍵盤都能調整單一視角音量，且只有該視角改變。
3. 按 M 靜音後再按一次，回到靜音前刻度。
4. 按 S 只聽到該軌；取消 S 後各軌音量與 M 狀態完全回到先前狀態。
5. 開啟 Ducking 並指定主聲道後，其他背景視角降為設定比例（預設 25%）。
6. Master 調整時各軌相對比例不變（可用 player.getVolume() 驗證）。
7. 透過 .player-audio-pick、#equalAudioGroup、鍵盤 M 操作後，Mixer 顯示一致；在 Mixer 操作後，卡片聲音按鈕外觀一致。
8. 重新整理後，音量設定依 hv_viewer_mixer_v1 還原。
9. 面板展開時不覆蓋任何 YouTube 影片畫面，且播放器不小於 200×200px。
10. 選配倍速：所有 VOD 視角同步改變速度，直播不受影響，同步校正不誤判。

---

## 工單 5：AI 翻譯有誤一鍵回報（自動發到討論區＋供排程偵測）

### 5.1 目標與範圍
目前字幕區下方已有「AI 翻譯，可能有誤」與「回報翻譯錯誤」連結，但連結只會開新分頁到 /discuss/?from=/viewer/&topic=subtitle（有影片時多帶 &v=<videoId>），使用者仍要自己描述是哪一句、哪個時間點。

本功能改成：使用者在看到有問題的字幕時，直接按「回報翻譯有誤」，系統自動帶入影片 ID、當下播放時間、當下字幕內容，直接發到站上討論區；備註可選填、不強制。送出的內容要結構化，方便之後用排程腳本自動偵測並批次修正。

### 5.2 實查到的現況
**討論區架構**
- /discuss/ 是站內自建討論區，不是 GitHub Discussions。
- 前端：site/discuss/index.html、site/assets/discuss.js。
- 後端：獨立的 Cloudflare Worker https://holoviewer-discussion-api.singlebagel.workers.dev，API 為 /api/discussion/v1/messages（設定在 config.js 的 discussion：apiBase、messagesPath、pollIntervalMs 15000、pageSize 50）。
- **注意：公開 repo 中找不到這個討論 API Worker 的原始碼**（repo 的 cloudflare/ 只有 worker.js、user-auth-api.js、music-playlists-api.js、music-radio-api.js 等）。若需要改後端，請先確認討論 API 的原始碼位置。
- GET /api/discussion/v1/messages?limit=50 回傳 thread（id: official-feedback-v1）、messages[]、paging（before_id / after_id 分頁）。每則訊息欄位：id, nickname, push_type, body, created_at, is_official, role, context。目前看到的訊息 context 都是 null。
- POST 內容：{ nickname, push_type: "推", body, idempotency_key }，並帶 Idempotency-Key 標頭。
- 限制與錯誤碼：暱稱 1～24 字、內容 1～500 字；rate_limited_cooldown、rate_limited_10m、rate_limited_1h、duplicate_message_recent、daily_budget_exceeded、discussion_write_disabled、discussion_disabled、payload_too_large、origin_not_allowed、reserved_official_nickname。
- 暱稱記憶在 localStorage 的 holodocchi_discussion_nickname_v1。
- 從其他頁帶入的來源：discuss.js 讀取 from 與 v 參數，組成 [來源 · 影片 ID] 前綴放在內文前面。topic=subtitle 目前**沒有被使用**。

**字幕區「回報翻譯錯誤」位置**
- site/viewer/index.html：
  - 字幕設定區的 <small>內建字幕為 AI 翻譯，可能有誤。<a id="viewerSubtitleReportLink" …>回報翻譯錯誤</a></small>
  - 手機字幕面板 #mobileSubtitlePanel 內的 <a id="mobileSubtitleReportLink" …>回報翻譯錯誤</a>
- site/assets/viewer-standalone.js：
  - 桌機字幕覆蓋層 .viewer-local-subtitle-overlay 內的 .viewer-subtitle-ai-meta，由程式建立連結 aiReport（文字「回報翻譯錯誤」）。這個覆蓋層是 position:absolute 疊在播放器卡片內、影片下方區域，手機寬度時隱藏。
  - subtitleReportHref(videoId) 產生 /discuss/?from=/viewer/&topic=subtitle&v=<videoId>，並在字幕更新時寫入上述連結。
- 目前播放資訊：
  - viewerPrimaryVideoId()：目前主影片 ID。
  - viewerPrimaryCurrentSeconds()：目前播放秒數。
  - viewerLocalSubtitleCue(slot, current, …)：取得目前字幕 cue。
  - 內建字幕只在 viewerLocalSubtitleMode === 'holodocchi' 時顯示 AI 提示。
- 字幕資料：站上內建字幕 JSON（schema holodocchi-vod-subtitle-v1）的 cue 原始欄位為 id、start_ms、end_ms、zh_tw；前端正規化後為 id、index、start、end、original、translation。字幕檔另有 source_content_hash、translation_artifact_id，前端載入後保存在字幕物件的 sourceContentHash、translationArtifactId，可用來辨識是哪一版翻譯。

### 5.3 UI/UX 與互動規格
- 將三處「回報翻譯錯誤」改為「回報翻譯有誤」，並改為按鈕行為（不再直接跳到討論區）。
- 按下時，立刻擷取當下狀態（避免使用者思考時播放繼續前進）：
  - videoId
  - 播放秒數（取整數）與 HH:MM:SS
  - 當下字幕 cue 的 id、start、end、translation
  - 字幕版本 translationArtifactId（若有）
- 在**播放器外部**（例如側欄、字幕設定區下方，或手機字幕面板內）展開一個小型回報框，不可疊在影片畫面上：
  - 顯示：「將回報：影片 <videoId>｜時間 HH:MM:SS｜字幕：<當下字幕內容>」。
  - 可選填「補充說明」（最多 120 字），不填也能送出。
  - 按鈕：「送出回報」「取消」。
  - 若使用者之前在討論區留過暱稱（holodocchi_discussion_nickname_v1），沿用該暱稱；否則使用固定暱稱「字幕回報」。不要求使用者輸入暱稱。
- 若按下時當下沒有顯示字幕（cue 為空），仍可回報，字幕內容記為空並標示「（當下無字幕）」。
- 只針對站上內建 AI 字幕（holodocchi 模式）提供此按鈕；使用者自行載入的本機字幕檔不屬於站上翻譯，不需回報到這裡。
- 送出結果：
  - 成功：「已送出翻譯回報，謝謝！」，並提供「到討論區查看」連結。
  - 失敗：依既有錯誤碼顯示對應訊息（例如發言過於頻繁、討論區唯讀），並保留使用者輸入的備註。

### 5.4 結構化格式（供排程偵測）
每筆回報在討論區是一則一般訊息，內文格式固定如下：

~~~
#HD-SUBERR v1
video_id=<11 碼影片 ID>
t=<HH:MM:SS>
sec=<整數秒>
cue_id=<字幕 cue id，沒有則為空>
cue_start=<cue 起始秒，小數一位，沒有則為空>
cue_end=<cue 結束秒，小數一位，沒有則為空>
artifact=<translation_artifact_id，沒有則為空>
text=<當下字幕內容，換行改為空白>
note=<使用者備註，可空，換行改為空白>
~~~

- 第一行固定為 #HD-SUBERR v1，排程腳本以此辨識。
- 欄位順序固定，一行一個欄位。
- 全部內容必須在 500 字內。超過時先截短 text，再截短 note，並在被截短的欄位結尾加「…」。
- text 與 note 中若出現以 #HD-SUBERR 開頭的行，需在前面加一個空白，避免偽造標記。
- 人類閱讀時仍看得懂：討論區列表可選擇把這類訊息渲染成「翻譯回報」卡片樣式（顯示影片、時間、字幕、備註），但儲存內容維持上述純文字格式。

範例：
~~~
#HD-SUBERR v1
video_id=M2aw-gbleBY
t=00:00:07
sec=7
cue_id=1
cue_start=7.4
cue_end=11.1
artifact=3f1a6df4bebb4dd61810520beb8e647f427c0389514a28a229677218e390e6e1
text=雨過天晴
note=人名翻錯
~~~

### 5.5 送出方式
**方案 A（建議，免改後端）：沿用既有討論 API**
- 從 /viewer/ 直接 POST https://holoviewer-discussion-api.singlebagel.workers.dev/api/discussion/v1/messages，格式與 discuss.js 相同：{ nickname, push_type: "推", body, idempotency_key }，並帶 Idempotency-Key 標頭。
- connect-src 已允許此網域，不需改 CSP。
- 每次開啟回報框時產生新的 idempotency key；重試同一次送出時沿用同一個 key，避免重複。

**方案 B（可選，需後端原始碼）：新增專用回報端點**
- 例如 POST /api/discussion/v1/subtitle-reports，後端驗證欄位並存成結構化資料，另提供站方讀取用的列表。
- 優點是格式更可靠、可直接標記處理狀態；缺點是需要修改討論 API Worker 與資料庫。
- 若採方案 B，前端仍可同時在討論區留下一則可讀訊息，讓大家看得到回報。

第一版請先做方案 A。

### 5.6 防洗版與去重
- 前端：
  - 送出中停用按鈕，避免連點。
  - 同一瀏覽器對同一 videoId + cue_id 在 24 小時內已成功回報過，再次送出前提示「這句你已經回報過了」，並讓使用者選擇是否仍要送出。紀錄存在 localStorage，建議 key：hv_subtitle_reports_v1。
  - 同一瀏覽器兩次送出至少間隔 10 秒。
- 後端：沿用討論 API 既有的頻率限制、重複內容檢查、idempotency 與每日寫入預算；前端需正確顯示這些錯誤。
- 排程端去重：同一 videoId + cue_id（或 cue_id 缺失時 videoId + sec 相差 3 秒內）的多筆回報合併為一筆待修正項目，並記錄回報次數。

### 5.7 排程偵測規格（供之後的修正流程使用）
- 以 GET /api/discussion/v1/messages?limit=50&after_id=<上次處理到的 id> 增量讀取（若 API 支援 after_id；目前回應的 paging 有 next_after_id）。
- 篩選 body 第一行是 #HD-SUBERR v1 的訊息，逐行解析欄位。
- 輸出待修正清單（JSON 或 CSV）：message_id, created_at, video_id, sec, t, cue_id, cue_start, cue_end, artifact, text, note, report_count。
- 若 artifact 與目前線上字幕檔的 translation_artifact_id 不同，標示「字幕已更新，需重新確認」。
- 本工單只需確保格式可被穩定解析，並附一支解析範例腳本或測試；自動修正字幕本身不在本次範圍。
- 排程腳本只讀取，不自動發文、不自動修改線上字幕，除非站長另外同意。

### 5.8 邊界條件與合規
- 回報框與提示都放在播放器外部。
- 所有使用者輸入與字幕內容顯示時使用 textContent。
- 不修改 CSP。
- 討論區唯讀或停用時，按鈕顯示原因，不假裝送出成功。
- 開發與測試期間，請勿對正式討論區大量送出測試訊息；請使用本機 mock（discuss.js 在 localhost 且 mock=1 時有 mock 模式）或攔截 fetch。

### 5.9 驗收標準
1. 桌機字幕下方提示、字幕設定區、手機字幕面板三處都顯示「回報翻譯有誤」，點擊後不會直接跳離觀看頁。
2. 回報框顯示的影片 ID、HH:MM:SS、字幕內容與按下當下畫面一致。
3. 不填備註也能成功送出；送出內容符合 5.4 格式，且不超過 500 字。
4. 送出的回報出現在 /discuss/ 列表中。
5. 解析腳本能從討論區訊息中正確抽出所有 #HD-SUBERR v1 回報的欄位。
6. 同一句重複回報時出現提示；連點不會重複送出。
7. 討論區頻率限制或唯讀時，顯示對應錯誤並保留備註。
8. 回報框不覆蓋 YouTube 影片畫面；Console 無 CSP 錯誤。
9. 使用者自行載入的本機字幕不會出現此回報按鈕。

---

## 交付回報格式
每一項功能請分別回報：
1. 修改與新增的檔案清單。
2. 實作方式與和本工單不同之處（若有）。
3. 測試方式與結果（含桌機與手機寬度截圖）。
4. 尚未完成或需要站長決定的事項。
5. 確認沒有部署到正式站、沒有修改 CSP。
