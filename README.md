# My Agent Toolkit

**版本：`v1.28.0`**

> VECTOR LTD 可攜式 Agent Skills 套件庫

[![GitHub](https://img.shields.io/badge/GitHub-VECTOR--COOL-blue)](https://github.com/VECTOR-COOL/my-agent-toolkit)
[![Website](https://img.shields.io/badge/Website-vector.cool-blue)](https://vector.cool)

## 簡介

集中管理供 AI 助理使用的 **Agent Skills**。各技能以 `SKILL.md` 為入口，搭配 `references/`、`examples/`、`scripts/` 或 `agents/` 等輔助資料。第三方可攜技能與組織自建技能分開存放。

各 plugin 獨立管理執行環境與套件，根目錄只維護索引和 marketplace 定義。

## 連接器

[my-wordpress-connector](./my-plugins/my-wordpress-connector/README.md) 透過 [OpenAPI 3.1](./my-plugins/my-wordpress-connector/openapi.json) 直接呼叫 WordPress，無須架設 MCP Server。填入網站網址、帳號和應用程式密碼（可含空格），即可驗證身分、搜尋和讀取已發布的文章與頁面。支援匯入 OpenAPI 的 Agent 可參考安裝說明，MCP 為選配。

## 設計研究

[my-design](./my-plugins/my-design/README.md) 做設計前先參考案例（自己的 Pinterest 看板、Unsplash）並拆解設計元素，再找免費現成素材；只用免費來源。`my-workflow` 遇到設計需求會提示引用它。

## 小編

[my-editor](./my-plugins/my-editor/README.md) 以公司自己的寫作習慣寫社群貼文與部落格文章草稿，只產草稿、不發佈；`my-editor-voice` 依 vector.cool 已發布文章歸納文風，`my-editor-humanize` 把社群貼文寫成去 AI 味的隨手札記口吻。需求與範圍見 plugin 內 PRD（草案）。

## 技能目錄

| 類型 | 路徑 | 說明 |
|------|------|------|
| 第三方 skills | [`skills/README.md`](./skills/README.md) | 依 design、React、mobile、browser、Cloudflare、workflow、GitHub、security、WordPress 分類的 27 個可攜 skills。 |
| 自建 skills | [`my-skills/`](./my-skills/) | 每個都是獨立 skill，分類目錄區隔類型、功能、平台：前端、WordPress、Claude（[`claude/`](./my-skills/claude/)）等。開發準則見 [`my-skills/AGENTS.md`](./my-skills/AGENTS.md)。常用工作流以 [`my-plugins/my-workflow`](./my-plugins/my-workflow/README.md) 為準。 |

### 自建 Workflow Skills

以 [`my-plugins/my-workflow`](./my-plugins/my-workflow/) 為準。新的 workflow skill 放 `my-plugins/my-workflow/skills/`。

`my-plugins/my-workflow` 是跨平台 plugin（Claude、Codex、Gemini；含常駐 rules 與 Composio MCP），marketplace 在 `.claude-plugin/` 與 `.agents/plugins/`，Gemini 的 extension 定義在 plugin 內。安裝與更新見 [`my-plugins/my-workflow/README.md`](./my-plugins/my-workflow/README.md)。

| 技能 | 說明 | 納入版本 |
|------|------|----------|
| [`my-workflow`](./my-plugins/my-workflow/skills/my-workflow/SKILL.md) | 工作習慣入口：按需載入、記憶、Git 界線。 | v1.2.0 |
| [`my-plugin-install`](./my-plugins/my-workflow/skills/my-plugin-install/SKILL.md) | 依平台安裝與更新 my-workflow plugin（Claude Code、網頁與 Cowork、雲端 session、Codex）。 | v1.12.1 |
| [`my-create-PRD`](./my-plugins/my-workflow/skills/my-create-prd/SKILL.md) | 透過主動多輪需求訪談，建立足以讓所有 Agent 理解、實作與驗收的繁體中文 PRD。 | v1.2.0 |
| [`my notion`](./my-plugins/my-workflow/skills/my-notion/SKILL.md) | 在 Codex 與 ChatGPT Web 操作 Notion，設計、建立、查詢與維護適合人機協作及 RAG 擷取的資料結構。 | v1.2.0 |
| [`my-memory`](./my-plugins/my-workflow/skills/my-memory/SKILL.md) | 分流使用 Agent 記憶庫、Notion Memory 與 Mem0 讀寫外部記憶。 | v1.2.0 |
| [`my-review`](./my-plugins/my-workflow/skills/my-review/SKILL.md) | 以專案／架構視角審查程式碼變更，拉回目標並收尾更新文件。 | v1.2.0 |
| [`my-plan-review`](./my-plugins/my-workflow/skills/my-plan-review/SKILL.md) | 審查計畫的矛盾、安全規則與慣例，直接更正，有疑問先問使用者。 | v1.17.0 |
| [`my-testing`](./my-plugins/my-workflow/skills/my-testing/SKILL.md) | 建立 TDD 四層測試體系（單元、煙測、整合、E2E）、測試 SPEC 與 Agent 測試規則。 | v1.17.0 |
| [`my-codebase-clear`](./my-plugins/my-workflow/skills/my-codebase-clear/SKILL.md) | 掃描可清理檔案、review candidates，經同意後安全刪除並收尾。 | v1.2.0 |
| [`my-codebase-init`](./my-plugins/my-workflow/skills/my-codebase-init/SKILL.md) | 從 project-templates 初始化專案並建立 VECTOR-COOL 私有 repo。 | v1.2.0 |
| [`my-commit-all-and-push`](./my-plugins/my-workflow/skills/my-commit-all-and-push/SKILL.md) | 全部 commit 並 push，說明用繁體中文。 | v1.2.0 |
| [`my-cloud-agent`](./my-plugins/my-workflow/skills/my-cloud-agent/SKILL.md) | 開、續、查、停雲端 agent session，派任務並驗收（Claude 支援工具與 CLI）。 | v1.2.0 |
| [`my-release-packaging`](./my-plugins/my-workflow/skills/my-release-packaging/SKILL.md) | 建立正式發佈包與增量更新檔（--since）的 export-ignore 規則、打包腳本與規格書，審核機敏檔洩漏（檔名＋內容）。 | v1.16.0 |
| [`my-docs`](./my-plugins/my-workflow/skills/my-docs/SKILL.md) | 建立精簡技術文件並確保 AGENTS.md／README 齊備。 | v1.2.0 |
| [`my-subagent`](./my-plugins/my-workflow/skills/my-subagent/SKILL.md) | 主線調度平行 subagent：指定模型與思考程度、驗收、完成後關閉。 | v1.2.0 |
| [`my-image-generation`](./my-plugins/my-workflow/skills/my-image-generation/SKILL.md) | 補 Claude 不能產圖的缺口：訪談需求、依用途模板寫 prompt，優先用 Codex CLI 生圖，失敗改用 Antigravity CLI（agy），或用 ChatGPT／Gemini 網頁，驗收存檔；一律由 Ann 本地 session 跑 Codex，雲端不裝；支援批次與整篇文章配圖。 | v1.22.3 |

不在 my-workflow 包裡：

| 技能 | 說明 | 納入版本 |
|------|------|----------|
| [`my-agent-plugin-creator`](./my-skills/workflow/my-agent-plugin-creator/SKILL.md) | 依開放標準建立、遷移或驗證可攜 Agent Plugin。 | v1.1.0 |
| [`my-memory-consolidate`](./my-skills/memory/my-memory-consolidate/SKILL.md) | 排程整理 Mem0：有界掃描、去重合併、升中期、刪除低權重且存放滿 30 天的筆，升長期只列建議。給排程 agent 用，與 my-memory 搭配但不依賴它。 | 未發布 |
| [`my-clean-windows-storage`](./my-skills/workflow/my-clean-windows-storage/SKILL.md) | 唯讀盤點 Windows 快取與 Docker 新舊磁碟，核對專案及備份，分批授權清理並逐槽實測。 | v1.1.0 |
| [`my-folder-organize`](./my-skills/workflow/my-folder-organize/SKILL.md) | 唯讀盤點本機目錄並依內容建議整理方法（PARA、Johnny.Decimal、依案別、依日期、收件匣分流），照片可依 EXIF／檔名日期歸檔。辨識多版本，支援 SHA-256 批次去重、預演、隔離、紀錄還原與維護索引。 | v1.22.7 |

## 安裝

以下是 my-workflow 的安裝方式。WordPress 請依[獨立連接器說明](./my-plugins/my-wordpress-connector/README.md)設定。

一份內容（`my-plugins/my-workflow`），各平台只多一份定義檔指到它。**規則不靠本機腳本**，網頁與雲端版也能用：入口 skill 自帶全域規則，有 hook 的平台開對話注入，沒有 hook 的平台載入 skill 時自己讀。

| 平台 | 安裝 | 更新 |
|------|------|------|
| Claude Code／Desktop／IDE | `/plugin marketplace add https://github.com/VECTOR-COOL/my-agent-toolkit` → `/plugin install my-workflow@my-agent-toolkit` | `/plugin` 開 auto-update |
| claude.ai 網頁／Desktop 聊天／Cowork／雲端 session | [Customize > Plugins](https://claude.ai/customize/plugins) → Add marketplace → 輸入 `VECTOR-COOL/my-agent-toolkit` → Add `my-workflow` | 開 **Sync automatically** |
| Codex | `.codex/config.toml` 啟用 `my-workflow@my-agent-toolkit`（**未驗證**） | 更新 repo 後重新啟用 |
| Gemini CLI | clone 後 `gemini extensions install ./my-plugins/my-workflow`（**未驗證**） | `git pull` 後重裝 |
| ChatGPT 網頁／桌面版（個人帳號） | 網頁版用發版產出的 ZIP 安裝，會同步到桌面版；桌面版的「新增外掛市集」只裝本機，不會到網頁版 | **不會自動更新**，每次發版重傳 ZIP |
| Gemini 網頁 | 貼 [`global.md`](./my-plugins/my-workflow/skills/my-workflow/references/global.md) 到 Gem，上傳需要的 skill（**未驗證**） | 重貼、重傳 |

來源為私有 repo `main` 分支，需先能讀取（本機 `gh auth login`／SSH key；網頁版連結 GitHub 並授權 Claude GitHub App）。`.claude-plugin/plugin.json` 不寫 `version`，Claude 以 commit 當版本，`main` 更新就會被偵測。完整步驟與排除見 [`my-plugins/my-workflow/README.md`](./my-plugins/my-workflow/README.md)，也可對 agent 說「安裝 my-workflow」。

## 快速開始

1. 複製或 submodule 本 repo 至工作區。常用工作流見 [`my-plugins/my-workflow/README.md`](./my-plugins/my-workflow/README.md)。
2. 依任務載入對應技能的 `SKILL.md`。
3. 只讀取當前任務需要的 `references/`、`examples/` 或 `scripts/`，避免一次載入整個技能庫。
4. 在目標產品 repo 執行技能內的 scripts；本 repo 根目錄不提供統一執行環境。

## 分支策略

- **`main`**：穩定線
- **`develop`**：日常開發與整合

## 授權

內部使用；細節依組織政策為準。
