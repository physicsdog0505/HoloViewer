# HoloDocchi Agent V11 試作

基準為 #417 合併後的 0a515c69。供獨立審查，尚未部署。沿用頁面內的工具和現有資料來源，未增加模型服務或遠端控制端點。

## 從目前分頁開始

呼叫 holodocchi_session_guide 或 HoloSession.guide({task:"index"}) 取得本頁任務，再用同一工具傳入 task。省略 task 可讀取完整指南。所有 compact 參數都須明確設為 true 才啟用。精簡結果缺欄位時可重讀完整狀態，避免重送寫入。

| 分頁 | task | 操作 |
| --- | --- | --- |
| 首頁 / | live、archive | holodocchi_search 查詢。直播可傳入 status=live、members（主視角優先）、prepareLive=true、compact=true。只有每人各一個符合條件的視角才組連結。要求同場時加上 mode=collabs。只回傳連結，仍需另行開啟。 |
| /viewer/ | volume、mix | holodocchi_session_read 傳 compact=true，可指定 videoId。確認分頁及成員後用 holodocchi_viewer_control 設定 0–100 的音量，或用 holodocchi_session_run 的 mix 一次調多軌和主視角。 |
| /m/ | playback、songs、timing | 用 session_read 和 session_run 切歌。用 music_find 找歌、music_edit 加入草稿。用 music_draft 搭配 compact=true 只看選中曲目和總數。明確授權後用 music_set_times 以絕對秒數調整單曲並核對回讀，未確認時先提案。以上工具名均加 holodocchi_ 前綴。 |

沿用原工具要求的 tabId、revision 和 requestId。分頁不符、版本過期或選項不明時先重新定位。讀取歌曲時間無法證明音訊邊界正確。正式使用前應在使用者的瀏覽器驗證工具發現、跨頁定位、真實播放器回讀與失敗復原。

## 本機重現

在 repo 根目錄執行以下指令，使用 V10 的模擬環境。

```sh
tmpdir=$(mktemp -d)
python3 review/416-v10/demo10.py "$tmpdir/demo.html"
node review/416-v11/compact.cjs "$tmpdir/demo.html"
```

metrics.json 記錄同一版完整與精簡路徑回傳 JSON 的 UTF-8 bytes 加總。calls 只計入比較的工具呼叫。完整歌單和當前單曲提供的資訊範圍不同，整份歌單編排仍需要完整資料。V10 也已有較短的分頁摘要。數字不含工具定義、提示、截圖、重試及推理，無法直接換算成 token 節省率。下一輪應用同一客戶端與模型分別跑冷啟動與已定位分頁，記錄成功率、誤操作、重試與實際 token。
