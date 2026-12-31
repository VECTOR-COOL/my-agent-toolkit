---
name: my-workflow
description: 私人工作流的路由入口。安裝或開始使用 my-workflow、新對話、任務不明確、不確定該用哪個 skill，或使用者提到工作習慣、記憶、審查、PRD、提交、文件、Notion 等工作流時載入。先讀全域規則 references/global.md（對話開頭已看到 hook 注入的才不重讀；ChatGPT、網頁、Cowork 沒有 hook，一律要讀）；涉及記住／回想／偏好／決策，或問自己與公司的既有資訊（如公司地址）再載 my-memory；其餘依 references/index.yaml 的 when 或 keywords 只載一個子 skill。維護準則見 AGENTS.md。
---

# 工作流入口

**只負責分流**，不是規則全文。連結相對於這份 `SKILL.md`。

1. **先讀 [`references/global.md`](references/global.md)**（底線與短表）。對話開頭已看到「my-workflow plugin 已在對話開始載入」的注入內容就不重讀；沒有 hook 的平台（網頁、Cowork、ChatGPT、Gemini）一律要讀。
2. **規則**：做短表列的事之前先讀對應的 `rules/` 檔，可與一個 skill 並行。
3. **Skill**：一次只載一個。記住、回想、偏好、決策，或問自己、公司、團隊的既有資訊而對話裡沒有答案時，[`my-memory`](../my-memory/SKILL.md) 優先；其餘用 [`references/index.yaml`](references/index.yaml) 的 `when`、`keywords` 對上一筆，讀它的 `file`（路徑從 plugin 根目錄算，即本檔往上兩層）。多筆都像就選範圍最小、最貼當前一步的；對不上先釐清需求。
4. 執行計畫時派子代理（`my-subagent`）照 [`rules/dual-session.md`](../../rules/dual-session.md)；用外部服務或 MCP 照 [`rules/tools.md`](../../rules/tools.md)（先看 Composio）。

改這個套件先讀 [`AGENTS.md`](../../AGENTS.md)。
