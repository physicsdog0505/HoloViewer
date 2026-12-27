# HoloDocchi 手機語音入口可行性

以台灣繁中、iPhone Safari 與 Pixel Chrome 為驗收環境。先沿用現有網址與播放器，無須新增站方 AI 推理。以下為文件調研與程式驗證，未在手機實測。與 [V10 上線評估](./HoloDocchi-416-Antigravity-Review.md) 分開。

## 先試三個入口

在 iPhone「捷徑」新增捷徑，加入「打開 URL」，填入下表網址，將捷徑命名為口令。解鎖後叫 Siri 說出捷徑名稱。測試時確認預設瀏覽器及登入狀態。Pixel 可請 Gemini 開啟網站，另外貼入同一網址驗證篩選結果。請分別記錄語音是否保留完整參數，以及頁面能否正確讀取參數。

| 口令 | 網址 | 預期 |
|---|---|---|
| 看大小姐歌回 | https://holodocchi.com/m/?member=%E7%99%BE%E9%AC%BC%E3%81%82%E3%82%84%E3%82%81&type=karaoke | 百鬼あやめ、歌回、最新優先 |
| 打開歌單 | https://holodocchi.com/m/?tab=playlists | 歌單頁籤 |
| 找 Ahoy | https://holodocchi.com/m/?q=Ahoy&tab=songs | 歌曲頁籤與搜尋字串 |

在 296ed1cd 的 [music-zone.js](../../site/assets/music-zone.js) 以 Node 執行 buildBrowseUrl 及 parseBrowseParams 來回核對三組參數。尚未驗證正式站結果、語音辨識、登入、背景播放或有聲自動播放。固定捷徑名稱由使用者設定，網站無法代替使用者安裝。可再嘗試「聽寫文字」輸入歌名、編碼後放入 q，僅做搜尋。

## 能力邊界

- Apple [Siri 呼叫具名捷徑](https://support.apple.com/guide/shortcuts/run-shortcuts-with-siri-apd07c25bb38/ios) 開 App 可能要求解鎖。[在網頁上執行 JavaScript](https://support.apple.com/en-asia/guide/shortcuts/apdb71a01d93/ios) 需要 Safari 網頁輸入與腳本設定，分享表單流程不符合全程免手操作。[語音控制](https://support.apple.com/zh-tw/111778) 可依畫面名稱點選，與 Siri 分開測。若需要安裝後提供系統動作，再評估原生 [App Intents](https://developer.apple.com/videos/play/wwdc2024/10210/) 以及播放器連線。
- Android [Gemini 裝置協助](https://support.google.com/gemini/answer/15235441?hl=en) 可開網站與調媒體音量。多步驟[螢幕自動化](https://support.google.com/pixelphone/answer/16940971?hl=en) 限指定裝置、地區與 App，查核時未列台灣。[Gemini 網頁任務](https://support.google.com/gemini/answer/17094507?hl=en) 的本機 Chrome 自動瀏覽限桌面，遠端瀏覽器不能當作手機播放頁。可另測 [Voice Access](https://support.google.com/accessibility/android/answer/6151848?hl=en) 的支援語言與按鈕辨識。
- [WebMCP](https://developer.chrome.com/docs/ai/webmcp) 保留給支援的客戶端。必須實際列出並成功呼叫本頁工具才算接通。

## 開發與驗收順序

1. 重用既有網址產生器，提供複製入口。以固定條件解析當天直播，避免保存已過期的影片 ID。多人同場須核對事件，缺席或多筆就顯示候選。網址只做查詢與導覽。
2. 逐項檢查可見文字與無障礙名稱。先試「下一首」「486 靜音」「百鬼主視角」，避免多個按鈕同名。測試中文暱稱、英數字、日文與繁中系統語言。
3. 在同一前景分頁試「486 音量 30%」，核對目標播放器、其他分軌與系統音量。需確認實際聽感及播放器回讀。若手機不支援獨立調音，回報限制，另外測靜音。開新分頁、只改系統音量或只有工具回傳成功均不算通過。
4. 再測雙分頁、鎖屏及背景恢復。沒有明確目標就停止。避免讓外部網址直接觸發私人歌單寫入、時間軸儲存或控制其他分頁。若需要自由語句，可先在站內提供語音聽寫文字欄，將暱稱與有限指令映射至當頁操作，明確區分能否免手喚起。
