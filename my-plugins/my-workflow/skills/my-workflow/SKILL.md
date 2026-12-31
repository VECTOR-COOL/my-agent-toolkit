---
name: my-workflow
description: 私人工作流的路由入口。用於安裝或開始使用 my-workflow、新對話、任務不明確、不確定用哪個 skill、提到工作習慣或工作流時。沒看到開場注入的內容就先讀 references/global.md，再只載一個子 skill。
---

# 工作流入口

**只負責分流**，不是規則全文。連結相對於這份 `SKILL.md`。

1. **先讀 [`references/global.md`](references/global.md)**（底線與短表）。對話開頭已看到「my-workflow plugin 已在對話開始載入」的注入內容就不重讀；沒有 hook 的平台（網頁、Cowork、ChatGPT、Gemini）一律要讀。
2. **規則**：做短表列的事之前先讀對應的 `rules/` 檔，可與一個 skill 並行。
3. **Skill**：一次只載一個。記住、回想、偏好、決策，或問自己、公司、團隊的既有資訊而對話裡沒有答案時，[`my-memory`](../my-memory/SKILL.md) 優先；其餘用 [`references/index.yaml`](references/index.yaml) 的 `when`、`keywords` 對上一筆，讀它的 `file`（路徑從 plugin 根目錄算，即本檔往上兩層）。多筆都像就選範圍最小、最貼當前一步的；對不上先釐清需求。
4. 執行計畫時派子代理（`my-subagent`）照 [`rules/dual-session.md`](../../rules/dual-session.md)；用外部服務或 MCP 照 [`rules/tools.md`](../../rules/tools.md)（先看 Composio）。

改這個套件先讀 [`AGENTS.md`](../../AGENTS.md)。
