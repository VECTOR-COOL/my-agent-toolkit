---
name: my-editor
description: 小編 plugin 入口：寫、改、審對外文字（社群貼文、部落格文章）時先載入，套用寫作與去 AI 化通則，並自動載入社群文章寫作規則或 Blog 文章寫作規則，再依口吻交給 my-editor-voice（公司文風）或 my-editor-humanize（去 AI 話的隨手札記口吻）。只產草稿，不發佈。用於「寫貼文」「寫部落格」「小編」「改稿」「去 AI 味」「說人話」「寫作規則」「寫作通則」「Blog 寫作規則」「社群寫作規則」「發文」「發到 WordPress」「分類標籤」「摘要」「SEO 規則」「SEO」「GEO」「AI 搜尋」「這篇像不像 AI 寫的」時。
---

# my-editor — 小編入口

寫對外文字的總入口：先讀通則，再分流。**只產草稿，不發佈、不排程**；發佈要 Ann 同意。

```mermaid
graph TD
  A["要寫或改一篇文字"] --> B["讀通則 writing-principles.md"]
  B --> R{"社群還是 Blog"}
  R -->|"社群貼文"| S["自動載入 social-writing-rules.md"]
  R -->|"Blog 文章"| T["自動載入 blog＋seo＋geo 三份規則"]
  S --> C{"口吻"}
  T --> C
  C -->|"社群貼文（預設）"| D["my-editor-humanize"]
  C -->|"部落格、評論、教學、公司文風"| E["my-editor-voice"]
  C -->|"正式文件、價格、法律"| F["只用通則，不放錯字"]
  D --> G["自檢＋交草稿"]
  E --> G
  F --> G
```

## 步驟

1. 讀 [`references/writing-principles.md`](references/writing-principles.md)（寫作與去 AI 化通則）。
2. 問清三件事，缺的一次問完：**寫給誰、要他知道或做什麼、發在哪個平台**。
3. **自動載入平台規則**（不必等使用者要求）：
   - 社群貼文（Facebook、Instagram、Threads、粉專、社團）→ [`references/social-writing-rules.md`](references/social-writing-rules.md)。
   - Blog 文章（vector.cool 部落格、SEO 文章、教學、評論長文）→ [`references/blog-writing-rules.md`](references/blog-writing-rules.md)。
   - Blog 文章同時載入 [`references/seo-writing-rules.md`](references/seo-writing-rules.md)（SEO 規則，依 Google 官方整理；SEO 是第二順位，不為它改口吻）。
   - Blog 文章再載入 [`references/geo-writing-rules.md`](references/geo-writing-rules.md)（GEO 規則：讓 AI 搜尋引用；隨手札記不套）。
   - **要發到文章頁、Blog、WordPress**（或任何能發文的平台）→ 再載入 [`references/wordpress-publishing-rules.md`](references/wordpress-publishing-rules.md)：分類標籤、英文 slug、摘要、依內文產生封面／列表圖、發佈後清快取與提交 Search Console 都要做。
   - 同一題材要寫兩種（例如部落格＋社群版），兩份都載入。
4. 依口吻載入對應 skill：
   - **社群貼文預設走 humanize**（Ann 2026-12-22 決定）：粉專、社團、Threads 的貼文一律先用去 AI 化口吻；隨手札記、去 AI 味 → [`my-editor-humanize`](../my-editor-humanize/SKILL.md)（含檢查腳本，Node 選配）。
   - 部落格、評論長文、教學文，或 Ann 明說要「公司文風」「像公司既有文章」「正式公告」的社群貼文 → [`my-editor-voice`](../my-editor-voice/SKILL.md)。
   - 兩者規則不同（錯字、emoji、小標）。同一篇兩個都用時，**骨架與標點以 humanize 為準**，voice 只提供用詞習慣；不把 voice 的小標、粗體帶進札記。
5. 查事實：題材來自新聞或報告，先讀原始來源；查不到標「需確認」。
6. 交草稿 ＋ 事實清單 ＋ 待 Ann 確認處。

## 要讀公司文章時

用 Composio 的 WordPress 連線**唯讀**取已發布文章（Ann 指示：連 WordPress 優先走 Composio）。先 `COMPOSIO_SEARCH_TOOLS` 查實際工具；查資料一律唯讀；Ann 要求發文時才依 [`references/wordpress-publishing-rules.md`](references/wordpress-publishing-rules.md) 寫入那一篇。該帳號權限是管理員，寫入範圍要收緊。

## 方法論

社群與部落格的寫作方法（AIDA、PAS 等框架、平台字數、SEO）在 [`docs/guides/writing-methods.md`](../../docs/guides/writing-methods.md)（研究稿，待 Ann 審）。
