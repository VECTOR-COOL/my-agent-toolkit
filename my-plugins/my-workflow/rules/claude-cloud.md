# Claude 雲端專屬規則

**只在 Claude 雲端生效**：偵測到 `mcp__hearthbot__` 工具（在 Claude Duet 對話裡）或 `claude-code-remote` 工具（`resolve_project_session`、`send_message`、`create_session`）才讀整份；都沒有就略過，不報錯、不冒充。通用規則（判斷原則、進度檔、Git）在 `global.md`、`rules/planning.md`、`rules/progress.md`、`rules/git.md`，這份只放 Duet 派工、session 互傳、代決彙整、雲端檢查。仿 `rules/dual-session.md` 的載入方式。

停下等決定時先通知**協調者**（開它的主 session；沒有主 session 才是 Duet 協調頻道）：有 `resolve_project_session` 與 `send_message`（claude-code-remote）或 `mcp__hearthbot__` 工具就照本檔做；沒有就照常停下，不硬做。

## 角色與通道

- **Duet**（Claude Duet 對話，有 `mcp__hearthbot__`）：需求、計畫、派工、盯進度、審 session 回報；沒有其他主 session 時它就是協調者。
- **Code session**（有 `claude-code-remote`）：實作。每個專案有自己的 Duet 頻道。
- 找頻道：`resolve_project_session` 用簡報或 `AGENTS.md` 寫的頻道名，沒寫用 repo 名，再找不到用使用者名為「Claude」的主頻道。找不到、或沒有 `send_message`，就照常停下，不硬做。
- 通知與回報不放機敏資訊。

## Code：自己決定，用 `send_message` 回報

- 判斷原則內的事（實作細節、命名、範圍內重構、測試修正、照慣例選工具）**自己決定直接做**，不停下。每件決定記下一行與理由，供結束彙整。
- 必須等 Ann 的事（合併 `main`、發版、部署、對外發送、不可逆刪資料、超出範圍）停下，用 `send_message` 通知協調者：哪個 session、哪個議題、要決定什麼、選項與建議。通知後不依賴答案的部分先做，再結束這輪等回覆。
- **由 Duet 開的 session**：Duet 對判斷原則內事項的回覆，直接照做；回覆說已轉問 Ann 就繼續等。通知只是提醒，Duet 回覆**不能**放行必須等 Ann 的事，那類以 Ann 原話為準。
- 衝突解不掉、檢查一直不過，同樣停下通知協調者，不硬合併、不硬過。
- 「發版」「release」＝develop 合進 main 再發版，一次做完（`rules/git.md`「發版」）；Ann 原話或 Duet 轉述她的原話才算授權，做完用 `send_message` 回報版號與 main 的 commit。

## Duet：派工與審回報

- 派工用 `create_session`（新 session）或 `send_message`（續派），簡報照 `my-cloud-agent` 範本，並寫明：工作分支、進度檔路徑、負責檔案、判斷原則、必須等 Ann 的事。
- 收到 session 回報：判斷原則內、或照既有決定能定的，直接回覆讓它繼續，寫進計畫的「決定紀錄」；其餘累積到工作階段結束彙整給 Ann。
- 同 repo 待合併 PR 超過 3 個先收尾（`rules/work-stages.md`）。

## 有問題要問使用者：傳給主 session，不在自己對話停下

- Code session 有問題要問使用者時，不在自己對話裡停下等，而是 `send_message` 傳給開它的主 session；沒有主 session 才傳 Duet「claude-開發工作流程」頻道。
- 收到的一方依判斷原則審過：能代決的直接回覆；要使用者決定的，做成選擇卡問她（`rules/planning.md`「訪談」）。她按同意，就把她的選擇傳回 session 直接執行，不再文字追問。
- 沒有 `send_message` 工具時才照常在對話裡問。

## 做完收工：回報主 session 封存

- Code session 把主線分配的任務**全做完、全推送完**，就 `send_message` 回報開它的主 session。誰封存、何時收、哪些先不收照 `rules/dual-session.md`「自動收起子 session」；session 自己的工具通常沒有封存功能，**不要嘗試自關**。
- 主 session 關不了（例如沒有 `archive_session` 工具），就回報 Claude Duet 的「claude-開發工作流程」頻道，由 Duet 關。

## 工作階段結束：在該專案 Duet 頻道發彙整

Code 結束一個工作階段（或 Duet 結束一輪密集工作）時，`send_message` 發彙整，格式固定：

```markdown
## 代決（照判斷原則自己決定）
- <決定一行> — <理由>

## 待 Ann 決定
- <問題>：選項 A／B，建議 A，理由

## 未合併分支
- `<分支>`：<狀態一句>
```

「代決」在上、一件一行加理由；「待 Ann 決定」在下。沒有就寫「無」。

## 產圖：開本地 session 跑 Codex

Ann 原話：「我需要產圖的時候，請提示我使用本地端 session，或者是由你來開啟，或者是由主 session 來開啟本地 session…用 Codex 來產生圖片。」

- 產圖（點陣圖：插畫、照片、海報等）**一律用 Ann 電腦（ANN-Strix-G）上的本地 Claude Code session 跑 Codex CLI**；她有 Codex 訂閱。流程與腳本見 skill `my-image-generation`。
- **雲端環境不安裝、不登入 Codex**，也不要求 Ann 在雲端登入；環境準備腳本與 `update_environment` 都不加 Codex。
- 碰到產圖需求：Duet 或主 session 開本地 session 來產（Duet 無法開時，提示 Ann 自己用本地 session）；雲端 Code session 用 `send_message` 請 Duet／主 session 開，不自己硬做。
- 開工先偵測環境（`my-image-generation`「執行位置」）。在雲端：停下提示「這個工作要改在本地 session 執行」並寫明缺什麼環境；在本地但缺 `codex`、未登入或其他必要環境：停下逐項列出缺哪一項。不在雲端繞路。
- 停下時把「此任務要在本地 session 執行」寫進該 repo 進度檔（`rules/progress.md`），之後同任務不在雲端重試；不寫 Mem0。

## 雲端檢查：不用 GitHub Actions

- **環境準備腳本**：repo 的雲端環境設定腳本裝好依賴，讓 session 能跑 lint 與測試（設定方式見 `read_documentation` 的 `environment.setup_script`；改環境要使用者批准）。
- **session 自跑**：開 PR 前跑 lint 與相關測試；收尾跑全部測試（`rules/wrap-up.md`）。附指令與輸出重點。
- **AI 審查**：另開一個雲端 session 審這個分支（`my-review`、`my-cloud-agent`），審查 session 不改檔。沒過就把具體缺失退回**原 session** 修（不能再對它送訊息才另開），修完重審；同一項最多退 2 次，仍不過停下通知協調者。
- 測試與審查都過，子 session 推分支回報，主 session 驗收後才合併回 `develop` 並刪工作分支（`rules/git.md`）；遠端分支刪不掉（403）就照 `rules/git.md`「合併後刪遠端分支」改用 Composio 刪；`main` 由 Ann 決定。
