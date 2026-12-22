---
name: my-editor
description: 小編 plugin 入口：寫、改、審對外文字（社群貼文、部落格文章）時先載入，套用寫作與去 AI 化通則，再依文體交給 my-editor-voice（公司文風）或 my-editor-humanize（去 AI 話的隨手札記口吻）。只產草稿，不發佈。用於「寫貼文」「寫部落格」「小編」「改稿」「去 AI 味」「說人話」「寫作規則」「寫作通則」「這篇像不像 AI 寫的」時。
---

# my-editor — 小編入口

寫對外文字的總入口：先讀通則，再分流。**只產草稿，不發佈、不排程**；發佈要 Ann 同意。

```mermaid
graph TD
  A["要寫或改一篇文字"] --> B["讀通則 writing-principles.md"]
  B --> C{"文體"}
  C -->|"粉專、社團、Threads 隨手札記"| D["my-editor-humanize"]
  C -->|"部落格、評論、教學、公司文風"| E["my-editor-voice"]
  C -->|"正式文件、價格、法律"| F["只用通則，不放錯字"]
  D --> G["自檢＋交草稿"]
  E --> G
  F --> G
```

## 步驟

1. 讀 [`references/writing-principles.md`](references/writing-principles.md)（寫作與去 AI 化通則）。
2. 問清三件事，缺的一次問完：**寫給誰、要他知道或做什麼、發在哪個平台**。
3. 依文體載入對應 skill：
   - 隨手札記、去 AI 味 → [`my-editor-humanize`](../my-editor-humanize/SKILL.md)（含檢查腳本，Node 選配）。
   - 部落格、評論長文、教學文、要像公司既有文章 → [`my-editor-voice`](../my-editor-voice/SKILL.md)。
   - 兩者規則不同（錯字、emoji、小標），**不混用**。
4. 查事實：題材來自新聞或報告，先讀原始來源；查不到標「需確認」。
5. 交草稿 ＋ 事實清單 ＋ 待 Ann 確認處。

## 要讀公司文章時

用 Composio 的 WordPress 連線**唯讀**取已發布文章（Ann 指示：連 WordPress 優先走 Composio）。先 `COMPOSIO_SEARCH_TOOLS` 查實際工具；不寫入、不改文章。該帳號權限是管理員，所以更要只讀。

## 方法論

社群與部落格的寫作方法（AIDA、PAS 等框架、平台字數、SEO）在 [`docs/guides/writing-methods.md`](../../docs/guides/writing-methods.md)（研究稿，待 Ann 審）。
