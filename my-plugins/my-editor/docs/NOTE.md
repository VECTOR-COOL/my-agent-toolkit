# NOTE — 交接紀錄

最後更新：`2026-12-22` · 分支：`develop` · 範圍：plugin `my-editor`（小編）

## 目前狀態

- 2026-12-23 隨整庫 `1.33.0` 發版（Ann 語音確認）：含封面與列表圖規則。以下各條的「未發版」已過時，以這條為準。
- 2026-12-23 Ann（語音通話）要「發文有封面或列表圖時，依內文產生圖片放上去，不限 WordPress」：發文規則加第十一節。產圖走 `my-image-generation`；WordPress 指定精選圖片仍要走後台。尚未實際發文跑過。**未發版**（在 `1.32.0` 之後）。
- 2026-12-23 隨整庫 `1.32.0` 發版（Ann 說「發版」）：含發文時提交 Search Console。以下各條的「未發版」已過時，以這條為準。
- 2026-12-23 Ann 要「發文時查 Search Console 有沒有網域，新增文章自動提交」：發文規則加第十節（網站地圖用 API 重送；單篇用 Ann 的 Chrome 按「要求建立索引」，因 Indexing API 不給一般文章用）。尚未實際發文跑過。**未發版**（在 `1.31.0` 之後）。
- 2026-12-22 Ann（經另一個 session 轉達）要「發文遇到文章頁／Blog／WordPress 支援分類標籤要建分類標籤、slug 翻英文、摘要符合 SEO/GEO」：新增 `references/wordpress-publishing-rules.md`，入口 skill 自動載入。同時把原本「my-editor 一律不寫入 WordPress」（Claude 先前自訂）改成「Ann 要求發文時可寫那一篇，發佈仍需她同意」。限制：Composio 能力沒有指派分類標籤與精選圖片的欄位，要走後台。站上標籤有雜訊詞、近期文章多未分類，清理沒做。未發版。

- 2026-12-22 Ann 要求 review 整個 plugin（衝突與合理性）。已修：README 表格斷行、入口 skill 與 humanize 對「不混用／同時用」的矛盾、GEO 的 FAQ 與無小標評論文的範圍、lint 指令路徑說明。**仍待 Ann 決定**：①（已決定：社群貼文預設用 humanize，voice 的小編短文改用在部落格轉貼或 Ann 明說公司文風時，已改入口 skill、voice、humanize 三處）；②PRD 還是草案，Q-1 至 Q-5 未答，也沒收 SEO、GEO 範圍；③SEO／GEO 的官方描述來自搜尋摘要，沒逐字讀全文。

- 2026-12-23 隨整庫 `1.31.0` 發版（Ann 確認）：含 WordPress 發文規則與發佈後清快取（LiteSpeed 與 Cloudflare 依網址清除；Ann 原話「刪除相關域的連結」解讀為清相關網址快取，不動 DNS 與連結）。以下各條的「未發版」已過時，以這條為準。
- 2026-12-22 隨整庫 `1.30.0` 發版（Ann 說「發版」）：含 SEO、GEO 規則、review 修正與社群預設口吻決定。以下各條的「未發版」已過時，以這條為準。
- 2026-12-22 隨整庫 `1.29.0` 發版（Ann 說「先發版」）：含社群與 Blog 文章寫作規則。以下各條的「未發版」已過時，以這條為準。

- 2026-12-22 隨整庫 `1.28.0` 發版（Ann 說「發版」）：plugin 首次上 `main`，含 skill `my-editor`、`my-editor-voice`、`my-editor-humanize`。PRD 仍是草案。以下各條的「未發版」都已過時，以這條為準。

