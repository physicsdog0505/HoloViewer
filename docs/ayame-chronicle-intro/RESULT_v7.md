# 20261228_07_ayame-chronicle-intro — v7 交付報告（雙頁實體手帳工藝・漸層夏夜水彩藍渲染・兩段式風吹翻頁與低調貼紙）

## 一、v7 針對使用者回饋之五大改版重點

1. **全曲漸進式夏夜水彩藍背景渲染（不依賴外部 YouTube 畫面載入）**
   - 開場維持純黑底色（`0.00s–0.42s`），櫻花花瓣率先於 `0.42s` 浮現飄落。
   - 自 `1.18s` 起透過雙時間尺度 Canvas 水彩渲染引擎（`evaluateAct1BlueProgression`），先從畫面中央偏上方暈開「一點點微光藍」（`early: 1.18s → 9.20s`），接著隨《花に亡霊》整首歌曲推進（`song: 7.50s → 95.5s`）緩緩向外擴散、加深為夏夜薄暮水彩藍（Twilight Indigo → Cerulean → Soft Sky Mist），即使外部 YouTube 影片背景因網路或嵌入限制尚未載入畫面，也能保證呈現由黑轉微藍、再隨全曲慢慢渲染變藍的視覺層次；若 YouTube MV 成功載入，則以低彩度柔焦全景底層自然疊合。

2. **真實雙頁攤開手帳（日記本）比例、置中定位與裝幀工藝**
   - 重新設計 `#ayDiarySpread` 為對稱 `1fr 1fr` 雙頁攤開實體手帳比例（`width: min(92vw, 980px, calc((100dvh - 176px) * 1.84))`，置中對齊且預留頂部時間軸與底部控制列呼吸空間）。
   - 外層具備胡桃酒紅布紋硬殼封面外框（`.ay-diary-hardcover`）、車縫虛線壓紋、深紅雙岔書籤緞帶（`.ay-diary-ribbon`）、左右兩側多層厚實紙張書口切邊（`.ay-diary-fore-edge`）、中央深邃書脊裝訂折線陰影（`.ay-diary-spine`）與微黃點陣奶油道林紙肌理（`.ay-diary-sheet`），消除過往單張卡片感與裁切不直覺的問題。

3. **左頁低調軋型紀念貼紙（Die-Cut Memory Stickers）**
   - 利用既有 `chronicle/` 內建圖素，在攤開日記本左頁（`.ay-diary-page-left`）配置 6 枚小型白邊軋型貼紙（`.ay-memory-sticker`，微傾角度、柔和紙張貼合陰影、`opacity: 0.52`、`saturate(0.68)` 低彩度融入紙面），呼應手寫索引與壓花裝飾，既增添私人日記生活感，也不搶奪右頁主視覺焦點。

4. **更柔軟流暢的兩段式風吹翻頁（前段高速純紙頁 → 後段減速浮現直播縮圖 → 定格初配信）**
   - 升級為 **56 條紋（`CURVE_STRIPS = 56`、`480×516` 解析度）不可伸長彎曲紙張幾何引擎**，搭配連續抗鋸齒紙張外輪廓描邊與雙重動態柔和投影，紙張柔軟度與彎曲弧線（`flex: 1.26 → 0.94`）更貼近真實薄日記紙被風吹拂翻動的物理手感。
   - **前段高速翻頁不放直播圖片**：前 14 張紙頁（Leaves `0..13`，`hasPhoto: false`，間距 `0.09s–0.25s`）為純粹手寫日期橫線奶油日記紙，快速輕柔地被風吹翻掠過。
   - **後段減速才顯示直播圖片並定格初配信**：自第 15 張紙頁起（Leaves `14..19`，`hasPhoto: true`）翻頁速度明顯放緩（單頁飛行時間拉長至 `1.22s → 1.80s`），依序浮現 `2021.07.08`、`2020.11.12`、`2020.08.03`、`2020.06.01`、`2019.10.14` 直播紀錄照片卡，最終平順落下定格於百鬼あやめ一切起點的初配信頁面（`2018.09.03`）。
   - 背景櫻花維持獨立單向微風時鐘（`state.sakuraClock`，恆定負向水平風速），與翻頁完全解耦不打架。

5. **保留頂部固定日期倒數、訂閱數／觀看數與水平時間軸座標（`#ayChronoLandmark`）**
   - 於 `t >= 2.02s` 日記浮現時同步顯示頂部固定時間座標列，在風吹倒轉期間連續插值倒數日期（`2026.12.13` → `2018.09.03`）、訂閱人數（`1,730,000` → `0`）、累計觀看數與直播場次（`#449` → `#0`），並在定格後隨大事記推進即時跳動更新。

---

## 二、交付檔案清單（`02_outbox/20261228_07_ayame-chronicle-intro/v7/`）

- `RESULT_v7.md`：本交付說明與 Antigravity 本地端啟動測試指南
- `ayame_chronicle_v7_preview.html`：內嵌 42 張 `.webp` Base64 圖素之單檔完整可執行預覽版
- `ayame_chronicle_v7_assets.zip`：正式整合包（含無註解純淨版 `ayame-chronicle-intro.js`、`ayame-chronicle-intro.css` 與 `chronicle/*.webp` 共 42 張圖檔）
- `files/ayame-chronicle-intro.js`：無註解正式版 ESM/IIFE 腳本
- `files/ayame-chronicle-intro.css`：無註解正式版樣式表

---

## 三、Antigravity 本地端啟動與驗證步驟

> **重要提醒**：YouTube IFrame Player API 要求透過 `http://localhost` 或 `https://` 來源載入（不可直接以 `file://` 雙擊開啟，否則會觸發 Error 153 / origin 驗證阻擋）。

### 方式 A：單檔快速預覽（推薦最快驗證 v7 視覺與音樂同步）
1. 下載 `v7/ayame_chronicle_v7_preview.html` 至本地資料夾（例如 `~/Downloads/ayame_v7/`）。
2. 在該資料夾開啟終端機啟動靜態伺服器：
   ```bash
   cd ~/Downloads/ayame_v7
   python3 -m http.server 8787
   ```
3. 打開瀏覽器前往：
   `http://localhost:8787/ayame_chronicle_v7_preview.html`

### 方式 B：專案模組包整合預覽（`ayame_chronicle_v7_assets.zip`）
1. 下載 `v7/ayame_chronicle_v7_assets.zip` 並解壓縮至專案靜態目錄（確認 `ayame-chronicle-intro.js`、`ayame-chronicle-intro.css` 與 `chronicle/` 資料夾位於對應路徑）。
2. 以本地 HTTP 伺服器或 Wrangler 啟動：
   ```bash
   npx wrangler pages dev . --port 8788
   ```
3. 開啟 `http://localhost:8788` 進入百鬼あやめ成員專區點擊「百鬼あやめ 大事記」即可體驗完整 v7 劇場。
