# HoloDocchi 工程規格：PTT 自動導播視角切換（Director Mode）

- 目標網站：https://holodocchi.com/
- Repo：physicsdog0505/HoloViewer（公開 repo，預設分支 main）
- 規格日期：2026-12-25（台北時間）
- 第一版目標：holoGTA 2024-09-17（DAY1）補檔
- 性質：概念構想＋工程規格，請依本文件實作離線導播腳本產生器與 /viewer/ 導播模式。

---

## 0. 開工前必讀：已核對的現況

以下為 2026-12-25 晚間依線上正式站與 repo main 核對的結果。線上程式當天仍有更新，實作時請以 repo main 最新版為準。

### 0.1 相關檔案路徑

| 用途 | 站上路徑 | repo 路徑 |
|---|---|---|
| /viewer/ 頁面 | /viewer/ | site/viewer/index.html |
| /viewer/ 主程式 | /assets/viewer-standalone.js | site/assets/viewer-standalone.js |
| /viewer/ 樣式 | /assets/viewer-standalone.css | site/assets/viewer-standalone.css |
| 多視角 grid24 | /assets/multiview-grid24-core.js 等 | site/assets/multiview-grid24-core.js、multiview-grid24-ui.js、multiview-grid24.css |
| 斷線重開時間軸 | /assets/viewing-timeline-core.js | site/assets/viewing-timeline-core.js、viewing-timeline-viewer-adapter.js |
| YouTube 嵌入 | /assets/youtube-embed-policy.js | site/assets/youtube-embed-policy.js |
| 站台設定 | /assets/config.js | site/assets/config.js |
| 深色模式 | /assets/site-dark.css | site/assets/site-dark.css |
| 成員別名（完整版，81 位） | /data/search/member-aliases.v1.json | site/data/search/member-aliases.v1.json |
| 成員別名（公開版，經 latest.json 指向版本檔） | /data/search/aliases/v1/latest.json | site/data/search/aliases/v1/ |
| 成員資料 | /data/channels/profiles.v1.json | site/data/channels/profiles.v1.json |
| CSP | 回應標頭 | site/_headers |

### 0.2 CSP（site/_headers）
- default-src 'none'
- script-src 'self' https://www.youtube.com https://static.cloudflareinsights.com https://www.clarity.ms https://scripts.clarity.ms
- style-src 'self'（未設 font-src，外部字型會落到 default-src 'none'）
- img-src 'self' data: https:
- connect-src 已包含站上公開 API 與討論區 API
- frame-src https://www.youtube-nocookie.com https://www.youtube.com

因此：
- 不可新增 inline script、inline style 屬性或 <style> 區塊。動態樣式（例如時間軸色塊的位置與寬度）請用 CSSOM（element.style.setProperty）或外部 CSS class。
- 不可載入外部字型。
- **本功能不得修改 CSP。** 導播腳本 JSON 若放在站內（同源），用 fetch 讀取即可；若放在其他網域，必須先確認 connect-src 已允許，否則改放同源，不要為了它改 CSP。

### 0.3 YouTube 嵌入規範
- 不可在 YouTube 影片畫面上疊加任何自製覆蓋物。導播狀態、下一個視角提示、接管按鈕、時間軸一律放在播放器外框之外。
- 每個播放器最小 200×200px。site/assets/multiview-grid24-core.js 已有 minVideoGridSpan(colW, rowH) 防呆，導播版面不可把任何影片格壓到小於 200×200。
- 播放器一律由 HoloViewerYoutubeEmbed.mount()（site/assets/youtube-embed-policy.js）建立，不要自行建立 iframe。
- 預載用的候選小窗必須保持可見。YouTube 對自動播放有「播放器需可見」的要求；站上既有輪播預載是讓 .viewer-hidden{display:none!important} 的播放器靜音播放，導播模式不要沿用這種隱藏預載。

### 0.4 /viewer/ 既有能力與參數
- 多視角真實時間對齊：程式以 PTT_ARCHIVE_ANCHOR='youtube-liveStreamingDetails-actualStartTime' 為基準，seekVodPlayers 會把各視角 seek 到「真實時間 − 該視角 actual_start」，誤差超過約 1.2 秒才重新 seek。
- 主視角版面：layout=primary，FOCUS_VISIBLE_SLOTS=4（主畫面＋最多 3 個小窗），與本規格的「1 大＋2～3 小」配置接近。
- 既有自動輪播是固定間隔（30～60 秒）換下一位，不看內容；預載提前量 CAROUSEL_PREWARM_LEAD_MS=5000，暖池上限 CAROUSEL_WARM_POOL_THRESHOLD=8。
- 同一成員多支影片（中途斷線重開）可由 viewing-timeline（holoviewer-viewing-timeline-v1）串接。
- 影片參數：stream、v（可重複）、streams（逗號分隔）；另有 ch、day/date、grid/holodex、layout（equal/primary/grid24）、workspace（sidebar/focus）、primary、audio、mode=multi、ptt、t/start、collab_event 等。
- **updateUrl() 會用 buildViewerQuery() 重建整個查詢字串**，沒被 buildViewerQuery() 納入的參數會在下一次更新網址時被清掉。本規格新增的參數必須同步加進 buildViewerQuery()。
- 聲音：線上 viewer-standalone.js 目前沒有 setVolume()/getVolume() 呼叫，聲音模型是靜音／解除靜音（setAudioMaster、focusAudioOnIndex、equalAudioAll 等）。淡入淡出需要新增 setVolume 控制；若「多視角 Mixer 音控台」已先完成，請直接共用它的音訊狀態模組與 setVolume 套用邏輯，不要另寫一套互相覆蓋的 mute/unMute。

### 0.5 通用要求
- 不部署、不合併到 main、不改動正式資料，除非站長另外同意。
- 新增 UI 文字使用繁體中文，風格與現有頁面一致，並支援 site-dark.css 深色模式。
- 導播腳本載入失敗、格式錯誤或該活動沒有腳本時，安靜降級回原本的 /viewer/ 行為，不影響原本觀看流程。
- 推文內容、作者名稱等外部文字顯示時一律使用 textContent。

---

## 1. 專案定位與產品願景

### 1.1 要解決的問題
holoGTA 這類大型連動，單日有 40 台以上同時開播（站上 2024-09 歷史清單中，標題含 GTA 的直播 9/17 有 46 支）。補檔的觀眾面對幾十個視角，不知道「現在該看誰」，常見做法是自己開一大堆視窗，或只挑自己推的成員，結果錯過其他視角的精彩橋段。社群裡已經有人手工剪出全視角合輯，例如 Holo Subs EN 的 holoGTA DAY1 全視角合輯長 8 小時 20 分，作者表示看了 44 支 VOD、花了約 5 個月，可見需求存在，但人工成本極高。

