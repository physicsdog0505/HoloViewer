# HoloDocchi 首頁活動卡：「ホロ鉄千」一鍵多視角

請在 physicsdog0505/HoloViewer 實作首頁活動卡。**必須在 2026-12-30（三）台北時間 20:00 開播前完成**，建議最晚 12/30 18:00（台北時間）開好 PR，保留人工驗收與上線時間。請以最新的 `main` 為基礎；本需求核對的版本是 `dc91d26`。

## 1. 功能目的與使用者看到的畫面

這場活動有 18 人參賽，觀眾手動找各人的待機室很麻煩。首頁放一張活動卡，讓使用者一鍵開啟神視點或某一隊的多視角。

### 已核實的活動資訊（2026-12-29 台北時間下午查核）

- 正式名稱：**ホロ鉄千**，標籤 `#ホロ鉄千`，使用ドズル社的 Minecraft 企劃「鉄千」。鉄千讀作「てつせん」（tetsusen），由此推得「ホロてつせん」；主辦方公告沒有另外標注整個活動名稱的讀音。卡片顯示「ホロ鉄千」即可。
- 開始時間：日本時間 2026-12-30 21:00 JST，即**台北時間 2026-12-30 20:00（UTC+8）**。YouTube 排程為 `2026-12-30T12:00:00+00:00`。
- **神視点**：風真いろは的 YouTube 頻道，https://www.youtube.com/watch?v=OAON9AIGCr4 。
- 共 6 隊、每隊 3 人。官方分隊圖只用漢數字編號，顯示為「チーム壱、チーム弐、チーム参、チーム肆、チーム伍、チーム陸」，不要使用往屆隊名。
- 來源：
  - 風真いろは活動公告：https://x.com/kazamairohach/status/2137165304031822245
  - 風真いろは參賽名單與兩張分隊圖：https://x.com/kazamairohach/status/2137166623106867351 （原文共 18 人）
  - 分隊交叉比對：https://holoindex.com/en/tags/%E3%83%9B%E3%83%AD%E9%89%84%E5%8D%83

### 未確認事項

- 主辦方沒有明確說 18 人今年都會各自開台。截至查核時，查核了全部 18 個頻道：只有一条莉々華有確定為正式開賽時間的個人待機室；クレイジー・オリー另有一個較早的待機室，用途未確認；其餘 16 人尚未找到待機室。去年參賽者有各自開台，但不能當作今年的保證。
- 官方沒有公布結束時間，也沒有指定各隊代表或隊長。下列轉回顧時間、隱藏時間與預設代表，都是本站的設定。

### 放置位置

- 在 `site/index.html` 的 `section#home > #homeDynamic` 中，於 `#home-announcements` 之後、`#home-highlights` 之前新增獨立容器 `<section id="home-event-cards" hidden></section>`。
- `#home-announcements` 和 `#home-highlights` 由 `site/assets/app.js` 的 `renderHomeHighlights()` 重繪；後面還有接力台 `#home-relay-section`（`home-relay.js`）。不要改動這些既有區塊，也不要把新卡片塞進會被清空的容器。
- 新增 `site/assets/home-event-cards.js`、`site/assets/home-event-cards.css`，以外部檔案載入。卡片不受首頁直播群組或內容篩選影響，未登入也能使用。

### 各階段

1. **開播前**（`show_at` 至 `start_at`）：顯示標題、6 隊成員、吉祥物、開始時間「12/30（三）20:00（台北時間）」、倒數計時、主按鈕和六個隊伍按鈕。每位成員顯示「直播中」「待機室」「尚未找到直播」或「已結束」。已有待機室的組合可以先打開。主按鈕下方顯示每隊目前選用的代表。
2. **進行中**（`start_at` 之後）：停止倒數，顯示「活動進行中」。後續公布的待機室或直播自動補進卡片。資料更新時保留使用者的手機選取狀態與鍵盤焦點。
3. **結束後**：同一張卡片改為「ホロ鉄千 回顧」，主按鈕改成「看回顧：神視點＋各隊代表」，各隊按鈕改成「チーム壱 回顧」等，並列出每位成員的單一存檔連結。查不到存檔的成員顯示「找不到存檔」。不要承諾多個存檔會自動同步，這次不產生未經確認的 `w` 時間窗，也不設定 `collab_sync=verified`。
4. **自動隱藏**：到達 `hide_at` 後整張卡片隱藏且不佔空間。頁面持續開著並跨過各時間點，或從上一頁返回（`pageshow`）時，都要更新狀態。`hide_at` 優先於其他所有狀態。

