# Holodocchi 長影片日文字幕翻譯流程與試錯紀錄（Antigravity 穩定版）

> 更新日期：2026-12-30  
> 適用對象：對長影片（1～3 小時、1,000～2,000+ 句）日文語音辨識（ASR）字幕翻譯為台灣繁體中文（`zh-TW` / `zh-Hant`）感興趣的開發者與同好。  
> **說明**：原始逐字稿（`<video_id>.source.json`）的取得方式不在本公開 repo 內；本 repo 僅保留已發布的字幕檔、字幕格式說明與 `vod_subtitle_publisher.py` 發布流程。

---

## 一、為什麼要自己設計一套翻譯管線？

Hololive 直播存檔（VOD）通常長達 1～3 小時，經語音辨識（ASR）後動輒 **1,000～2,000 句以上**。如果只是把整份日文字幕丟進單一 AI 對話視窗，很快就會遇到幾個典型問題：

1. **時間軸與句數錯位**：AI 擅自合併、拆分或漏翻句子，導致字幕對不上聲音。
2. **前後術語與口癖飄移**：同一位成員的暱稱、粉絲稱呼、遊戲專有名詞或梗，前 30 分鐘翻 A、後面翻 B。
3. **長對話記憶衰退與額度中斷**：單次對話 context 變長後品質下降；遇到 AI 帳號額度用完時，往往得整支重跑。
4. **幻覺與漏翻假名難以肉眼抓完**：上千句字幕裡混入幾句沒翻完的日文假名或口語生硬處，靠人工從頭看到尾成本太高。

因此，我們歷經四個階段的試錯，最後收斂出一套**「確定性 Python 腳本守門 ＋ AI 專注語意翻譯 ＋ 跨帳號斷點續傳」**的 Antigravity 穩定版流程。

---

## 二、試錯歷程（我們踩過的坑）

| 階段 | 嘗試方案 | 實測結果 | 踩到的坑 / 放棄或調整原因 |
| --- | --- | --- | --- |
| **階段一** | **雲端 API 逐批直譯 ＋ A/B Quality Lab 提示詞調校** | 可自動化產出，適合小規模實驗 | 長影片 API 費用與 rate limit 控制成本高；單純靠單輪 prompt 微調，難以同時解決「全文脈絡理解」與「長片前後術語一致」。 |
| **階段二** | **本機開源小模型（Apple Silicon + MLX `TranslateGemma 4B 4-bit`）** | 目標是做零成本草稿再交給 Gemini QE 校對 | 1. 單句循序速度僅約 `0.53x` 即時速度（低於 `>1x` 門檻）。<br>2. 嘗試用 multi-segment marker 一次翻多句時，模型會遺漏標記，有時間軸錯位風險。<br>3. 併發 `concurrency=4` 雖可達 `1.58x`，但 `concurrency=8` 會 `BrokenPipe` 不穩。<br>4. 人工抽檢發現 `<end_of_turn>` 控制字元外洩，且出現嚴重語意誤譯（例如將 `1000万` 翻成 `一百萬`）。 |
| **階段三** | **Gemini Web / App 排程翻譯（Google Drive 佇列模式）** | 基準長片（1,367 句）口語自然度可達約 **85/100**，操作單純 | 1. 無人值守自動上傳 Drive 與排程整合脆弱。<br>2. 單一長視窗缺乏結構化的「先讀全文 → 定術語表 → 分批硬檢 → 定點修補」閉環，超長影片容易中途部分產出（partial attempt），為了補救語氣與名詞飄移還必須整份 REDO。 |
| **階段四** | **Antigravity 早期原型（4 平行子代理）** | 同基準長片品質提升至約 **87/100** | 1. 早期併發過高且缺少單一磁碟狀態檔與跨帳號續傳。<br>2. 若對全片再跑第二輪平行 QA，會浪費大量額度。<br>3. 路徑權限確認過於頻繁（後來改以 commit-pinned 固定執行目錄＋專案層級授權解決）。 |

---

## 三、現在的穩定版本：Antigravity Portable Pipeline

這套是目前穩定運作中的版本，已實際完成 **17 支以上長影片**（每支約 1,000～1,500+ 句）並通過硬門檻與人工播放驗收。所有協調與檢查腳本皆為**零外部相依（純 Python 3 stdlib）**，不綁定任何雲端服務。

### 1. 整體流程圖