### 1.2 「像看電影一樣」的核心體驗
觀眾打開一條連結，就像坐在電影院看一部已經剪好的電影：
1. **不用自己選視角**：系統依照當天 PTT 推文的討論熱度，自動在各個成員視角之間切換，把大家正在討論的橋段放到主畫面。
2. **提早切到橋段開頭**：推文通常在事情發生後才出現，所以切點要落在「討論開始上升」之前，讓觀眾從橋段開頭看起，而不是看到一半才切過去。
3. **節奏穩定、不亂跳**：每個鏡頭維持數分鐘，不會在兩三個人之間來回跳，看起來像剪輯過的節目，而不是頻道一直閃。
4. **切換不黑屏、不轉圈**：下一個視角事先在旁邊的小窗載入並同步好，切換時直接交換畫面，聲音淡出淡入。
5. **觀眾保有主導權**：隨時可以點小窗自己接管、鎖定某位成員、調整提早量，或回到自動導播。
6. **知道為什麼切**：下方的導播時間軸顯示每一段是誰、為什麼切（附當時的代表推文）。

### 1.3 架構
採用「**離線先算好導播腳本（EDL JSON）＋ 在既有 /viewer/ 內新增『導播模式』播放**」：
- **離線導播腳本產生器**（Python 或 Node 腳本，不在瀏覽器執行）：讀取歷史影片清單、PTT 靜態封存、成員別名表，以及可用的字幕與章節，算出整場「幾點幾分看誰、為什麼」，輸出一份 EDL JSON。
- **/viewer/ 導播模式**：讀取 EDL JSON，在既有多視角播放器上以主畫面＋候選預載小窗播放。**不另建獨立播放器**，因為多視角同步、真實時間對齊、PTT 側欄、字幕、章節、主視角版面都已在 /viewer/ 內。

為什麼離線先算：補檔時未來的推文本來就存在，可以事先看到「等等會紅的視角」，提早切換才做得到。直播中無法提早切，因為未來的推文還不存在，所以本功能定位為**補檔（VOD）功能**。

---

## 2. 離線導播腳本產生器規格

建議位置：scripts/director/（例如 scripts/director/build_director_cut.py），輸出到 site/data/director/ 或站長指定的靜態資料位置。腳本只讀取資料、只寫出本機輸出檔，不上傳、不部署。

### 2.1 輸入資料來源

| 資料 | 來源 | 用途與注意事項 |
|---|---|---|
| 歷史影片清單 | YouTube 靜態歷史資料：https://holoviewer-youtube-static-assets.singlebagel.workers.dev ，月份檔邏輯路徑 youtube/v1/payload/months/YYYY-MM.json（content-addressed，實際物件路徑由 manifest 對應） | 每支影片欄位：video_id、channel_id、title、actual_start、actual_end、scheduled_start、duration、availability、is_live、published_at。以標題關鍵字（如 holoGTA、ホロGTA）與日期篩出活動視角。 |
| PTT 推文 | PTT 靜態封存：site/assets/config.js 的 pttArchiveMonths，2024-09 的 base 為 https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev，manifest 為 /ptt/v1/manifests/static-assets-full-2024-09.json；每日物件 key 形如 ptt/v1/daily/2024/09/17/<sha256>.json | **公開 API /v1/ptt/history?day=2024-09-17 會回傳「PTT source unavailable」，離線腳本必須讀靜態封存。** 封存以台北日切檔，DAY1 從 9/17 傍晚播到 9/18 凌晨，需同時讀 9/17 與 9/18 兩天。manifest 標示 precision: "minute"。 |
| 成員別名表 | site/data/search/member-aliases.v1.json（81 位） | 別名分 strong（可直接認定）與 weak（只作參考）。比對以 strong 為主。公開版別名（aliases/v1）內容不同，例如把「大小姐」標為 weak，且收錄成員較少；請固定使用一份並在輸出中記錄來源與版本。 |
| 字幕 | /data/subtitles/index.json、/data/subtitles/videos/{videoId}.json | 字幕 cue 有毫秒級 start_ms、end_ms。 |
| 章節 | /data/chapters/index.json、/data/chapters/videos/{videoId}.json | 章節有毫秒級 start_ms 與 title。 |

PTT 推文欄位：occurred_at（UTC，秒數固定為 00）、content、author、kind（推／→／噓）、floor、source_line、aid 等。同一分鐘內的先後可用 floor／source_line 判斷。/viewer/ 既有的 buildVodPttPresentationTimes 會把同一分鐘的推文平均分散在該分鐘內，這只是顯示用估計，不可當成真正秒數。

實查數據（供驗證）：2024-09-17 17:30 至 9/18 03:30（台北）共 19,378 則推文、572 個帳號，每分鐘中位數 38 則、最多 110 則。用 strong 別名比對，38.4% 的推文至少提到一位當天參加者。提及最多：兎田ぺこら 1,453、さくらみこ 733、宝鐘マリン 525、アキ・ローゼンタール 513、百鬼あやめ 471；最少的只有個位數。提到 1 位的 6,780 則、2 位的 608 則、3 位以上的 46 則。

holoGTA 7 天中，有章節的只有百鬼あやめ每天那一支（9/17 為 1iz9AxcgvPg），有字幕的只有百鬼あやめ，加上ロボ子さん 9/17～9/19。因此字幕／章節校準只能用在少數視角，其他視角只用 PTT 訊號。

### 2.2 視角清單建立
1. 篩出活動當天的影片，依 channel_id 分成「視角（POV）」。
2. 同一 channel_id 有多支影片時，全部列為該視角的 segments，依 actual_start 排序。例如轟はじめ DAY1 有兩支：wYDwzWadEqM（10:00:21Z～10:46:28Z）與 MiO7jn-wFSc（11:04:28Z～15:57:13Z），中間有空檔。
3. 某時刻該視角「可用」的條件：該時刻落在某一段 segment 的 [actual_start, actual_end) 內，且該影片可播放。
4. availability 為 unknown 的影片很多，不能直接視為不可播；請在產生腳本時標記為「待確認」，並在前端以播放器 onError（100/101/150）作為最終判斷。已知 private、deleted 或無法嵌入的影片視為不可用。
5. 排除標題顯示為觀看他人直播、同時視聽等非整場本人視角的影片（若有）。

### 2.3 成員辨識與別名補丁
1. 文字先做 NFKC 正規化並轉小寫（與別名表 normalization_contract 一致）。
2. 以長別名優先比對，命中後把該段文字替換掉，避免短別名重複命中長別名的一部分。
3. **異體字補丁**：別名表會漏掉常見寫法。實測雪花ラミィ在別名表中有「菈米」，但 DAY1 時段有 311 則推文寫成「拉米」，不會被對到。請建立可維護的補丁檔（例如 scripts/director/alias_patches.json），至少包含：
   - 拉米 → 雪花ラミィ
   - 活動中的角色名、職業稱呼或臨時綽號（依人工抽查結果補充）
