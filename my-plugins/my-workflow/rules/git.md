# Git 規則

做 commit、push、branch、merge、rebase、release、tag 前讀。

- 禁止 force push 到 `main`／`master`、`develop`、`release/*`；保護分支不重寫歷史（rebase、amend 已推送的 commit、`reset --hard`）。
- 不提交 secrets（`.env`、密碼、API key、token、私鑰）。
- 合併衝突：兩邊改動各自獨立、可並存，自己解並跑測試確認；**解不掉就停下**（照全域規則通知協調者），不硬合併，不用 force 或自動覆蓋。
- 合併進 `main`／`master`、`develop` 用 `--no-ff`。
- 發版（release、tag、版本）前先讀專案發版流程並逐步核對。
- 雲端 agent session 相關（建立環境、開／續／查／停對話）載 `my-cloud-agent`。
- 動手前先 `git pull`：專案常有多個 session 同時在改。本地有未提交改動就先 stash 再拉；撞到衝突照上一條處理。
- commit 前看 `git status`，只加自己改的檔；不帶別的 session 或未追蹤的檔，也不用 `git add .`。
- 改 plugin 內容先跑 `check-release.mjs`，通過才 commit；發布才升版，未發布的版本內直接累積。
- commit 用 Conventional Commits：`type(scope): subject`，type 為 `feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`build`、`ci`、`chore`、`revert`；祈使句、不超過 50 字元、不加句號；內文說 what 與 why；破壞性變更加 `!` 或 `BREAKING CHANGE:`。

## 分支與同步

- **開工**：先 `git fetch`，從最新的 `develop`（專案另有規定以規定為準）開工作分支 `claude/<topic>`；開工第一句先報目前分支，不是該用的就切回正確的。
- **同步**：開工前和 push 前都先拉最新（`git pull --rebase`，只重排自己未推送的 commit）。
- **一次一邊**：同一分支一次只在一邊改。本機和雲端換手前，先 commit 並 push（`rules/progress.md`、`rules/dual-session.md`）。
- **合併進 `develop`**：子 session 預設推分支、開 draft PR 並回報（專案另有規定照專案），不自己合併；主 session 驗收後合進 `develop`（`--no-ff`；專案沒有 `develop` 才是 `main`，仍照下面 `main` 那條）並刪工作分支（遠端與本機）。只有一個 session 時它就是主 session。
- **開 PR 與合併都不問**（2026-12-21）：開 PR、合併進 `develop`（或專案的日常開發分支）都不問 Ann；做完就開 PR（專案規定不開的照專案），該跑的檢查全過、審查（`my-review`）沒有「必須修改」、沒有衝突就直接合併、刪分支，最後回報結果，結尾不問「要合併嗎」。Ann 同意的 PR（按卡片或原話）審查過就自動合併進 `develop`，不再問她（2026-12-14 原話：「我同意的 PR 審查過了就自動合併」）。檢查沒過、有必修問題或超出她交代的範圍才停下問。
- **合併後刪遠端分支**：工作分支合進 `develop` 後就刪掉遠端分支。雲端 session 刪分支被 403 擋時，改用 Composio GitHub（`GITHUB_DELETE_A_REFERENCE`）刪；刪前先用 compare（`develop...分支`）確認 `ahead_by=0`，不是 0 就不刪、回報協調者（2026-12-14，Ann 按卡同意）。
- **彙整**列出未合併的分支：`git branch -r --no-merged origin/develop`。
- **`main` 由 Ann 決定**：session 不自行合併、不推 `main`，除非 Ann 明說（「發版」「release」即明說，見下節）。

## 發版

Ann 說「發版」或「release」＝把 `develop` 合進 `main`（`--no-ff`）再發版（版號、tag、release），**一次做完，不只打 tag**；這句話本身就是合併 `main` 的授權（2026-12-12）。

- 照專案發版流程逐步做（my-workflow：`docs/RELEASE.md`、`my-plugin-release`）；專案有 tag、release 步驟就一併做。
- **雲端測試、本機核對後上架**（2026-12-21，Ann：「雲端測本地驗證發版」）：有雲端環境的專案，發版前的完整測試在雲端跑，通過後把測過的成品（安裝檔與測試證據）傳回；本機核對 commit、版本與檔案雜湊都相符，才上架**同一份**成品，不重跑測試、不重新打包，核對不符就停。沒有雲端環境，或成品只能在本機產生時，才在本機測。上架仍要 Ann 當次同意（她說「發版」即是）。
- **沒說發版就同一版**：Ann 沒說「發版」「release」，新工作都繼續累積在目前開發中的同一版（`develop`），不自行升版號、不開 `release/*` 分支、不打 tag（2026-12-14）。my-workflow 自身的改動合進 `develop` 後不主動問要不要發版，由每週一工作流週報（Duet 排程）問一次；Ann 主動說「發版」照舊立刻發（2026-12-14）。
- `develop` 上有不想發的變更，先在發版前說明、由 Ann 決定。
- 做完核對遠端 `main` 已是新版、沒有未推送改動，再回報。

## 不問就做

使用者授權（2026-12-11；2026-12-12 補充）：commit、push、審查後合併、任務分支併回主線直接做，不停下來問。上面的安全規則照舊。

- **commit**：**每次修改後自動 commit**，不等整批做完，本機與雲端都一樣。commit 前跑機敏與暫存檢查，比照 `my-commit-all-and-push` 步驟 1（只帶自己的檔；`.env`、金鑰、token、私鑰、`scripts/tmp/`、`.log` 不提交；發現機敏資訊就中止並通知）。專案有檢查腳本（如 `check-release.mjs`）要先過。
- **push**：commit 後直接 push **工作分支**，**不推 `main`**；被拒（遠端有新 commit）就 `git pull --rebase` 再推。
- **PR 與合併**：照「分支與同步」。
- **照樣停下**：合併衝突解不掉、審查有「必須修改」、測試失敗、要 force push 或改寫已推送歷史、發現機敏資訊、合併 `main` 對外發布（使用者明說才做；說「發版」「release」即是）。停下時照全域規則通知協調者。