- 2026-12-22 立案：Ann 決定做獨立 plugin `my-editor`，不併入 `my-workflow`（怕太肥）。第一版範圍：社群貼文與部落格／文章；Email 行銷先不做，需要再加。只服務公司自己的帳號；只產出草稿（暫定）。
- 2026-12-22 寫了 PRD 草案 [`prd/my-editor.md`](prd/my-editor.md)（狀態：草案／資訊未完整）與方法論研究稿 [`guides/writing-methods.md`](guides/writing-methods.md)（待 Ann 審）。
- 2026-12-22 Ann 要求「多看幾篇我發的文章，把我寫作習慣寫成 skill」。經 Composio 的 WordPress 連線（唯讀，驗證成功：站 vector.cool、帳號角色管理員）讀 14 篇已發布文章，建立 plugin 骨架（兩份 manifest、README）並登記兩份 marketplace，新增 skill `my-editor-voice`（`SKILL.md`＋`references/voice-profile.md`＋`references/examples.md`）。**未發版**；PRD 仍是草案，骨架因 Ann 這個要求提前建立。
- Ann 指示（2026-12-22）：連 WordPress 優先走 Composio。
- 2026-12-22 Ann 要「去 AI 話口吻」：先上網找高星去 AI 味 skill（最高 [blader/humanizer](https://github.com/blader/humanizer) 約 83,379 星，英文，MIT；繁中台灣有 [tentenco/shuorenhua-zh-tw](https://github.com/tentenco/shuorenhua-zh-tw) 14 星），只參考方法與詞表、不照抄；再加上 Ann 貼的規則，建 skill `my-editor-humanize`（規則原文存 `references/ann-rules.md`）與檢查腳本 `scripts/lint-humanize.mjs`（13 個測試通過）。未發版。
- 2026-12-22 Ann 要「去 AI 化及寫作寫通則」，選「放 my-editor，my-workflow 只留一行指過去」：新增入口 skill `my-editor`＋通則 `skills/my-editor/references/writing-principles.md`（標明哪些是 Ann 說的、從文章歸納的、參考 blader/humanizer 的、Claude 補充的）；`my-editor-voice`、`my-editor-humanize` 都連到通則；`my-workflow` 的 `global.md` 加一行指向本 plugin。未發版。「寫作寫通則」我解讀為「去 AI 化與寫作，寫成通則」，若她原意是別的請她指正。
- 2026-12-22 Ann 要「Blog 文章寫作規則、社群文章寫作規則，由 my-editor 自動引入」：新增 `skills/my-editor/references/blog-writing-rules.md`、`social-writing-rules.md`，`my-editor` 入口 skill 依平台自動載入。**內容是我依研究稿與她已發布文章整理的初版**，她沒貼自己的規則；她有的話以她的為準併進來。未發版。
- 2026-12-22 Ann 要「SEO 規則」：新增 `references/seo-writing-rules.md`（依 Google Search Central 官方頁面，查詢日 2026-12-22，內容來自工具摘要非逐字全文；含 vector.cool 現況：4 篇抽查沒設焦點關鍵片語與自訂 meta 描述、SEO 標題用預設格式），Blog 流程自動載入；`blog-writing-rules.md` 修正了「H1 一個」「slug」兩條的標示。官方沒查到：JSON-LD 是否首選、圖片建議尺寸數值。未發版。
- 2026-12-22 Ann 要「GEO 規則，上網查熱門 skill 加入」：新增 `references/geo-writing-rules.md`（Google 官方說 AI 摘要不需特別優化、不需 llms.txt；寫法來自 GitHub 熱門 skill 的概念，沒複製內容、其中的百分比數字未查證），Blog 流程自動載入。Ann 另要「文章埋入隱藏文字請 bot 引用出處」：**沒加**，因為 Google 垃圾內容政策列隱藏文字且涵蓋操縱 AI 回應；已在該檔「待決定」寫替代做法（文末可見的出處聲明等），Ann 已決定：改成統一放在網站版面的可見出處聲明，不在文章埋（已寫進該檔「已決定」）。未發版。
- 注意：Ann 指定的「刻意諧音錯字」與 `my-editor-voice`（寫正確字）規則不同，兩 skill 分開用；Ann 要正式稿時關掉錯字。

## 待辦

- Ann 審 `my-editor-voice`（四種文體是否抓對、哪些習慣要加減）、方法論研究稿與 PRD，回答 PRD 第 12 節的待決事項。
- 腳本只在本機跑測試；`my-workflow` 的雲端測試指令不含 `my-editor`，發版前要決定是否納入。
- 補樣本：只讀了 14 篇（全站 471 篇）；Facebook、Instagram 原貼文與電子報沒有樣本。
- 通過後：擬含 checklist 的執行計畫（`docs/plans/`），再加社群與文章的寫作方法、事實查核等 skill。
- 實測跨 plugin 呼叫 `my-workflow:my-image-generation`。
- Composio 的 WordPress 連線帳號角色是管理員，能寫能刪；`my-editor` 第一版只讀，要寫入前改用低權限專用帳號。