4. **短別名防誤判**：下列別名容易誤判，需加邊界或上下文條件：
   - 數字類：「35」（さくらみこ）、「61」（鷹嶺ルイ）、「446」（獅白ぼたん）、「486」（大空スバル）。前後不可是數字，也不可是時間、樓層、金額的一部分。
   - 短英文：「CC」（Cecilia Immergreen）。前後不可是英數字。
   - 單字中文或日文：「羊」（角巻わため）、「奏」（音乃瀬奏）、「轟」（轟はじめ），以及公開版中的「余」。單字別名建議要求同一則推文有其他佐證，或前後不是組成其他詞的字；無法判斷時不計分或降權。
5. **非畫面討論扣分**：推文提到某人，不一定是在講她當下的畫面。例如 18:02 前後有一批推文在聊 Ina 人在日本，與 holoGTA 畫面無關。對明顯與畫面無關的內容（開台前的待機閒聊、粉絲圖、生日、畢業、周邊、其他活動等）乘上扣分係數（建議 0.3～0.5），並把扣分規則放在可維護的設定檔。
6. 只計算當天實際參加活動的成員。

### 2.4 每分鐘、每位成員的分數
對每一分鐘、每位參加者計算：
- **提及數**：依 2.3 比對到的推文數。
- **不同作者數**：同一帳號連推多則不等於很多人都在講。不同作者數可作為加權項，也作為切換門檻（見 2.6）。
- **反應詞加成**：推文含 www／ｗｗ、XD、笑死、草 等反應詞時加權（建議 +0.5）。DAY1 時段含 www 的有 3,007 則、XD 1,319 則、笑死 411 則。
- **多人共現折算**：一則推文提到 k 位成員時，每位都加分，但權重除以 √k，避免一則推文灌爆多人。
- **扣分**：套用 2.3 的非畫面討論扣分。

參考公式（可調）：
~~~
weight(push) = (1 + 0.5 × 有反應詞) / sqrt(該則提到的成員數) × 非畫面扣分係數
score[member][minute] = Σ weight(push)
~~~

### 2.5 平滑與提早切（Lookahead）
1. **3 分鐘移動視窗平滑**：每位成員的分數以 3 分鐘視窗加總（或平均），避免單一分鐘的雜訊造成切換。不同作者數同樣以 3 分鐘視窗計算。
2. **判斷是否切換時可以看未來**：在時間 t 評估時，讀取 t + lookahead 的平滑分數。lookahead 預設 120 秒。
3. **提早切要找「討論開始上升的起點」，不是最高峰**：實測以百鬼あやめ DAY1 字幕對照 PTT，瞬間梗（例如撞警察、掏麵包）同一分鐘就有推文，但持續好幾分鐘的橋段，推文常晚 5～9 分鐘才大量出現。因此提早切的目的，是回到這段事情的開頭。
   - 起點定義（建議）：挑戰者的平滑分數從近期基準（例如前 30 分鐘中位數）開始上升、且持續上升的第一分鐘。
   - 切點 = 起點往前推 lead_seconds，預設 90 秒，可設定範圍 60～120 秒。
   - 切點不得早於前一個鏡頭開始後的最短鏡頭長度（見 2.6）；若會違反，改放在允許的最早時間。
4. **字幕／章節對齊**：若目標視角有章節或字幕（毫秒級），把切點往前吸附到最近的章節開頭；沒有合適章節時，吸附到最近的字幕停頓點（前一句結束到下一句開始有明顯空檔）或一段對話開頭。最多只往前吸附 snap_max_back_seconds（60～90 秒），避免跳太遠。吸附後不可讓前一個鏡頭短於最短鏡頭長度。吸附結果寫入該鏡頭的 snap 欄位。
5. 同一分鐘內推文的先後只作參考，輸出時間精度以分鐘為主，經字幕／章節吸附後才會出現秒數。

### 2.6 防抖與電影節奏規則
切換到挑戰者必須同時符合：
1. **最短鏡頭長度**：目前視角至少已播 min_shot_seconds（180～240 秒，預設 180）。
2. **領先幅度**：挑戰者分數 ≥ switch_ratio × 目前視角分數（預設 1.6），且差距 ≥ min_score_margin（預設 2.0）。
3. **不同作者門檻**：挑戰者在 3 分鐘視窗內至少有 min_distinct_authors（預設 3）位不同作者提到。
4. **回切冷卻**：剛離開的視角，在 return_cooldown_seconds（預設 720 秒，即 12 分鐘）內不切回去。
5. **視角可用**：挑戰者在切點時刻必須正在直播，且影片可播放（見 2.2）。
6. **目前視角下播**：目前視角結束或進入斷線空檔時，不受最短鏡頭限制，立即切到當時最佳的可用視角。若因此產生短於 60 秒的鏡頭，併入相鄰鏡頭。

已用 DAY1 真實推文驗證的結果（簡化模擬，只驗證切換頻率，未驗證切得對不對）：
- 用「相對自己平常水準」的分數：容易跳到平常很少被提到的成員，因為他們只要多幾則就顯得暴增。因此預設使用絕對分數。
- 絕對分數＋最短鏡頭 3 分鐘＋1.6 倍領先：全程約 76 次切換，鏡頭長度中位數 4 分鐘，但出現多次兩人之間來回跳。
- 再加上回切冷卻 12 分鐘：約 61 次切換，中位數 5 分鐘，來回跳降到 0 次，涵蓋 21 個不同視角。

### 2.7 同場互動偵測（dual_pov）
- 同一則推文同時提到兩位成員，可用來判斷兩人正在同場互動。
- 在 3 分鐘視窗內，目前視角與另一視角的共現推文數達到 dual_co_mention_threshold（建議 4，可調），且對方視角可用時：
  - 若對方就是挑戰者：不切換，或把該鏡頭標記為 mode: "dual"，建議雙視角並排。
  - 若切到的新視角與另一人共現達門檻：該鏡頭標記為 mode: "dual"，並在 secondary 寫入另一視角。
- Phase 1 可以只寫入標記、仍以單畫面播放；Phase 2 再實作並排。

### 2.8 導播風格
同一份輸入可產生多種風格，各自輸出一個 EDL 檔：

| style | 名稱 | 規則 |
|---|---|---|
| hot | 全場熱點（預設） | 依 2.4～2.6 的絕對分數切換。 |
| balanced | 平均分配 | 適度提高冷門成員的相對權重，例如乘上 min(balance_cap, max(1, sqrt(全體平均總提及 / 該成員平均提及)))，balance_cap 建議 1.5。必須保留不同作者門檻，避免冷門成員因少量推文被過度切入。 |
| oshi | 跟著我的推 | 指定一位成員（oshi_channel_id）。該成員分數乘上 oshi_boost（建議 1.5～2.0），讓導播以她為主，只在別人明顯更熱鬧時才切走，之後再回到她。可為常用成員預先產生，或由前端在已產生的腳本之間選擇。 |

### 2.9 產生器輸出與報表
- 每個活動、每天、每種風格輸出一份 EDL JSON（格式見第 3 節）。
- 另外輸出一份檢查報表（Markdown 或 CSV）：鏡頭數、鏡頭長度中位數與分布、來回跳次數、涵蓋視角數、各視角總時長、被標記 dual 的鏡頭、availability 待確認的影片、別名補丁命中次數。
- 提供參數檔，讓 lead_seconds、min_shot_seconds、switch_ratio、return_cooldown_seconds 等可調整並重跑。