```mermaid
flowchart TD
    S["來源日文逐字稿<br/>&lt;video_id&gt;.source.json（唯讀）"] --> S0["Step 0: init_job.py / resume_status.py<br/>鎖定 SHA-256、切 3 份分析塊與每批 200 句"]
    P["Creator Translation Profile<br/>（已驗收的跨影片成員語彙設定）"] -.-> S1
    S0 --> S1["Step 1: Wave 0 全文閱讀（&lt;= 3 research subagents）<br/>產出唯一權威 CONTEXT_AND_GLOSSARY.md"]
    S1 --> S2["Step 2: 分批平行翻譯（&lt;= 3 subtitle_translator subagents）<br/>每批 200 句 ＋ 前後 10 句上下文 ＋ 即時 validate_batch.py"]
    S2 --> S3["Step 3: merge_and_validate.py ＋ inspect_qa_findings.py<br/>確定性全片掃描 ＋ 定點修補接縫與殘留假名"]
    S3 --> G{"hard_gate_passed == true<br/>且未分類日文殘留 == 0 ?"}
    G -- "否（寫入 overrides / 白名單）" --> S3
    G -- "是" --> S4["Step 4: 產出報告並 Finalize<br/>輸出標準 4 檔契約 → 人工抽看驗收"]
```

### 2. 五大硬性設計原則（Hard Constraints）

1. **來源唯讀、欄位逐字保留**  
   絕不修改原始 `<video_id>.source.json`。每句輸出的 `id`、`start_ms`、`end_ms`、`ja` 必須與來源完全一致，從程式層面徹底消滅時間軸跑掉、漏句或順序錯亂。
2. **併發上限嚴格 `<= 3`**  
   無論是 Wave 0 全文分析或翻譯階段，同時最多只執行 3 個 subagent；每完成一批立刻驗證並釋放 slot，再派下一批，在速度、穩定度與額度之間取得最佳平衡。
3. **不做第二輪全片平行 QA，改為「確定性掃描 ＋ 定點修補」**  
   不花兩倍額度重審整支影片，而是由 Python 腳本掃描全片：抓出所有日文假名殘留、空字串、術語漂移，並自動把每 200 句的「批次交界處（batch seams）」全部印出來供精準修補。
4. **磁碟原子狀態 ＋ 跨帳號無縫接力（Cross-Account Resume）**  
   - 任務契約（`JOB_MANIFEST.json`）、執行進度（`COORDINATOR_STATUS.json`，採 `temp + fsync + os.replace` 原子寫入）、術語表（`CONTEXT_AND_GLOSSARY.md`）與每個已過關的 `batch_XX.json` 全數落地在同一個工作目錄。
   - 若某個 AI Pro 帳號翻到一半額度用完，只要手動切換帳號、開新對話並執行 `resume_status.py`，新帳號會自動繼承同一份術語表，只接著翻尚未完成的批次，**零重工、零語氣飄移**。
5. **創作者翻譯檔案分層管理（Creator Translation Profile）**  
   - 每支已驗收影片若發現可重用的成員口癖、自稱、粉絲稱呼或常見 ASR 誤辨（例如人名被聽錯），先寫入獨立的 `evidence/` 觀察檔。
   - 只有在多支已驗收影片中反覆出現、經人工覆核確認後，才會升格進該成員的 canonical `TRANSLATION_PROFILE.md`，絕不讓單次未驗收結果汙染長期設定。

---

### 3. 五步驟標準作業流程（SOP）

#### Step 0：初始化或斷點檢查（`init_job.py` / `resume_status.py`）
- **新任務**：驗證來源 JSON 的 SHA-256、`content_hash` 與總句數，複製唯讀快照，並自動切出：
  - `analysis_chunks/part_1..3.txt`（全文 3 等分，供 Wave 0 閱讀）
  - `batches/`（每批 **200 句**，前後各附 **10 句上下文視窗**）
- **續傳任務**：呼叫 `resume_status.py` 掃描磁碟上已通過驗證的批次，直接跳到 `wave_0_analysis`、`translation_batches`（僅列 `pending_batches`）或 `merge_and_validate`。

#### Step 1：Wave 0 — 全文閱讀與唯一術語表
- 若存在該創作者的 `CREATOR_TRANSLATION_PROFILE.md`，先載入作為跨影片基準（若與當前影片內容衝突，以當前來源日文為準）。
- 同時派出最多 3 個 `research` subagent 平行讀完 3 份分析塊，整理本片主題、出現人物、歌名/遊戲名詞與 ASR 常見聽錯詞。
- 彙整成 `work/CONTEXT_AND_GLOSSARY.md`：**每個專有名詞嚴格只定義唯一一種台灣繁體中文譯法**。