結束判定：
- 開始後，若神視點資料明確為 `ended`，且沒有其他已配對的本活動直播處於 `live`，轉為回顧。`stale` 或 `unknown` 不能當成已結束。
- 若資料不足，到 `archive_at`（台北 12/31 04:00）轉為回顧；若當時仍有已配對直播明確為 `live`，維持進行中，直到都不再直播或到達 `hide_at`。
- `force_phase` 可填 `null`、`"archive"` 或 `"hidden"`，供維護者手動切換。

## 2. 活動設定與直播 ID 解析

建立索引 `site/data/home-events/index.json`：

```json
{
  "schema_version": 1,
  "events": [
    "/data/home-events/holo-tetsusen-2026.json",
    "/data/home-events/holo-newyear-gamefes-2027.json"
  ]
}
```

設定檔以 `fetch(..., {cache:'no-cache'})` 讀取同源 JSON。

建立 `site/data/home-events/holo-tetsusen-2026.json`：

```json
{
  "schema_version": 1,
  "id": "holo-tetsusen-2026",
  "enabled": true,
  "priority": 100,
  "title": "ホロ鉄千",
  "subtitle": "Minecraft 團隊對抗賽・6 隊 18 人",
  "source_url": "https://x.com/kazamairohach/status/2137165304031822245",
  "timezone": "Asia/Taipei",
  "show_at": "2026-12-29T00:00:00+08:00",
  "start_at": "2026-12-30T20:00:00+08:00",
  "archive_at": "2026-12-31T04:00:00+08:00",
  "hide_at": "2027-01-06T00:00:00+08:00",
  "force_phase": null,
  "history_months": ["2026-12"],
  "overview": {"name": "風真いろは", "member_key": "31_kazama_iroha", "channel_id": "UC_vMYWcDjmfdpH6r4TTn1MQ", "mascot": "/assets/oshi/mascots/mascot_31_pokobee.svg", "video_id": "OAON9AIGCr4", "vod_video_id": null, "channel_name": "Iroha ch. 風真いろは - holoX -"},
  "match": {
    "from": "2026-12-30T19:00:00+08:00",
    "to": "2026-12-31T04:00:00+08:00",
    "title_any": ["鉄千", "鐵千", "tetsusen"],
    "title_exclude": ["練習", "練習配信", "practice", "切り抜き", "メン限", "メンバー限定", "members only", "members-only", "🔒"]
  },
  "early_streams": [
    {"member_key": "35_kureiji_ollie", "video_id": "7LjqpPH274o", "start_at": "2026-12-30T15:00:00+08:00", "label": "クレイジー・オリー 提前配信（是否涵蓋正式比賽未確認）"}
  ],
  "layouts": {
    "overview": "equal",
    "team": "equal"
  },
  "limits": {
    "desktop": 16,
    "mobile": 2,
    "team_page": 4
  },
  "labels": {
    "main": "一鍵開神視點＋各隊代表",
    "archive_main": "看回顧：神視點＋各隊代表",
    "team": "{team} 三人視點",
    "archive_team": "{team} 回顧"
  },
  "teams": [
    {
      "id": "team-1",
      "name": "チーム壱",
      "representative_member_key": "08_shirakami_fubuki",
      "members": [
        {"name": "白上フブキ", "member_key": "08_shirakami_fubuki", "channel_id": "UCdn5BQ06XqgXoAxIhbqw5Rg", "mascot": "/assets/oshi/mascots/mascot_08_sukonbu.svg", "video_id": null, "vod_video_id": null},
        {"name": "アーニャ・メルフィッサ", "member_key": "36_anya_melfissa", "channel_id": "UC727SQYUvx5pDDGQpTICNWg", "mascot": "/assets/oshi/mascots/mascot_36_toaster_kun.svg", "video_id": null, "vod_video_id": null},
        {"name": "熱千めら", "member_key": "65_achichi_mela", "channel_id": "UC8eitCE9Z6EwUCs-VUi1blg", "mascot": "/assets/oshi/mascots/mascot_65_achichi_mela_salamander.svg", "video_id": null, "vod_video_id": null}
      ]
    },
    {
      "id": "team-2",
      "name": "チーム弐",
      "representative_member_key": "56_otonose_kanade",
      "members": [
        {"name": "音乃瀬奏", "member_key": "56_otonose_kanade", "channel_id": "UCWQtYtq9EOB4-I5P-3fh8lA", "mascot": "/assets/oshi/mascots/mascot_56_kanade_chick.svg", "video_id": null, "vod_video_id": null},
        {"name": "水宮枢", "member_key": "62_mizumiya_su", "channel_id": "UCjk2nKmHzgH5Xy-C5qYRd5A", "mascot": "/assets/oshi/mascots/mascot_62_rekio.svg", "video_id": null, "vod_video_id": null},
        {"name": "一条莉々華", "member_key": "57_ichijou_ririka", "channel_id": "UCtyWhCj3AqKh2dXctLkDtng", "mascot": "/assets/oshi/mascots/mascot_57_uni.svg", "video_id": "TMDk6YEYD2g", "vod_video_id": null}
      ]
    },
    {
      "id": "team-3",
      "name": "チーム参",
      "representative_member_key": "24_momosuzu_nene",
      "members": [
        {"name": "桃鈴ねね", "member_key": "24_momosuzu_nene", "channel_id": "UCAWSyEs_Io8MtpY3m-zqILA", "mascot": "/assets/oshi/mascots/mascot_24_nekko.svg", "video_id": null, "vod_video_id": null},
        {"name": "響咲リオナ", "member_key": "60_isaki_riona", "channel_id": "UC9LSiN9hXI55svYEBrrK-tw", "mascot": "/assets/oshi/mascots/mascot_60_rengousan.svg", "video_id": null, "vod_video_id": null},
        {"name": "宙科そぴあ", "member_key": "66_sorashina_sopia", "channel_id": "UCROQtXcp2loQEmvpe5rhJzQ", "mascot": "/assets/oshi/mascots/mascot_66_sopia_pod.svg", "video_id": null, "vod_video_id": null}
      ]
    },
    {
      "id": "team-4",
      "name": "チーム肆",
      "representative_member_key": "25_shishiro_botan",
      "members": [
        {"name": "獅白ぼたん", "member_key": "25_shishiro_botan", "channel_id": "UCUKD-uaobj9jiqB-VXt71mA", "mascot": "/assets/oshi/mascots/mascot_25_ssrb.svg", "video_id": null, "vod_video_id": null},
        {"name": "輪堂千速", "member_key": "63_rindo_chihaya", "channel_id": "UCKMWFR6lAstLa7Vbf5dH7ig", "mascot": "/assets/oshi/mascots/mascot_63_fugutarou.svg", "video_id": null, "vod_video_id": null},
        {"name": "鈴鳴つづり", "member_key": "67_suzuna_tsuzuri", "channel_id": "UCy9mgxB8pn2C4aNK_MPthDQ", "mascot": "/assets/oshi/mascots/mascot_67_posu.svg", "video_id": null, "vod_video_id": null}
      ]
    },
    {
      "id": "team-5",
      "name": "チーム伍",
      "representative_member_key": "33_moona_hoshinova",
      "members": [
        {"name": "ムーナ・ホシノヴァ", "member_key": "33_moona_hoshinova", "channel_id": "UCP0BspO_AMEe3aQqqpo89Dg", "mascot": "/assets/oshi/mascots/mascot_33_moonabito.svg", "video_id": null, "vod_video_id": null},
        {"name": "一伊那尓栖", "member_key": "43_ninomae_inanis", "channel_id": "UCMwGHR0BTZuLsmjY_NT5Pwg", "mascot": "/assets/oshi/mascots/mascot_43_takodachi.svg", "video_id": null, "vod_video_id": null},
        {"name": "クレイジー・オリー", "member_key": "35_kureiji_ollie", "channel_id": "UCYz_5n-uDuChHtLo7My1HnQ", "mascot": "/assets/oshi/mascots/mascot_35_udin.svg", "video_id": null, "vod_video_id": null}
      ]
    },
    {
      "id": "team-6",
      "name": "チーム陸",
      "representative_member_key": "39_kaela_kovalskia",
      "members": [
        {"name": "カエラ・コヴァルスキア", "member_key": "39_kaela_kovalskia", "channel_id": "UCZLZ8Jjx_RN2CXloOmgTHVg", "mascot": "/assets/oshi/mascots/mascot_39_pemaloe.svg", "video_id": null, "vod_video_id": null},
        {"name": "ハコス・ベールズ", "member_key": "47_hakos_baelz", "channel_id": "UCgmPnx-EEeOrZSg5Tiw7ZRQ", "mascot": "/assets/oshi/mascots/mascot_47_mr_squeaks.svg", "video_id": null, "vod_video_id": null},
        {"name": "百灯キョーコ", "member_key": "68_hyakuto_kyoko", "channel_id": "UCSjQDxud2HkAO2DVD3lwxmw", "mascot": "/assets/oshi/mascots/mascot_68_kyoko_megaphone.svg", "video_id": null, "vod_video_id": null}
      ]
    }
  ]
}
```