---

## 3. 導播腳本 JSON（EDL）Schema

### 3.1 時間基準
- 所有時間使用真實世界時間，ISO 8601 UTC（結尾 Z）。
- 播放時再依各視角 segment 的 actual_start 換算影片秒數：video_seconds = shot.start_at − segment.actual_start。
- 這樣各台開播時間不同、或某支影片需要校正偏移時，只要改 povs 裡的時間，不必重算每個鏡頭。
- 同一成員多段影片時，依 shot.start_at 落在哪一段 segment 決定 primary_video_id；若一個鏡頭跨越同一成員的兩段影片，使用 video_sequence 列出順序。

### 3.2 頂層欄位

| 欄位 | 型別 | 說明 |
|---|---|---|
| schema_version | string | 固定 "holodocchi-director-cut-v1" |
| event | string | 活動名稱，例如 "holoGTA" |
| event_day | string | 活動日次，例如 "DAY1" |
| day_taipei | string | 活動開始的台北日期，例如 "2024-09-17" |
| style | string | hot / balanced / oshi |
| oshi_channel_id | string | style 為 oshi 時必填 |
| time_base | string | 固定 "utc" |
| anchor | string | 固定 "youtube-liveStreamingDetails-actualStartTime" |
| generated_at | string | 產生時間（UTC） |
| sources | object | 輸入資料來源與版本（影片清單月份、PTT 封存物件 key 與 sha256、別名表版本、補丁檔版本） |
| params | object | 產生時使用的參數 |
| coverage | object | 腳本涵蓋的 start_at、end_at |
| povs | array | 視角清單 |
| shots | array | 依 start_at 排序的鏡頭清單 |

### 3.3 povs[]

| 欄位 | 說明 |
|---|---|
| pov_id | 視角 ID，建議使用 channel_id |
| channel_id | YouTube 頻道 ID |
| member_name | 成員名稱 |
| segments[] | 該成員的影片段：video_id、actual_start、actual_end、availability、title |

### 3.4 shots[]

| 欄位 | 型別 | 說明 |
|---|---|---|
| shot_id | string | 例如 "s015" |
| start_at | string | 鏡頭開始的真實時間（UTC） |
| end_at | string | 鏡頭結束的真實時間（UTC），等於下一個鏡頭的 start_at |
| channel_id | string | 主畫面成員頻道 |
| member_name | string | 主畫面成員名稱 |
| primary_video_id | string | 主畫面影片 ID |
| video_sequence | string[] | 選填，鏡頭跨越同一成員多段影片時使用 |
| mode | string | single / dual |
| secondary | object | mode 為 dual 時：channel_id、member_name、video_id、co_mentions_3min |
| switch_kind | string | start（開場）/ switch（熱度切換）/ unavailable（前一視角下播） |
| reason_summary | string | 給觀眾看的切換原因，繁體中文，含代表推文摘錄 |
| reason | object | discussion_onset_at、placed_by、mentions_3min、distinct_authors_3min、score_3min、sample_pushes[]（at、author、kind、floor、content） |
| snap | object | source（none / chapter / subtitle_gap）、applied、shift_seconds、chapter_title（若有） |
| next_candidates | array | 供預載小窗使用，依建議順序排列，第 1 個是腳本排定的下一個視角：channel_id、member_name、video_id、score |

primary_video_offset_seconds_at_start 可由播放器即時換算，若輸出中附帶，只作除錯參考，播放時仍以 start_at 與 actual_start 換算為準。

### 3.5 真實範例片段（holoGTA 2024-09-17 DAY1）

以下範例取自站上 2024-09-17 歷史影片清單與 PTT 靜態封存的真實資料，video_id、時間、推文內容皆為實際資料。鏡頭由依本規格製作的參考原型產生，**只用來說明格式**，切點是否好看仍需人工抽樣確認，正式產生器的結果可以不同。

時間對照（台北時間）：s015 19:09、s016 19:12、s017 19:15、s018 19:31、s019 19:34、s030 20:21、s031 20:23:27。s016 與 s019 是菈米與船長同場互動的 dual 標記；s031 是百鬼あやめ視角，切點往前吸附到字幕停頓點 32 秒。