#### Step 2：分批平行翻譯（`<= 3` 併發）
- 每個 `subtitle_translator` subagent 一次只處理 1 個批次（200 句），搭配前後 10 句上下文與 `CONTEXT_AND_GLOSSARY.md` 進行自然台灣口語翻譯（例如有語音根據的笑聲翻成符合長短的 `w` / `ww` / `www`，而非生硬的 `（笑）`，且不無中生有）。
- 子代理產出 `batch_XX.json` 後，必須先執行 `validate_batch.py`，確認 `ok: true` 且 `errors: []`（句數、ID、時間戳、原日文與非空譯文全過）才會回收該 slot 並派下一批。

#### Step 3：確定性合併、全片 QA 與外科手術式修補
1. 執行 `merge_and_validate.py` 合併全片 JSON 與 SRT，產出 `VALIDATION_REPORT.json`。
2. 執行 `inspect_qa_findings.py` 輸出 `work/qa_findings_dump.txt`，列出所有待確認的日文殘留、異常標記與全部批次交界處。
3. 人工/主代理逐項判讀：
   - 屬於真實觀眾 ID / 帳號名的日文假名 → 寫入 `work/allowed_jp_residue.json` 白名單。
   - 真正的漏翻、術語不一致、跨句斷裂或接縫重複 → 寫入 `work/repaired_overrides.json` 做定點覆寫。
4. 重跑 `merge_and_validate.py`，直到 `hard_gate_passed: true` 且 `unclassified_japanese_residue: 0`。

#### Step 4：報告與 Finalize 驗收
- 產出 5 份可攜交付物（翻譯 JSON、SRT、`VALIDATION_REPORT.json`、`TRANSLATION_PROCESS_REPORT.md`、`DELEGATION_EFFECTIVENESS.md`），視需要附帶 `CREATOR_PROFILE_CANDIDATES.md`。
- 執行 `finalize` 轉成系統標準 4 檔契約（`translation.json`、`zh-TW.srt`、`translation-review.json`、`receipt.json`），最後經人工實際播放抽看確認閱讀體驗無礙，才正式標記為 `accepted`。

---

## 四、Glossary 規格與跨影片知識沉澱

長影片翻譯要做到「前後不飄移、不亂編專有名詞、跨影片越翻越穩」，靠的不只是 prompt，而是把 **Glossary（術語表）** 當成正式的資料契約來管。

### 1. Glossary 的演進（試錯收斂）

- **v1（無獨立術語表）**：只靠共通翻譯規則直接翻，長片中同一人物暱稱、遊戲術語或口癖容易前後不一致。
- **v2（單片 `local-glossary.json`）**：強制在翻譯前先讀完全文並產出 6 大分類（`people_and_nicknames`、`streamer_phrases`、`hololive_terms`、`game_and_work_terms`、`video_specific_terms`、`mistranslation_risks`），並硬性規定**單片詞表絕不自動寫入或汙染全域詞庫**。
- **Antigravity 穩定版（Wave 0 `CONTEXT_AND_GLOSSARY.md` ＋ 分層 `Creator Translation Profile`）**：把單片詞表與跨影片成員設定清楚分層，讓多批次平行子代理與跨帳號續傳都能鎖定同一套基準。

### 2. 單片 `CONTEXT_AND_GLOSSARY.md` 必備四區塊

Wave 0 三位子代理讀完全文後，主代理會合成這份單片唯一權威檔案，所有翻譯批次都必須嚴格遵守：

1. **Speaker & Stream Overview（講者與直播概況）**
   - 記錄講者身分、台灣繁中語氣風格、第一人稱對應（例如 `余` → `余`）、觀眾稱呼、開場／結尾問候慣例。
2. **Canonical Glossary Table（唯一標準術語表）**
   - 固定三欄格式：`Intended JA | Canonical zh-Hant | Common ASR Manglings`（原意日文｜唯一標準繁中｜ASR 常見誤辨）。
   - **最關鍵防飄移規則**：每個詞條**嚴格只能寫唯一一種繁中譯法**，禁止寫斜線雙譯法（例如不可寫 `吉魯醬 / 澤爾喵`），否則不同批次的 subagent 會各自挑不同版本造成全片飄移。
3. **High-Frequency ASR Fixes（高頻語音辨識誤辨修正）**
   - 只在上下文 **100% 無歧義** 時才列入確定修正。
   - 若遇到聽不清或無法確認的專有名詞，必須明確標記為「保守處理，**嚴禁憑空捏造未經證實的人名、歌名或作品名**」。
4. **Strict Subtitle Alignment & Tag Rules（對齊與標記守則）**
   - 第 `N` 句只譯第 `N` 句的原文，前後 10 句上下文僅供消歧義，**嚴禁把 `N+1` 句提前拉進來**。
   - **零跨句切詞**：不可把同一個中文詞彙硬切到上下兩句。
   - **觀眾帳號與假名規則**：唸 SC / 留言時的真實觀眾 ID 可保留日文或羅馬字（並於 QA 階段登錄白名單）；一般對話必須零日文假名殘留。
   - **笑聲與語氣**：僅在來源日文有明確笑聲證據時，依長短強度翻成 `w` / `ww` / `www`，不無中生有，也不把口語講到「笑」的句子誤轉成音效標記。

