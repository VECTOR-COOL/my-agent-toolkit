# 計畫先行規則

要改多個檔、跨模組、平行派工、派 session 或 subagent 前讀。目的：問題在計畫階段一次問完，核准後照計畫做完，執行中不一直打斷使用者。依據 Claude Code 官方最佳做法（見文末參考）。

```mermaid
graph TD
  A[收到任務] --> B[讀要改的程式]
  B --> C[列決策點 一次訪談]
  C --> D[寫計畫]
  D --> E[my-plan-review]
  E --> F{待決定清空?}
  F -->|否| C
  F -->|是| G[照計畫執行 只在四種情況停]
  G --> H[驗證 推分支 開 PR]
```

## 何時要計畫

- 一兩個檔、做法明顯的小改動直接做，不寫計畫。
- 改多個檔、跨模組、要平行分批、或要跑多輪測試的任務，先寫計畫。

## 先讀程式再寫計畫

- 打開計畫會動到的檔案、元件與測試。「放哪一層、沿用哪個寫法、要不要改名」這類實作選擇在這時決定，寫進計畫。
- 計畫裡沒有「到時再看」「執行時再決定」的步驟。

## 訪談

- 需求不清時用選擇題一次問完，每題附建議選項與理由；問到能寫出完成定義為止。有提問卡片工具就用卡片。
- 一批問完，不逐題來回；答案寫進計畫。

## 計畫內容

放 `docs/plans/YYYY-MM-DD-<主題>.md`（照 `my-docs`）或對話中的計畫。標準：沒看過對話的人照計畫就能做完。

| 區塊 | 內容 |
|------|------|
| 目標 | 一句話 |
| 改哪些檔 | 路徑與順序 |
| 完成定義 | 可驗證的結束狀態；預設含「推分支、開 PR、PR 附驗證輸出」 |
| 驗證指令 | 開發中跑的相關測試、收尾跑的完整檢查與 E2E，寫實際指令 |
| 判斷原則 | 執行中遇到小選擇怎麼選，例：沿用相鄰檔案的寫法、兩者都可回改時選改動小的 |
| 平行分工 | 有平行時：每批的分支與負責的檔案 |
| 待決定 | 只有使用者能決定的事；**清空才開工** |

## 執行中什麼時候停

核准後照計畫做完，計畫內的事不再問。只在四種情況停下問：

1. **改對外行為**：API、畫面、資料格式、對外訊息和計畫寫的不同。
2. **資料不可逆**：刪除、遷移、覆寫既有資料或檔案。
3. **超出範圍**：要動計畫外的檔案或功能。
4. **證據矛盾**：測試、規格、程式說法對不上，判斷不出哪個對。

其餘照判斷原則選一個，把選擇與理由寫在 commit 或 PR 說明。`rules/git.md` 的「照樣停下」與全域安全規則照舊。

Claude Code：寫計畫用 plan mode（`Shift+Tab` 或 `/plan`），核准時選「Yes, and use auto mode」。auto mode 本身會減少中途詢問，但規則或 skill 明確要求詢問時仍會問，所以停下條件只寫上面四種。

## 平行

- 每批一個分支（或 worktree），**依檔案切**：同一個檔只歸一批，不依「前端／後端」這類層切。
- 派雲端前，本機改動先 commit 並推，雲端只拿得到遠端分支。本機有未推送的改動時，雲端只派不改同份程式的事（盤點、清單、調查）。
- 每批的完成定義相同：推分支、開 PR、附驗證輸出。

## 測試節奏

開發中只跑和改動相關的測試；完整檢查與 E2E 收尾跑一次。細節見 `rules/wrap-up.md`。

## 參考

- [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices)：先訪談寫規格、給可回報通過或失敗的檢查、硬規則放設定
- [Choose a permission mode](https://code.claude.com/docs/en/permission-modes)：plan mode 核准選項、auto mode 與詢問
- [Use Claude Code in the cloud](https://code.claude.com/docs/en/claude-code-on-the-web.md)：雲端 clone 遠端分支，本機 commit 先推
- [Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)：進度檔、一次一個功能