- `member_key`、`channel_id` 與吉祥物路徑已對照 `site/assets/oshi/oshi-registry-all-68.json`。18 位參賽者加風真いろは共 19 人的吉祥物檔案都存在於 `site/assets/oshi/mascots/`，頻道也都存在於 `site/data/channels/profiles.v1.json`。圖片載入失敗時只顯示文字名字。使用站內吉祥物，不要把官方宣傳圖複製進 repo。
- 每隊的預設代表是官方分隊圖中該排第一位，**不是官方指定的隊長**，可在 JSON 修改。

### 已找到的直播

| 成員 | 影片 ID | 台北時間 | 處理 |
|---|---|---|---|
| 風真いろは（神視点） | `OAON9AIGCr4` | 12/30 20:00 | 已填入固定 ID |
| 一条莉々華（チーム弐） | `TMDk6YEYD2g` | 12/30 20:00 | 已填入固定 ID；標題只有【鉄千】 |
| クレイジー・オリー（チーム伍） | `7LjqpPH274o` | 12/30 15:00 | 比正式比賽早 5 小時。有粉絲推測是練習台，未獲本人確認。只列為獨立的提前配信連結，不放進正式組合；若確認她全程使用這一台，再把此 ID 填入她的 `video_id` |

### 解析規則

1. 資料來源沿用首頁既有 API：`window.HOLOVIEWER_CONFIG.apiBase` + `/v1/catalog/today`，讀取 `data.streams || data.items`。每筆有 `video_id`、`title`、`channel_id`、`lifecycle_state`、`start_at`、`stale` 等欄位。目前可見狀態值包括 `live`、`upcoming`、`waiting`、`ended`、`stale`。
2. 在 `site/assets/app.js` 的 `renderHomeRows(rows)` 加一個最小的事件通知，例如 `window.dispatchEvent(new CustomEvent('hv:home-catalog',{detail:{rows}}))`，傳入**未篩選的完整資料**。活動卡掛載時先讀 `localStorage`／`sessionStorage` 的 `holoviewer-home-catalog-v1` 快取；若沒有資料，才自行呼叫同一個 API 一次。沿用首頁 30 秒輪詢，不要為每位成員另開輪詢，也不要從瀏覽器直接抓 YouTube 或 X。
3. 手動優先：回顧階段先用非 null 的 `vod_video_id`；否則所有階段都優先使用非 null 的 `video_id`。ID 必須符合 `/^[A-Za-z0-9_-]{11}$/`。若手動 ID 格式錯誤，忽略該值並改走自動解析。固定 ID 即使目前不在今日資料中也要保留，這樣開播前或隔天仍能開啟；若資料明確標示 private／unavailable，則不加入組合。
4. 自動解析必須同時符合：
   - `channel_id` 完全相同；不要用顯示名稱配對。
   - 開始時間依序取可解析的 `scheduled_start`、`actual_start`、`start_at`，落在 `match.from`（含）到 `match.to`（不含）。缺少時間的資料不要自動配對。
   - 標題與關鍵字先做 NFKC 正規化並轉小寫；標題包含 `title_any` 任一關鍵字，且不包含 `title_exclude` 任一關鍵字。不要只比對完整的 `#ホロ鉄千`，否則會漏掉一条莉々華。
   - 排除 `early_streams` 中的 ID。不要因為某人正在直播，就把不相干的直播放進來。例如熱千めら 12/30 17:00 有另一場「15分でわかる熱千めら」，很多頻道還有長期閒聊待機室。