~~~json
{
  "schema_version": "holodocchi-director-cut-v1",
  "event": "holoGTA",
  "event_day": "DAY1",
  "day_taipei": "2024-09-17",
  "style": "hot",
  "time_base": "utc",
  "anchor": "youtube-liveStreamingDetails-actualStartTime",
  "params": {
    "lead_seconds": 90,
    "lookahead_seconds": 120,
    "smooth_window_minutes": 3,
    "min_shot_seconds": 180,
    "switch_ratio": 1.6,
    "min_score_margin": 2.0,
    "min_distinct_authors": 3,
    "return_cooldown_seconds": 720,
    "dual_co_mention_threshold": 4,
    "snap_max_back_seconds": 90
  },
  "coverage": {
    "start_at": "2024-09-17T09:48:00Z",
    "end_at": "2024-09-17T16:30:00Z"
  },
  "povs": [
    {
      "pov_id": "UC-hM6YJuNYVAmUWxeIr9FeA",
      "channel_id": "UC-hM6YJuNYVAmUWxeIr9FeA",
      "member_name": "さくらみこ",
      "segments": [
        {"video_id": "_iIkx3LHkM8", "actual_start": "2024-09-17T09:49:11Z", "actual_end": "2024-09-17T16:08:46Z", "availability": "unknown"}
      ]
    },
    {
      "pov_id": "UC1DCedRgGHBdm81E1llLhOQ",
      "channel_id": "UC1DCedRgGHBdm81E1llLhOQ",
      "member_name": "兎田ぺこら",
      "segments": [
        {"video_id": "T7k2w2PEkqU", "actual_start": "2024-09-17T09:58:13Z", "actual_end": "2024-09-17T16:04:53Z", "availability": "unknown"}
      ]
    },
    {
      "pov_id": "UC8rcEBzJSleTkf_-agPM20g",
      "channel_id": "UC8rcEBzJSleTkf_-agPM20g",
      "member_name": "IRyS",
      "segments": [
        {"video_id": "9r-bkaw4a14", "actual_start": "2024-09-17T09:59:01Z", "actual_end": "2024-09-17T16:01:50Z", "availability": "unknown"}
      ]
    },
    {
      "pov_id": "UC1iA6_NT4mtAcIII6ygrvCw",
      "channel_id": "UC1iA6_NT4mtAcIII6ygrvCw",
      "member_name": "轟はじめ",
      "segments": [
        {"video_id": "wYDwzWadEqM", "actual_start": "2024-09-17T10:00:21Z", "actual_end": "2024-09-17T10:46:28Z", "availability": "unknown"},
        {"video_id": "MiO7jn-wFSc", "actual_start": "2024-09-17T11:04:28Z", "actual_end": "2024-09-17T15:57:13Z", "availability": "unknown"}
      ]
    },
    {
      "pov_id": "UC7fk0CB07ly8oSl0aqKkqFg",
      "channel_id": "UC7fk0CB07ly8oSl0aqKkqFg",
      "member_name": "百鬼あやめ",
      "segments": [
        {"video_id": "1iz9AxcgvPg", "actual_start": "2024-09-17T10:01:00Z", "actual_end": "2024-09-17T16:19:22Z", "availability": "public"}
      ]
    },
    {
      "pov_id": "UCCzUftO8KOVkV4wQG1vkUvg",
      "channel_id": "UCCzUftO8KOVkV4wQG1vkUvg",
      "member_name": "宝鐘マリン",
      "segments": [
        {"video_id": "lTCvx5-kWYU", "actual_start": "2024-09-17T10:03:07Z", "actual_end": "2024-09-17T15:31:54Z", "availability": "unknown"}
      ]
    },
    {
      "pov_id": "UCFKOVgVbGmX65RxO3EtH3iw",
      "channel_id": "UCFKOVgVbGmX65RxO3EtH3iw",
      "member_name": "雪花ラミィ",
      "segments": [
        {"video_id": "ms1uHqRrm8Y", "actual_start": "2024-09-17T10:05:09Z", "actual_end": "2024-09-17T15:30:38Z", "availability": "unknown"}
      ]
    }
  ],
  "shots": [
    {
      "shot_id": "s015",
      "start_at": "2024-09-17T11:09:00Z",
      "end_at": "2024-09-17T11:12:00Z",
      "channel_id": "UC8rcEBzJSleTkf_-agPM20g",
      "member_name": "IRyS",
      "primary_video_id": "9r-bkaw4a14",
      "mode": "single",
      "switch_kind": "switch",
      "reason_summary": "從 宝鐘マリン 切到 IRyS：討論約 19:10 開始上升，3 分鐘內 8 則推文、5 位不同作者提到 IRyS",
      "reason": {
        "discussion_onset_at": "2024-09-17T11:10:00Z",
        "placed_by": "onset_minus_60s",
        "mentions_3min": 8,
        "distinct_authors_3min": 5,
        "score_3min": 9.5,
        "sample_pushes": [
          {"at": "2024-09-17T11:11:00Z", "author": "westgatepark", "kind": "推", "floor": 4002, "content": "IRyS是開不了車嗎wwww"},
          {"at": "2024-09-17T11:12:00Z", "author": "jasson", "kind": "→", "floor": 4055, "content": "irys被卡住了wwww"}
        ]
      },
      "snap": {"source": "none", "applied": false},
      "next_candidates": [
        {"channel_id": "UCFKOVgVbGmX65RxO3EtH3iw", "member_name": "雪花ラミィ", "video_id": "ms1uHqRrm8Y", "score": 12.91},
        {"channel_id": "UCCzUftO8KOVkV4wQG1vkUvg", "member_name": "宝鐘マリン", "video_id": "lTCvx5-kWYU", "score": 19.91},
        {"channel_id": "UChAnqc_AY5_I3Px5dig3X1Q", "member_name": "戌神ころね", "video_id": "wMLm73ok_3Q", "score": 5.28}
      ]
    },
    {
      "shot_id": "s016",
      "start_at": "2024-09-17T11:12:00Z",
      "end_at": "2024-09-17T11:15:00Z",
      "channel_id": "UCFKOVgVbGmX65RxO3EtH3iw",
      "member_name": "雪花ラミィ",
      "primary_video_id": "ms1uHqRrm8Y",
      "mode": "dual",
      "switch_kind": "switch",
      "reason_summary": "從 IRyS 切到 雪花ラミィ：討論約 19:12 開始上升，3 分鐘內 28 則推文、24 位不同作者提到 雪花ラミィ；同時多人提到菈米與船長同場",
      "reason": {
        "discussion_onset_at": "2024-09-17T11:12:00Z",
        "placed_by": "onset_minus_60s",
        "mentions_3min": 28,
        "distinct_authors_3min": 24,
        "score_3min": 28.92,
        "sample_pushes": [
          {"at": "2024-09-17T11:14:00Z", "author": "sage0719", "kind": "→", "floor": 4204, "content": "拉米wwwwwwwwwwwww"},
          {"at": "2024-09-17T11:15:00Z", "author": "x8031452", "kind": "→", "floor": 4237, "content": "wwwwwwwwwwwwwwwwwwwww菈米跟阿船"},
          {"at": "2024-09-17T11:15:00Z", "author": "nickmath", "kind": "推", "floor": 4290, "content": "座長打給拉米 可是拉米在跳鋼管舞XD"}
        ]
      },
      "snap": {"source": "none", "applied": false},
      "secondary": {"channel_id": "UCCzUftO8KOVkV4wQG1vkUvg", "member_name": "宝鐘マリン", "video_id": "lTCvx5-kWYU", "co_mentions_3min": 7},
      "next_candidates": [
        {"channel_id": "UC1DCedRgGHBdm81E1llLhOQ", "member_name": "兎田ぺこら", "video_id": "T7k2w2PEkqU", "score": 17.21},
        {"channel_id": "UCCzUftO8KOVkV4wQG1vkUvg", "member_name": "宝鐘マリン", "video_id": "lTCvx5-kWYU", "score": 14.05},
        {"channel_id": "UCK9V2B22uJYu3N7eR_BT9QA", "member_name": "尾丸ポルカ", "video_id": "7mLY3FMR74c", "score": 10.56}
      ]
    },
    {
      "shot_id": "s017",
      "start_at": "2024-09-17T11:15:00Z",
      "end_at": "2024-09-17T11:31:00Z",
      "channel_id": "UC1DCedRgGHBdm81E1llLhOQ",
      "member_name": "兎田ぺこら",
      "primary_video_id": "T7k2w2PEkqU",
      "mode": "single",
      "switch_kind": "switch",
      "reason_summary": "從 雪花ラミィ 切到 兎田ぺこら：討論約 19:16 開始上升，3 分鐘內 24 則推文、21 位不同作者提到 兎田ぺこら",
      "reason": {
        "discussion_onset_at": "2024-09-17T11:16:00Z",
        "placed_by": "onset_minus_60s",
        "mentions_3min": 24,
        "distinct_authors_3min": 21,
        "score_3min": 26.27,
        "sample_pushes": [
          {"at": "2024-09-17T11:19:00Z", "author": "play41513", "kind": "推", "floor": 4568, "content": "鬼看到人變多了 安靜了 兔子反而越嗆ww"},
          {"at": "2024-09-17T11:20:00Z", "author": "fjuke", "kind": "推", "floor": 4646, "content": "兔子這邊一堆警察 感覺黑幫的可以趁現在去搞事XD"},
          {"at": "2024-09-17T11:21:00Z", "author": "kira925", "kind": "推", "floor": 4728, "content": "486被兔子壓過去了XDDDD"}
        ]
      },
      "snap": {"source": "none", "applied": false},
      "next_candidates": [
        {"channel_id": "UCFKOVgVbGmX65RxO3EtH3iw", "member_name": "雪花ラミィ", "video_id": "ms1uHqRrm8Y", "score": 57.89},
        {"channel_id": "UCCzUftO8KOVkV4wQG1vkUvg", "member_name": "宝鐘マリン", "video_id": "lTCvx5-kWYU", "score": 18.33},
        {"channel_id": "UC-hM6YJuNYVAmUWxeIr9FeA", "member_name": "さくらみこ", "video_id": "_iIkx3LHkM8", "score": 6.0}
      ]
    },
    {
      "shot_id": "s018",
      "start_at": "2024-09-17T11:31:00Z",
      "end_at": "2024-09-17T11:34:00Z",
      "channel_id": "UCFKOVgVbGmX65RxO3EtH3iw",
      "member_name": "雪花ラミィ",
      "primary_video_id": "ms1uHqRrm8Y",
      "mode": "single",
      "switch_kind": "switch",
      "reason_summary": "從 兎田ぺこら 切到 雪花ラミィ：討論約 19:33 開始上升，3 分鐘內 49 則推文、38 位不同作者提到 雪花ラミィ",
      "reason": {
        "discussion_onset_at": "2024-09-17T11:33:00Z",
        "placed_by": "decision_minute",
        "mentions_3min": 49,
        "distinct_authors_3min": 38,
        "score_3min": 57.89,
        "sample_pushes": [
          {"at": "2024-09-17T11:31:00Z", "author": "cemin", "kind": "推", "floor": 5398, "content": "拉米你大拜拜就表演鋼管舞好了wwwww"},
          {"at": "2024-09-17T11:32:00Z", "author": "yohiroki", "kind": "推", "floor": 5436, "content": "船長在學怎麼收錢 拉米在台上一直叫 好好笑XD"}
        ]
      },
      "snap": {"source": "none", "applied": false},
      "next_candidates": [
        {"channel_id": "UCCzUftO8KOVkV4wQG1vkUvg", "member_name": "宝鐘マリン", "video_id": "lTCvx5-kWYU", "score": 45.34},
        {"channel_id": "UC-hM6YJuNYVAmUWxeIr9FeA", "member_name": "さくらみこ", "video_id": "_iIkx3LHkM8", "score": 6.64},
        {"channel_id": "UC1DCedRgGHBdm81E1llLhOQ", "member_name": "兎田ぺこら", "video_id": "T7k2w2PEkqU", "score": 4.71}
      ]
    },
    {
      "shot_id": "s019",
      "start_at": "2024-09-17T11:34:00Z",
      "end_at": "2024-09-17T11:37:00Z",
      "channel_id": "UCCzUftO8KOVkV4wQG1vkUvg",
      "member_name": "宝鐘マリン",
      "primary_video_id": "lTCvx5-kWYU",
      "mode": "dual",
      "switch_kind": "switch",
      "reason_summary": "從 雪花ラミィ 切到 宝鐘マリン：討論約 19:36 開始上升，3 分鐘內 39 則推文、34 位不同作者提到 宝鐘マリン；同時多人提到船長與菈米同場",
      "reason": {
        "discussion_onset_at": "2024-09-17T11:36:00Z",
        "placed_by": "decision_minute",
        "mentions_3min": 39,
        "distinct_authors_3min": 34,
        "score_3min": 45.34,
        "sample_pushes": [
          {"at": "2024-09-17T11:34:00Z", "author": "ben2227486", "kind": "→", "floor": 5600, "content": "船長真的有夠好笑XDDDDDDDDDDDD"},
          {"at": "2024-09-17T11:36:00Z", "author": "cemin", "kind": "推", "floor": 5693, "content": "在GTA開酒店根本就是船長菈米的天職wwwww"}
        ]
      },
      "snap": {"source": "none", "applied": false},
      "secondary": {"channel_id": "UCFKOVgVbGmX65RxO3EtH3iw", "member_name": "雪花ラミィ", "video_id": "ms1uHqRrm8Y", "co_mentions_3min": 6},
      "next_candidates": [
        {"channel_id": "UCs9_O1tRPMQTHQ-N_L6FU2g", "member_name": "鷹嶺ルイ", "video_id": "vAsOpdXJNCY", "score": 22.91},
        {"channel_id": "UCFTLzh12_nrtzqBPsTCqenA", "member_name": "アキ・ローゼンタール", "video_id": "-E74H_GecA4", "score": 7.73},
        {"channel_id": "UC8rcEBzJSleTkf_-agPM20g", "member_name": "IRyS", "video_id": "9r-bkaw4a14", "score": 5.5}
      ]
    },
    {
      "shot_id": "s030",
      "start_at": "2024-09-17T12:21:00Z",
      "end_at": "2024-09-17T12:23:27Z",
      "channel_id": "UC-hM6YJuNYVAmUWxeIr9FeA",
      "member_name": "さくらみこ",
      "primary_video_id": "_iIkx3LHkM8",
      "mode": "single",
      "switch_kind": "switch",
      "reason_summary": "從 兎田ぺこら 切到 さくらみこ：討論約 20:21 開始上升，3 分鐘內 26 則推文、21 位不同作者提到 さくらみこ",
      "reason": {
        "discussion_onset_at": "2024-09-17T12:21:00Z",
        "placed_by": "decision_minute",
        "mentions_3min": 26,
        "distinct_authors_3min": 21,
        "score_3min": 30.21,
        "sample_pushes": [
          {"at": "2024-09-17T12:22:00Z", "author": "ucha", "kind": "推", "floor": 8287, "content": "35 XDDDDDD"},
          {"at": "2024-09-17T12:23:00Z", "author": "Irenicus", "kind": "→", "floor": 8342, "content": "35哪來這麼多素材 XD"}
        ]
      },
      "snap": {"source": "none", "applied": false},
      "next_candidates": [
        {"channel_id": "UC7fk0CB07ly8oSl0aqKkqFg", "member_name": "百鬼あやめ", "video_id": "1iz9AxcgvPg", "score": 11.28},
        {"channel_id": "UCFTLzh12_nrtzqBPsTCqenA", "member_name": "アキ・ローゼンタール", "video_id": "-E74H_GecA4", "score": 6.41},
        {"channel_id": "UC6eWCld0KwmyHFbAqK3V-Rw", "member_name": "博衣こより", "video_id": "AMMkpBwLOb8", "score": 5.5}
      ]
    },
    {
      "shot_id": "s031",
      "start_at": "2024-09-17T12:23:27Z",
      "end_at": "2024-09-17T12:35:00Z",
      "channel_id": "UC7fk0CB07ly8oSl0aqKkqFg",
      "member_name": "百鬼あやめ",
      "primary_video_id": "1iz9AxcgvPg",
      "mode": "single",
      "switch_kind": "switch",
      "reason_summary": "從 さくらみこ 切到 百鬼あやめ：討論約 20:25 開始上升，3 分鐘內 12 則推文、12 位不同作者提到 百鬼あやめ",
      "reason": {
        "discussion_onset_at": "2024-09-17T12:25:00Z",
        "placed_by": "decision_minute",
        "mentions_3min": 12,
        "distinct_authors_3min": 12,
        "score_3min": 11.28,
        "sample_pushes": [
          {"at": "2024-09-17T12:24:00Z", "author": "kudo30678", "kind": "推", "floor": 8370, "content": "兔子 阿鬼那邊開搶  他們搶比較遠的"},
          {"at": "2024-09-17T12:25:00Z", "author": "waitla", "kind": "→", "floor": 8434, "content": "大小姐要動手了w"},
          {"at": "2024-09-17T12:26:00Z", "author": "Johnsonj", "kind": "→", "floor": 8492, "content": "兔兔 TOWA 百鬼搶劫銀行中"}
        ]
      },
      "snap": {"source": "subtitle_gap", "applied": true, "shift_seconds": 32},
      "next_candidates": [
        {"channel_id": "UC1DCedRgGHBdm81E1llLhOQ", "member_name": "兎田ぺこら", "video_id": "T7k2w2PEkqU", "score": 24.71},
        {"channel_id": "UC-hM6YJuNYVAmUWxeIr9FeA", "member_name": "さくらみこ", "video_id": "_iIkx3LHkM8", "score": 5.71},
        {"channel_id": "UCp6993wxpyDPHUpavwDFqgg", "member_name": "ときのそら", "video_id": "4Z1pRlLY2qw", "score": 5.5}
      ]
    }
  ]
}
~~~

