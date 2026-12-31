# 驗收收尾規則

任務完成或審查通過、準備交付前讀。

交付的是產品，不是 demo；不接受「先這樣，之後再改」。

- **文件對齊**：把變更同步到 SPEC、`docs/`、DB／API Schema、`AGENTS.md`、rules 或相關 skill，避免與程式碼飄移。
- **測試**：功能變更要有自動化測試，未經驗證不算完成；補齊對應測試。開發中只跑和改動相關的測試；收尾時完整的單元與整合測試跑一次，不推測。完整測試由實作的 session 跑，主 session 驗收只跑受影響的（`rules/acceptance.md`）。E2E 預設不跑，計畫的驗證指令或使用者有寫才在收尾跑並通過；正式發佈關卡要跑 E2E 先取得使用者明確同意。失敗就修，修完重跑失敗項與相關測試，全綠才交付；不在每次小改後重跑整套。交付附實際指令與輸出重點。檢查由 session 自己跑，不依賴 GitHub Actions（雲端做法見 `rules/claude-cloud.md`）。
- **清理**：清除暫存測試檔、日誌、臨時腳本，並確認沒有遺留 TODO、FIXME、除錯用 console／print 或半成品。
- **合併與回報**：測試與 AI 審查（`my-review`）都過，主 session 驗收後合併回 `develop` 並刪工作分支（子 session 只推分支、開 draft PR 與回報，`rules/git.md`）；更新進度檔（`rules/progress.md`）；結束回報分「代決」「待 Ann 決定」兩段並列未合併分支。`main` 由 Ann 決定。