5. 同一人有多筆符合時，依序優先：`live` → `waiting`／`upcoming` → `ended` → 其他狀態；同順位取開始時間最接近活動 `start_at` 的一筆，再相同則按 `video_id` 排序。回顧階段優先選 `ended`。
6. 找不到 ID：成員列顯示「尚未找到直播」，並連到 `https://www.youtube.com/channel/<channel_id>/streams`。組合按鈕跳過沒有 ID 的成員，卡片上註明略過了誰。整個組合都沒有 ID 時，停用按鈕。不要產生空 ID 或假 ID。
7. 各隊代表：優先使用 `representative_member_key`；該成員沒有可用 ID 時，依隊伍內順序改用第一位有 ID 的成員，並在卡片標示替代者。主組合每隊只開一個代表，最多 1＋6＝7 個畫面。
8. 站方可以在開播前或活動當天，把新公布的 11 碼 ID 填進 JSON 的 `video_id`。在 PR 說明中寫清楚這個補填步驟。不要做公開的前台編輯功能，也不要新增管理後台。

### 回顧資料

- 回顧階段合併今日 API 與既有月歷史資料。參考 `site/assets/app.js` 的 `loadYoutubeHistoryMonth(day)` 和 `normalizeYoutubeHistoryVideo(row)`：先讀 `youtubeStaticBase/youtube/v1/manifest.json`，再讀對應月份。`history_months` 指定 `2026-12`；若其他活動跨月，可設定多個月份。
- 只在進入回顧階段時載入歷史資料，每次頁面載入最多讀取設定中的月份各一次。歷史資料沿用相同的頻道、時間、標題規則。已知為 private／unavailable 的影片不要加入組合。
- 可另用 `localStorage` 記住本瀏覽器找到的 ID（key 包含活動 id，讀寫都包 try/catch，隱藏時間後清除）。瀏覽器快取只能當備援，不能是新訪客唯一的回顧來源。
- 活動結束後，若歷史資料尚未收錄某支影片，可由站方把 ID 補進 `vod_video_id`。