換算範例：s016 開始於 2024-09-17T11:12:00Z，雪花ラミィ ms1uHqRrm8Y 的 actual_start 是 2024-09-17T10:05:09Z，所以影片秒數 = 4011 秒（1:06:51）。s031 開始於 2024-09-17T12:23:27Z，百鬼あやめ 1iz9AxcgvPg 的 actual_start 是 2024-09-17T10:01:00Z，影片秒數 = 8547 秒。

---

## 4. /viewer/ 導播模式前端規格

### 4.1 進入方式
- 新增 URL 參數（名稱可調整，但需一致）：
  - director=<活動腳本 ID>，例如 director=hologta-2024-09-17
  - dstyle=hot | balanced | oshi（預設 hot）
  - doshi=<channel_id>（dstyle=oshi 時使用）
  - dlead=<秒數>（使用者調整的提早量偏移，見 4.5）
- 以上參數都必須納入 buildViewerQuery()。
- 進入導播模式時，依 EDL 的 povs 準備視角資料，但同時只建立「主畫面＋候選小窗」需要的播放器，不要把 40 多台全部載入。
- 活動入口（例如歷史頁或活動整理處）可提供「導播模式觀看」連結；入口位置可在實作時提出建議，由站長決定。

### 4.2 畫面配置
- 沿用既有主視角舞台 #stage.viewer-stage。
- 桌機：1 個大主畫面＋右側或下方 2～3 個**可見的候選預載小窗**。可參考既有 layout=primary 的主畫面＋小窗配置（FOCUS_VISIBLE_SLOTS=4）。
- 每個播放器（含小窗）不小於 200×200px。
- 候選小窗必須顯示在畫面上，不可用 display:none、visibility:hidden、移到畫面外或透明的方式隱藏預載。
- 小窗下方或外側（播放器外框之外）顯示成員名稱與代表色；小窗本身不加任何覆蓋層。
- 所有導播 UI、狀態文字、提示一律放在播放器外框之外。
- 候選小窗靜音播放；聲音只從主畫面出來（dual 模式另訂，見 Phase 2）。

