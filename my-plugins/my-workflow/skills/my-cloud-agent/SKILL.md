---
name: my-cloud-agent
description: 開、續、查、停雲端或遠端 coding agent session，派任務給它、追蹤進度、驗收並交付；也處理雲端環境與冷啟動。依目前環境自動選做法：有 session 控制工具（如 Claude 的 claude-code-remote MCP）就用工具，只有終端機就用 CLI（如 claude --cloud），其他平台照其官方文件。用於雲端 agent、開雲端、派到雲端做、背景 session、冷啟動、雲端環境時。
---

# my-cloud-agent — 雲端 agent 操作

要派子代理還是開子 session，先照 [`rules/dual-session.md`](../../rules/dual-session.md)「先選子代理，需要才開子 session」。

把工作交給另一個在雲端跑的 agent session，並由目前這個對話（**主線**）負責派發、追蹤、驗收。方法通用；各平台的具體工具與指令放在 `references/`，只讀當前平台那一份。

```mermaid
graph TD
  A[收到任務] --> B{目前環境有什麼}
  B -->|session 控制工具| T[用工具開續查停]
  B -->|只有終端機| C[用該平台 CLI]
  B -->|都沒有| N[說明沒有，請使用者到網頁操作]
  T --> D[寫派發單並開 session]
  C --> D
  D --> E[追蹤狀態]
  E --> F{主線驗收}
  F -->|不合格| G[追加指示]
  G --> E
  F -->|合格| H[交付並收尾]
```

## 選做法

先看自己手上有什麼，不要掃系統猜：

| 環境 | 做法 | 參考 |
|------|------|------|
| Claude，且有 `create_session`、`send_message` 等工具（雲端 session、部分 Desktop） | 用工具 | [claude.md](references/claude.md)「工具」 |
| Claude，只有終端機 | `claude --cloud` 等 CLI | [claude.md](references/claude.md)「CLI」 |
| 其他平台 | 照該平台官方文件 | 沒查證過的指令不要寫、不要猜 |
| 都沒有 | 說明沒有可用的方式，請使用者在網頁操作 | |

## 派發單

雲端 agent 看不到這段對話，派發內容就是它知道的全部。照這個格式寫：

```text
目標：一句話
背景：需要知道的事實、檔案路徑、使用者偏好（只給需要的）
範圍：可以動的與不可以動的
完成標準：怎樣算做完
驗證：它自己要跑的指令或檢查
判斷原則：小選擇怎麼選（照計畫的判斷原則）
分支與進度：工作分支名、進度檔路徑（rules/progress.md）
停下條件：只在 rules/planning.md「執行中什麼時候停」列的情況停；停下時通知協調者（開它的主 session；沒有才是 Duet 頻道名）
交付：commit 並 push 到哪個分支；是否開 PR
回報：改了哪些檔、驗證結果、沒做成的事
```

寫不出完成標準，代表任務還沒拆清楚。

## 追蹤與驗收

- 開完把 session 連結或 id 給使用者。
- 完成的 session 不一定會主動回報；用該平台查狀態的方式確認，不要假設已完成。
- 不信「完成」兩個字：看實際提交或變更，對照完成標準。測試照 [`rules/acceptance.md`](../../rules/acceptance.md)：雲端交回前跑完整測試並回報數字，主線只跑受影響的。
- 不合格就寫出具體哪裡要改。能對**同一個** session 再送訊息就續派，不能才開新的；方向全錯也開新的。同一項最多追加 2 次，仍不行就主線接手；主線也決定不了就照全域規則通知協調者。
- 不要用 `sleep` 或緊密迴圈輪詢；查一次狀態，還沒好就告訴使用者。

## 交付

- 開工從最新的 `develop`（專案另有規定以規定為準）開工作分支；熱修復用使用者指定的分支。子 session 只推分支與回報；測試與審查都過，主 session 驗收後合併回 `develop` 並刪分支，`main` 由 Ann 決定（`rules/git.md`）。
- 預設推分支並開 draft PR，PR 說明附驗證指令與輸出；專案另有規定照專案，計畫或使用者說不開才不開。
- 派發前主線本機的改動先推；本機有未推送的改動時，只派不改同份程式的任務。
- 禁止 force push 到 `main`、`develop`、`release/*`。不提交 secrets。
- 雲端檢查不用 GitHub Actions：環境準備腳本加 session 自跑檢查，另開 session 做 AI 審查，沒過退回原 session 修（不能續派才另開；Claude 雲端細節見 `rules/claude-cloud.md`）。
- 不確定是不是雲端就當本地，commit 與 push 照 `rules/git.md`。

## 雲端環境與冷啟動

1. 檢查或對齊環境設定（網路、環境變數、setup script），盡量腳本化。
2. 開 session 時要它先啟動專案服務、跑測試；失敗就回到第 1 步。
3. 缺環境變數：說明 key 與要放在哪裡。機密放平台的 secrets 機制，不放一般環境變數。
4. 冷啟動成功後依上面的方式交付。

## 不要做

- 不要編造某平台的指令或 API；沒有就說沒有。
- 不要把 token、金鑰寫進派發單、文件或回報。
- 不要把沒做完說成完成。
- 沒經使用者同意，不要封存、刪除或中斷別人的 session。