## 3. 觀看頁網址與版型

現有邏輯在 `site/assets/viewer-standalone.js`：

- 多個直播：`/viewer/?streams=ID1,ID2,...`，用逗號分隔 11 碼 YouTube ID。會依序合併 `stream`、`v`、`streams`，過濾無效 ID 並去重。
- 單一直播：沿用 `site/assets/app.js` 的 `standaloneViewerUrl()`，產生 `/viewer/?stream=ID`。
- `layout` 支援 `equal`（預設，全部平均排列）、`primary`（主畫面加 3 個副畫面，其他畫面輪替顯示）、`grid24`（桌面自訂格線；手機上改用平均排列，並套用手機雙畫面顯示）。
- `primary=0`、`audio=0` 是從 0 起算的索引，分別指定主畫面與聲音。直播用 `ptt=live`；回顧用 `ptt=video`，單一直播回顧可加 `day=2026-12-30`。
- `handbook/06-multi-view-player.md` 寫上限 16 個；目前 `viewer-standalone.js` 解析網址時沒有看到截斷上限，但這張卡片仍以桌面最多 16 個為限制。
- 待機室：一般 `streams=` 網址不會依直播狀態移除尚未開始的影片，會直接以該 ID 建立 YouTube 播放器，因此開播前可以帶入已公布的待機室 ID。觀看頁不支援傳入沒有影片 ID 的成員，所以缺少的成員要在首頁卡片上標示並略過。
- **不要加 `collab_event`／`collab_kind`**：既有連動模式在有人開播後會優先選取 `live` 的畫面，並可能移除已結束的畫面。也不要指定 `relay` 或固定的 `grid` 參數。
- 首頁既有連動入口 `openStandaloneCollab()` 依賴自動分組的連動資料，這次不要依賴它。

### 電腦版

