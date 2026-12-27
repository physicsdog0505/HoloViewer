# HoloDocchi #416 ｜ 請 Antigravity 評估 V10 哪些功能可先上線

請做獨立、唯讀的發布評估。先回報最小可發布範圍、阻擋項目與證據。這次不修改遠端、不合併、不部署、不觸發 Actions，不碰正式帳號寫入、Collector、Publisher、D1、快照或現有服務。可在隔離副本執行測試。V11 是另一條實驗分支，請勿併入這次候選版本。

## 核對版本

- [HoloViewer](https://github.com/physicsdog0505/HoloViewer) · [#416](https://github.com/physicsdog0505/HoloViewer/issues/416) · [已合併的 PR #417](https://github.com/physicsdog0505/HoloViewer/pull/417)
- 2026-12-27 核對的 main 與 V10 候選均為 `0a515c69f998adc3a3d93d5e46a5d40d9d85c220`。前一版 main 為 `b6b30af85651df80ea3ba1eaf47317ed52ce994e`。[審查差異](https://github.com/physicsdog0505/HoloViewer/compare/b6b30af85651df80ea3ba1eaf47317ed52ce994e...0a515c69f998adc3a3d93d5e46a5d40d9d85c220)
- 已合併不代表已部署。請另查現行正式 frontend SHA 與載入資產，查不到請列未知。若 main 已前進，分開報告差異。不要重套 V10 ZIP 或用舊 review 分支當候選。
- 站方提供工具與既有資料，推理由使用者自備 Agent 處理。無須開 Workers AI、Remote MCP 或付費服務。

## 請挑戰下列初步排序

| 候選 | 優先驗收情境 | 暫緩條件 |
|---|---|---|
| A　公開搜尋、組合觀看連結 | 首頁搜尋百鬼和狐狸同場、無結果、字幕未知、重複 ID。確認準備連結不會自動播放，舊首頁及行動版入口正常 | 漏標未知、誤組連動、原路徑或 CSP 失效 |
| A　分頁辨識與狀態讀取 | 同站開兩頁播放相同影片，背景、靜音及換頁重測。只回報有回應的頁面，跨頁訊息不帶歌單、帳號、控制命令 | 選錯分頁、洩露私人資料，或把沒回應當成未播放 |
| B　觀看控制 | 先測「486 調至 30%」，再測 0 調高、保留明確靜音、只換主視角、恢復輪播、非繁中側欄、手動變更後拒絕舊還原 | 非目標分軌改變、舊指令重播、假成功 |
| B　歌回播放與草稿 | 同片和跨片切歌、慢載入、重複 next、同步電台拒絕、切帳號及重整。試聽第 3 首後確認第 2 首主歌單游標未變 | loaded 與 confirmed 混淆、連跳、帳號內容交叉 |
| C　精準校正及私人儲存 | 測試資料上將第二首設 281.3–468.4 秒，再只改結尾。核對前後曲、A/B、停點、復原、送出 A/B/A、409 和逾時。只用隔離測試帳號或 mock | 原單或公共切點被改、重複寫入、未確認即儲存 |
| C　Agent 聽音 | 分開列「可操控分頁」「能接收聲音」「能判斷歌聲」。用測試聲與自有片段多輪驗證 | 僅能讀畫面或音量時不得宣稱聽音成功 |

A/B/C 是驗收順序，不保證可單獨部署。V10 的讀取與寫入有共用腳本，請檢查各入口 HTML、CSS、載入順序、工具註冊、全域 JS 與 cache key。若需功能開關，請列最小變更和回退方法。只隱藏按鈕仍可能留有可呼叫工具。不要只挑檔案上傳。

## 測試與證據

在乾淨候選副本根目錄執行。先確認 HEAD，並遵守 AGENTS.md。

```sh
set -e
git rev-parse HEAD
D=review/416-v10
for t in check search music tabs session studio10 channel10 csp; do node "$D/$t.cjs"; done
OUT=$(mktemp -d)
python3 "$D/demo10.py" "$OUT/demo.html"
node "$D/demo10.cjs" "$OUT/demo.html"
```

先前 #417 的 255 項測試與兩組附加測試通過，多數為模擬。請另用實際瀏覽器、真實 CSP、既有登入狀態與可用的 Agent，在隔離站測試。記錄瀏覽器、版本、可用的 WebMCP 工具清單、操作前後讀值、失敗步驟、控制台錯誤及請求數。真實 Token 只能引用客戶端計量，無法取得則列未知。證據請移除帳號識別碼、Cookie 和憑證。

## 交付格式

1. 第一行給建議首批功能、候選 SHA，以及能否直接使用完整前端包。
2. 每項列「可先上線／需隔離開關／暫緩／未驗證」、測試依據、阻擋項目、檔案與行號。
3. 分列 P0 必修、P1 可延後、前端回退版本及操作。區分 CODED、TESTED、DEPLOYED、HUMAN ACCEPTED。
4. 如果沒有任何功能可以安全地單獨切出，請明說，並列出最小隔離方案。不要執行發布。
