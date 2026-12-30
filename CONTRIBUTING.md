# Contributing to HoloDocchi / 參與貢獻

感謝幫忙。這裡只寫開始時用得到的事。  
Thanks for helping. This page only covers what you need to start.

請先讀 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。安全性問題走 [SECURITY.md](SECURITY.md)，不要開公開 issue。  
Read [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) first. Report security issues through [SECURITY.md](SECURITY.md), not a public issue.

HoloDocchi 是非官方粉絲專案。請把公開產品、公開資料、第三方內容分開。  
HoloDocchi is an unofficial fan project. Keep public product behavior, public data, and third-party content separate.

## 從哪裡開始 / Where to start

- 回報或許願：[GitHub Issues](https://github.com/physicsdog0505/HoloViewer/issues)、[/discuss/](https://holodocchi.com/discuss/)、[Discord](https://discord.gg/YmUbDVNb5M)
- 設計背景：[handbook/README.md](handbook/README.md)
- 更新紀錄：[CHANGELOG.md](CHANGELOG.md)

Issue 表單可填可不填；有頁面網址、重現步驟或字幕時間點就很有用。  
Issue forms are optional. A page URL, repro steps, or a subtitle timestamp is enough to be useful.

### 可以先做的小題 / Starter ideas

這些是候選題，不是已指派工作。先開 issue 或在 PR 說明即可。  
These are candidate tasks, not assigned work. Open an issue or explain the change in the PR.

1. 替 `site/assets/glossary-core.js` 新增 `test_glossary_core.js`（對照 `test_vod_subtitle_core.js`）。測試：`node test_glossary_core.js`
2. 替 `site/assets/pwa-launch.js` 的分享網址解析補測試（`youtu.be`、`/live/`、`/shorts/`）。
3. 修正過期的 [`data/search/README.md`](data/search/README.md)：實際別名檔是 `site/data/search/member-aliases.v1.json`。
4. 在公開頁加上「跳到主要內容」連結，樣式放既有 CSS，不要 inline style。
5. 把 `site/assets/vod-chapters.js` 清空面板的 `innerHTML = ""` 改成 `replaceChildren()`。測試：`node test_vod_chapters.js`

若題目會改到線上已接受的畫面，先問站長。  
If a task would change owner-accepted live behavior, ask first.

## 本地預覽與測試 / Local preview and tests

需要 Node.js >= 20、Python >= 3.11。  
You need Node.js >= 20 and Python >= 3.11.

```bash
python3 -m http.server 8080 --directory site
# 或 / or: cd cloudflare && npx wrangler dev

node --test test_multiview_grid24_core.js test_viewer_focus_playback.js test_music_zone_core.js test_vod_chapters.js test_vod_member_chats.js
python3 -m unittest test_public_repo_hygiene.py test_discussion_frontend.py
sh scripts/check_public_local.sh
```

只跑你改到的範圍，並在 PR 寫出實際指令。  
Run the tests for your change, and list the exact commands in the PR.

CSP：`site/_headers` 使用 `style-src 'self'`。不要新增 inline style、`<style>` 或 inline script。  
CSP in `site/_headers` uses `style-src 'self'`. Do not add inline styles, `<style>` blocks, or inline scripts.

YouTube 播放器畫面不可疊自製覆蓋物；嵌入請沿用 `HoloViewerYoutubeEmbed.mount()`。  
Do not overlay custom UI on the YouTube player. Reuse `HoloViewerYoutubeEmbed.mount()`.

日文學習教材見 [docs/LEARN_AUTHORING_SPEC.md](docs/LEARN_AUTHORING_SPEC.md)，並用 `python3 scripts/learn_validate.py <lesson.json>` 驗證。  
Japanese-learning lessons: [docs/LEARN_AUTHORING_SPEC.md](docs/LEARN_AUTHORING_SPEC.md); validate with `python3 scripts/learn_validate.py <lesson.json>`.

## 送出前 / Before a PR

- 不要提交憑證、cookie、token、私人資料庫或個人資料。  
  Do not commit credentials, cookies, tokens, private databases, or personal data.
- 不要新增第三方依賴，除非先討論過。  
  Do not add a third-party dependency unless it has been discussed.
- 遵守 [AGENTS.md](AGENTS.md)、[COVER 二次創作規範](https://hololivepro.com/en/terms/) 與 [YouTube 條款](https://developers.google.com/youtube/terms/api-services-terms-of-service)。見 [REFERENCES.md](REFERENCES.md)。  
  Follow [AGENTS.md](AGENTS.md), the COVER derivative-work guidelines, and YouTube terms. See [REFERENCES.md](REFERENCES.md).

MIT 只涵蓋本專案有權授權的材料。詳見 [LICENSE](LICENSE)、[DATA_SOURCES_AND_ATTRIBUTION.md](DATA_SOURCES_AND_ATTRIBUTION.md)、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。  
MIT covers only material this project can license. See LICENSE and the attribution files above.