主按鈕「一鍵開神視點＋各隊代表」使用 `layout=equal`，讓 7 個畫面同時看得到。神視點放第一個，並指定它為主畫面與聲音。若神視點不可用，第一個可用畫面就是索引 0。

`primary` 一次只顯示神視點加 3 隊代表，其餘代表會輪替。另提供次要連結「以神視點為主畫面」，使用 `layout=primary`。

目前已公布的正式直播，主按鈕實際應產生：

```text
/viewer/?streams=OAON9AIGCr4,TMDk6YEYD2g&layout=equal&primary=0&audio=0&ptt=live
```

全部 7 個畫面都有 ID 時（`V1`～`V6` 僅代表各隊代表的實際 ID，不可原樣寫入程式）：

```text
/viewer/?streams=OAON9AIGCr4,V1,V2,V3,V4,V5,V6&layout=equal&primary=0&audio=0&ptt=live
```

各隊按鈕使用 `layout=equal`，依官方名單順序排列。例如チーム弐（`A`＝音乃瀬奏、`B`＝水宮枢的實際 ID）：

```text
/viewer/?streams=A,B,TMDk6YEYD2g&layout=equal&primary=0&audio=0&ptt=live
```

目前チーム弐只有一条莉々華有 ID，所以實際開啟：

```text
/viewer/?stream=TMDk6YEYD2g&ptt=live
```

回顧範例：

```text
/viewer/?streams=OAON9AIGCr4,TMDk6YEYD2g&layout=equal&primary=0&audio=0&ptt=video
/viewer/?stream=OAON9AIGCr4&ptt=video&day=2026-12-30
```

網址用 URLSearchParams 組出，移除重複 ID，再套用裝置上限。點擊時重新計算一次，讓連結反映最新資料。使用真正的 `<a href>`，保留另開新分頁的行為。

### 手機版

- 沿用觀看頁判斷：`matchMedia('(max-width:760px), (max-width:900px) and (orientation:landscape)')`，視窗轉向或大小改變時更新卡片。
- **每次最多傳 2 個直播**，不只是隱藏其他播放器。
- 主按鈕：提供一個下拉選單「搭配神視點的隊伍」，選項為各隊代表，預設第一個有可用直播的隊伍。開啟神視點＋所選隊伍代表。範例：

```text
/viewer/?streams=OAON9AIGCr4,TMDk6YEYD2g&layout=equal&primary=0&audio=0&ptt=live
```

  若只剩一個可用畫面，就用 `stream=` 開單畫面。另放「只看神視點」：`/viewer/?stream=OAON9AIGCr4&ptt=live`。
- 各隊按鈕：提供成員選擇，最多勾選 2 人，預設勾選該隊前 2 位有可用直播的成員。按鈕文字標出實際開啟數量，例如「チーム弐 開啟 2 個視點」。只有 1 人時直接開該單畫面。每位有 ID 的成員都可點名字單獨觀看。
- 卡片下方註明「手機版最多同時開 2 個畫面」。隊伍卡片在手機改成單欄，不能出現水平捲動。回顧階段套用相同上限。

## 4. 設定驅動，供 1/7 ホロ新春ゲーム祭2027 重用

- 同一個元件讀取索引，渲染所有啟用且在顯示期間內的活動。活動名稱、時間、成員、關鍵字、版型、按鈕文字都從 JSON 讀，不要在 JS 寫死「ホロ鉄千」或 6 隊 × 3 人。
- 多張卡片同時顯示時，先顯示進行中與即將開始的活動，再顯示回顧；同狀態依 `priority` 由大到小排序。任何一份 JSON 出錯，只隱藏出錯的那張卡片。
- ホロ新春ゲーム祭2027 在 2027/1/7 舉行，公開資訊為 50 人、春夏秋冬 4 隊。因此要支援任意隊數與每隊不同人數：隊伍超過 `limits.team_page` 時，桌面每 4 人切成一組，提供「第 1 組」「第 2 組」等按鈕；手機仍最多 2 個。主按鈕每隊只取一位代表，若神視點加各隊代表超過 16 個，保留前面的畫面並提示。
- `overview` 允許為 `null`，這時主按鈕只開各隊代表，使用該活動自己的按鈕文字。也要支援不同活動指定不同的 `history_months`。
- 新增 `site/data/home-events/holo-newyear-gamefes-2027.json` 作為**未啟用**的預留設定，內容只需 `{"schema_version":1,"id":"holo-newyear-gamefes-2027","enabled":false,"title":"ホロ新春ゲーム祭2027"}`，載入器遇到 `enabled:false` 直接略過。不要編造該活動的名單、時間或影片 ID。正式啟用時，複製本次完整 JSON 的欄位結構並填入核實資料即可；在 PR 裡附上這個步驟。
- 目前核對的 `main` 沒有新春ゲーム祭的既有活動頁。若最新分支或其他 PR 已加入相關活動頁，請重用同一份活動資料或做相容處理，避免首頁出現兩張重複卡片；不要因此延誤這次有時效的功能。