### 4.3 播放時鐘與同步
- 導播模式維護一個「真實時間時鐘」：以主畫面目前影片的播放位置＋該 segment 的 actual_start 推算目前真實時間。
- 使用者拖曳進度、點時間軸跳轉時，以真實時間重新定位目前鏡頭，並重新安排候選小窗。
- 每個播放器的目標秒數 = 真實時間 − 該 segment 的 actual_start；沿用既有同步邏輯（誤差超過約 1.2 秒才重新 seek）。
- 同一成員多段影片：真實時間落在下一段時，切換到該段影片；落在兩段之間的空檔時，該視角視為不可用。

### 4.4 無縫切換流程
1. **預載**：在下一個切點前 20～30 秒（preload_lead_seconds，預設 25），把下一段鏡頭的視角載入一個候選小窗：
   - 若該視角已在某個小窗中，直接使用。
   - 否則挑一個不是即將使用的小窗，載入該影片，靜音 seek 到「切點真實時間 − 該視角 actual_start」再加上預載提前量對應的位置，開始播放。
   - 其他候選小窗依 next_candidates 載入後續可能的視角。
2. **就緒確認**：切點到達時，確認候選小窗的播放器狀態為播放中（YT.PlayerState.PLAYING），且位置與目標時間差距在容許範圍內。
3. **順延**：若候選小窗仍在緩衝（BUFFERING）或尚未就緒，延後切換，主畫面繼續播放目前視角；最多等待建議 8 秒，仍未就緒則跳過這次切換或改用下一個可用候選，並在外置狀態列顯示簡短提示。不可切到轉圈或黑畫面。
4. **交換**：就緒後，把候選小窗與主畫面交換位置（交換 DOM 位置或版面角色，不重新載入影片）。原本的主畫面變成小窗並靜音，可保留一段時間作為「上一個視角」，之後再被其他候選取代。
5. **聲音淡化**：交換前後呼叫 setVolume 做 0.3～0.8 秒（預設 0.5 秒）的淡出淡入：舊主畫面音量逐步降到 0 後 mute，新主畫面從 0 逐步升到該視角應有的音量。若 Mixer 音控台已存在，目標音量採用 Mixer 計算出的該軌輸出值，並遵守其靜音狀態。
6. **狀態更新**：更新外置狀態列、時間軸目前位置、字幕與 PTT 側欄對應的主視角。
7. **無法播放**：若下一段視角的播放器回報錯誤（100/101/150），跳過該鏡頭，延續目前視角直到下一個可播放的鏡頭，並在時間軸標記該段無法播放。

### 4.5 外置「導播時間軸（Director's Timeline）」與互動
在播放器舞台外部下方新增導播時間軸：
- **時間軸**：以真實時間為橫軸，每個鏡頭一段色塊，顏色使用成員代表色（member_accent），標示成員簡稱。目前播放位置以指示線顯示。點任一色塊跳到該鏡頭開頭。
- **切換原因**：指向或點選色塊時，在時間軸旁（不覆蓋影片）顯示 reason_summary 與代表推文摘錄。
- **目前狀態列**：顯示「導播中：成員名」、「下一個：成員名」與自動導播狀態。
- **自動導播開關**：開啟時依腳本自動切換；關閉時停在目前視角，不再自動切換。
- **手動接管**：點任一候選小窗，立即把該小窗換到主畫面（一樣做聲音淡化），並暫停自動導播。
- **鎖定目前視角**：鎖定後不自動切換，直到解除鎖定。
- **提早量調整**：「早一點／晚一點」按鈕，調整使用者端的切點偏移（例如每次 30 秒，範圍 −120～+120 秒），只影響播放時的切換時機，不修改腳本。調整後仍須遵守最短鏡頭長度。
- **切回自動導播**：手動接管或鎖定後，提供「回到自動導播」，回到腳本在目前真實時間應播放的視角。
- **風格選擇**：可切換 hot / balanced / oshi（若有對應腳本）；oshi 需選擇成員。
- 鍵盤操作與無障礙：按鈕可聚焦，有 aria-label；時間軸色塊可用鍵盤選取。

