# my-editor

VECTOR LTD 小編 plugin：寫社群貼文與部落格文章**草稿**，不發佈。需求與範圍見 [`docs/prd/my-editor.md`](docs/prd/my-editor.md)（草案）。

| skill | 說明 |
|-------|------|
| `my-editor` | 入口：先讀「寫作與去 AI 化通則」（`references/writing-principles.md`），**自動載入**社群文章寫作規則（`social-writing-rules.md`）或 Blog 文章寫作規則（`blog-writing-rules.md`）、SEO 規則（`seo-writing-rules.md`）與 GEO 規則（`geo-writing-rules.md`）；發到文章頁／Blog／WordPress 時另載發文規則（`wordpress-publishing-rules.md`：分類標籤、英文 slug、摘要、依內文產生封面圖、發佈後清快取、新文章提交 Search Console），再依口吻分流到下面兩個 skill |
| `my-editor-voice` | 以公司（vector.cool）已發布文章歸納的寫作習慣寫稿、改稿、檢查像不像；四種文體：小編短文、評論長文、個人立場文、教學文 |
| `my-editor-humanize` | 去 AI 話口吻：粉專、社團、Threads 的隨手札記型貼文；場景開頭、一個卡點、一個 emoji、少量諧音錯字；附檢查腳本 `scripts/lint-humanize.mjs`（Node，選配） |

入口 skill 的 `references/` 已有社群、Blog、SEO、GEO 四份寫作規則，載入方式見入口 skill。後續（事實查核、配圖）依 PRD 加入。方法論研究稿在 [`docs/guides/writing-methods.md`](docs/guides/writing-methods.md)。

## 前置

- 補樣本要讀 WordPress：用 Composio 的 WordPress 連線，**唯讀**，不寫入文章。
- 配圖沿用 [`my-workflow`](../my-workflow/README.md) 的 `my-image-generation`（跨 plugin 呼叫未實測）。

## 安裝

```text
/plugin marketplace add https://github.com/VECTOR-COOL/my-agent-toolkit
/plugin install my-editor@my-agent-toolkit
```

網頁、Cowork、雲端 session 在 [Customize > Plugins](https://claude.ai/customize/plugins) 加入並開 **Sync automatically**。Codex、Gemini **未驗證**。