## 5. 限制與交付

- 網站 CSP 為 `style-src 'self'`，腳本也只允許指定來源：**禁止 inline `style` 屬性、`<style>`、inline `<script>` 和 inline 事件屬性**。全部樣式寫入外部 CSS，支援淺色與深色模式。用 `textContent` 顯示外部標題等文字。
- 遵守 `AGENTS.md`：最小改動、不新增第三方套件、不改既有觀看網址的行為，不需要改 Worker、D1 或 Collector。首頁卡片不載入播放器，點擊後才進入觀看頁。
- 活動卡非同步載入。設定或 API 失敗時，首頁原有的今日直播、篩選、公告、亮點、接力台和歷史直播都必須正常。若 API 失敗但有固定 ID，仍顯示固定 ID 的按鈕。容器初始為 hidden，並加上 `[hidden]{display:none}` 的 CSS。
- 若 repo 的資產版本或發布檢查要求更新資源版本參數，依現有方式處理，並確認新 JSON 會包含在前端發布內容中。
- 從最新 `main` 建立新分支，例如 `feat/holo-tetsusen-2026-card`，完成後開 PR。**不要 merge 到 `main`，不要部署。** PR 依 `AGENTS.md` 區分 CODED、TESTED、DEPLOYED、HUMAN ACCEPTED，附上桌面與手機截圖。

## 驗收清單

- [ ] 台北 12/30 20:00 前顯示卡片與倒數；把瀏覽器時區改成其他地區，仍顯示台北時間 20:00，倒數結果相同。
- [ ] 到 20:00 自動切換成「活動進行中」；神視點與其他直播結束後轉為回顧；API 沒有結束資料時，依 12/31 04:00 的備援規則轉換。
- [ ] 台北 2027-01-06 00:00 起卡片自動隱藏，長時間開著的頁面也會隱藏；`enabled:false` 時不顯示。
- [ ] 6 隊 18 人及神視點與本需求一致，吉祥物正常顯示。
- [ ] 用模擬資料補齊 18 人：主按鈕開神視點＋6 隊代表共 7 個畫面，第一個是神視點且只有它出聲；6 個隊伍按鈕各開該隊 3 人。
- [ ] 使用目前實際資料：主按鈕開 `OAON9AIGCr4` 和 `TMDk6YEYD2g`；オリー的 15:00 提前配信不混入正式組合。
- [ ] 無關直播、往屆影片、成員限定直播、標題含練習的影片都會被排除；手動設定的固定 ID 優先；缺少 ID 不會造成壞網址。
- [ ] 開播前實際開啟已知待機室網址，確認多個待機室都能顯示；回顧連結使用 `ptt=video`。
- [ ] 手機直向與橫向都最多開 2 個畫面，可以選不同成員，頁面沒有水平捲動；桌面能同時看到全部 7 個畫面。
- [ ] 瀏覽器 Console 沒有 CSP 錯誤；新增內容沒有 inline style 或 inline script。
- [ ] 首頁既有公告、亮點、篩選、今日直播、接力台維持正常；API 或設定檔失敗時，首頁其他部分不受影響。
- [ ] 用另一份測試 JSON（4 隊、每隊 10 人以上、無神視點）驗證只需新增設定就能顯示新活動。
- [ ] 執行新增的單元測試及現有相關測試，例如 `python3 -m unittest test_public_frontend_release_gate test_public_repo_hygiene test_alias_static_assets_release_gate`、`node test_multiview_grid24_core.js`，並在 PR 記錄實際執行結果。