### 4.6 URL 與狀態相容
- director、dstyle、doshi、dlead 納入 buildViewerQuery()，重新整理或分享連結後能回到相同狀態。
- 目前播放位置沿用既有時間參數（t/start）或 viewing-timeline 的位置保存方式；若以真實時間表示，需在回報中說明。
- 不修改 site/_headers 的 CSP。
- 不破壞既有參數與既有多視角、輪播、focus 模式的行為；離開導播模式後回到原本版面。

### 4.7 深色模式與手機降級
- 時間軸、狀態列、按鈕支援 site-dark.css 深色模式。
- 手機（窄螢幕）：
  - 只保留主畫面＋最多 1 個可見預載小窗；若空間不足以讓兩個播放器都維持 200×200px 以上，就不顯示小窗，改為在切點前預先準備下一段，切點到時直接替換主畫面影片（仍等待就緒，避免轉圈）。
  - 時間軸可橫向捲動，操作按鈕改為較大的觸控目標。
  - 不自動開啟聲音，遵守行動瀏覽器的自動播放限制。

### 4.8 效能
- 同時存在的播放器數量：桌機最多 4 個（主畫面＋3 小窗），手機最多 2 個。
- 不再使用的候選播放器可以重用以載入新候選，避免反覆建立 iframe。
- 頁面在背景時暫停預載與自動切換，回到前景後依真實時間重新定位。

---

## 5. 分階段開發計畫與驗收標準

### 5.1 Phase 1：holoGTA DAY1 MVP
1. 離線導播腳本產生器：讀取 DAY1 影片清單、9/17 與 9/18 PTT 靜態封存、別名表與補丁，產生 style=hot 的 EDL JSON 與檢查報表。
2. /viewer/ 導播模式：主畫面＋可見候選小窗、預載、就緒確認與順延、交換切換、聲音淡入淡出、外置導播時間軸、自動導播開關、手動接管、鎖定、回到自動導播。
3. 人工抽樣：從 DAY1 腳本抽出 10～20 個切點，逐一檢查切過去的畫面是否接近橋段開頭、節奏是否舒服，記錄結果。

Phase 1 驗收標準：
1. 產生器能在不呼叫公開 PTT history API 的情況下，從靜態封存產生 DAY1 的 EDL JSON，且通過 schema 檢查。
2. EDL 中所有 video_id 都存在於 DAY1 影片清單，且每個 shot 的 primary_video_id 屬於該 channel_id。
3. 除了目前視角下播造成的切換外，每個鏡頭長度不短於 min_shot_seconds；沒有 A→B→A 在 12 分鐘內發生的來回跳。
4. 「拉米」能對應到雪花ラミィ；「35」「61」「CC」「羊」等短別名不會因數字或詞的一部分而誤判（附測試案例）。
5. 以 /viewer/?director=hologta-2024-09-17 進入導播模式，主畫面依腳本播放，切換時沒有黑屏或轉圈；候選未就緒時會順延。
6. 候選小窗在畫面上可見，且每個播放器不小於 200×200px；沒有任何導播 UI 覆蓋 YouTube 影片畫面。
7. 切換時聲音有 0.3～0.8 秒淡出淡入，候選小窗在切換前保持靜音。
8. 時間軸顯示各段成員色塊，點色塊可跳轉；點小窗可立即接管並暫停自動導播；鎖定、解除鎖定、回到自動導播都正常。
9. 重新整理頁面後，director 相關參數仍保留在網址中。
10. 腳本載入失敗時，頁面回到原本的 /viewer/ 行為，Console 無 CSP 錯誤。
11. 深色模式顯示正常；手機寬度下版面可用。
12. 附上人工抽樣紀錄。

### 5.2 Phase 2：電影版強化
1. 提早量調整（早一點／晚一點）與 dlead 參數。
2. 字幕／章節吸附切點（有字幕或章節的視角）。
3. dual_pov 雙視角並排：同場互動時主畫面與一個小窗並排，聲音以主視角為主，另一邊降低或靜音（可銜接 Mixer 的 Ducking）。
4. balanced 與 oshi 風格腳本與前端切換。
5. 同一成員多段影片（斷線重開）完整銜接 viewing-timeline。
6. 手機降級流程完整化。

Phase 2 驗收標準：
1. 調整提早量後，切點依設定提前或延後，且不違反最短鏡頭長度；重新整理後保留。
2. 有字幕或章節的視角，切點會吸附到章節開頭或字幕停頓點，往前不超過 snap_max_back_seconds。
3. dual 鏡頭在桌機會並排顯示兩個視角，兩個播放器都不小於 200×200px，結束後回到單畫面。
4. balanced 腳本涵蓋的視角數不少於 hot；oshi 腳本中指定成員的總時長高於 hot。
5. 轟はじめ DAY1 這類兩段影片的視角，在空檔期間不會被選為主畫面，重新開播後能接上第二段。

### 5.3 後續可評估（不在本次範圍）
- 其他多台企劃（例如其他多人伺服器活動）。
- 讓使用者調整後分享自己的導播版本。

### 5.4 已知限制
1. 推文時間只到分鐘，反應延遲不固定，切點只能做到大約提早，無法保證每次都在事情開頭。
2. PTT 偏向熱門成員，冷門視角較少被切到，balanced 模式只能部分改善。
3. 推文提到某人不一定代表她的畫面正在發生事情。
4. holoGTA 舊檔字幕與章節很少，字幕校準只適用少數視角。
5. 部分影片 availability 為 unknown，需在播放時確認能否嵌入。
6. 先前模擬只驗證切換頻率，沒有驗證切點內容是否正確，必須人工抽樣。

---

## 6. 交付回報格式

- **不部署到正式站、不合併到 main、不改動正式資料**，除非站長另外同意。
- 不修改 site/_headers 的 CSP。
- 完成後請回報：
  1. 修改與新增的檔案清單（離線腳本、設定檔、EDL 輸出、前端程式與樣式、測試）。
  2. 實作方式，以及與本規格不同之處（若有）。
  3. 產生器執行方式、使用的參數，以及 DAY1 檢查報表（鏡頭數、鏡頭長度分布、來回跳次數、涵蓋視角數）。
  4. 前端測試方式與結果，含桌機與手機寬度截圖（導播模式畫面、時間軸、切換前後、深色模式）。
  5. 人工抽樣的切點檢查紀錄。
  6. 尚未完成或需要站長決定的事項。
  7. 確認沒有部署、沒有合併 main、沒有修改 CSP。