### 3. 跨影片知識沉澱（三層隔離機制）

```text
單片 Wave 0: CONTEXT_AND_GLOSSARY.md
  ↓（完工後若發現可重用的成員語彙 / ASR 誤辨，附 exact segment ID）
單片候選觀察: CREATOR_PROFILE_CANDIDATES.md
  ↓（僅限已驗收 accepted 的影片，唯讀歸檔）
證據層: evidence/<video>.<attempt>.md
  ↓（跨多片反覆驗證 ＋ 人工覆核升格）
長期基準層: TRANSLATION_PROFILE.md（下次新片 Wave 0 自動載入）
```

- **只記錄翻譯相關觀察**：限於固定人名／術語、自稱與粉絲稱呼、反覆出現的 ASR 誤辨與穩定口癖；不在翻譯流程中混做百科／人物關係整理，避免消耗翻譯額度。
- **未驗收不升格**：任何未通過驗收的任務結果都不會進入 `evidence/` 或改動 `TRANSLATION_PROFILE.md`，從根源避免錯誤滾雪球。

### 4. 實際 Glossary 範例節錄（以 1,181 句歌枠為例）

以下為實際執行 Wave 0 後產出的 `CONTEXT_AND_GLOSSARY.md` 精簡節錄，可以看到它如何先統一語氣、抓出整場結構，並把容易翻錯的 ASR 聽錯字鎖定成唯一譯法：

```markdown
## 1. Speaker & Stream Overview
- Speaker: ロボ子さん（Canonical zh-Hant: 蘿蔔子）— hololive 0期生
- Register & Style: 台灣繁體中文，語氣輕鬆親切、略帶慵懶與俏皮自嘲
- Pronouns & Greetings:
  - 第一人稱 `僕` → `我`；第三人稱自稱 `ロボコ` → `蘿蔔子`
  - 開場問候 `はろーぼー` → `哈囉蔔`；結束問候 `おつロボ` → `辛苦囉蔔`
  - 待機吉祥物 `うさボ` → `兔蔔`
- Stream Structure:
  - 0000–0174: 開場實況搶購 Mellojoy 捏捏售罄崩潰
  - 0175–0312: 第 1 首歌、雜談無水咖哩與藤井風直播
  - ...（依句號分段掌握整場主題脈絡）

## 2. Canonical Glossary Table
| Intended JA | Canonical zh-Hant | Common ASR Manglings |
| :--- | :--- | :--- |
| ロボ子さん / ロボコ | 蘿蔔子 | ロボコ / うぼ |
| ホロライブ0期生 | hololive 0期生 | フルライブ0規制 |
| はろーぼー | 哈囉蔔 | ハローボ |
| おつロボ | 辛苦囉蔔 | おつボ / おちうぼ |
| 無水カレー | 無水咖哩 | 蒸カレー / ムカレー / 盗彼カレー |
| アンパンマンのマーチ | 《麵包超人進行曲》 | アンマンのマジ |
| Ayumu Imazu（アユムさん） | Ayumu Imazu | あむさん |
| きらり（藤井風） | 《Kirari》 | キラリ |
```

> 像上面 ASR 把 `ホロライブ0期生` 聽成 `フルライブ0規制`、把 `無水カレー` 聽成 `盗彼カレー`、把 `アンパンマンのマーチ` 聽成 `アンマンのマジ`，如果直接逐句翻譯一定會翻歪；靠 Wave 0 先看全文把這張表鎖死，後續所有批次就能一次修到位且全片統一。

---

## 五、給想自建長影片 AI 字幕管線的幾點心得

1. **把「結構正確性」全部交給確定性程式，不要賭 LLM 不會出錯**：時間軸、句數、ID 連續性、批次接縫與假名殘留，全都用 Python 腳本硬檢，AI 只負責它最擅長的語意與口語化。
2. **先做 Wave 0 全文掃描訂出唯一術語表，再分批翻**：這一步花很少的 token，卻能讓 1～2 小時長影片的人名、梗與語氣一致性大幅提升。
3. **控制併發在 `<= 3`、批次大小 200 句、上下文 10 句**：盲目拉高併發不只容易觸發限流，還會讓主代理難以控管品質與接縫。
4. **進度狀態一定要寫在磁碟上**：一旦把 manifest、glossary 與每批結果原子落地，換對話、換帳號、或中斷重來都能無痛接力。
