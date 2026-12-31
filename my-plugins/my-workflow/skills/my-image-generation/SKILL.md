---
name: my-image-generation
description: 補上 Claude 無法直接產生點陣圖的缺口：先訪談釐清圖片需求，整理成生圖 prompt，再優先交給本機 Codex CLI 生成，失敗才改用 Antigravity CLI（agy），或以瀏覽器操作使用者已登入的 ChatGPT、Gemini、Google AI Studio 網頁生成，最後驗收並存檔。使用者說「幫我生一張圖」「做插畫／海報／封面／產品照／頭像／橫幅」「用 Codex／Antigravity／agy／ChatGPT／Gemini／Nano Banana 生圖」「圖片 prompt」「AI 繪圖」，「批次生圖」「幫這篇文章配圖」「一組風格一致的圖」，或任務需要照片風格、插畫等點陣圖時，都要載入本 skill，即使使用者沒說「生圖」兩字。圖表、流程圖、簡單圖示與 SVG 由 Claude 直接畫，不必走本 skill 的外部途徑。
---

# 圖片生成（補 Claude 不能產圖的那一塊）

Claude 能寫 SVG、HTML、程式繪圖，但不能直接產生照片風格或插畫類的點陣圖。這個 skill 的分工是：**Claude 負責弄懂需求、寫好 prompt、選途徑、驗收；實際算圖交給外部生圖服務。**

```mermaid
graph TD
  A[收到圖片需求] --> B{Claude 自己畫得出來?}
  B -->|圖表/流程圖/圖示/SVG| C[Claude 直接畫，結束]
  B -->|插畫/照片/海報等點陣圖| D[1 訪談需求]
  D --> E[2 整理需求摘要，使用者確認]
  E --> F[3 寫 prompt，使用者確認]
  F --> G[4 偵測並選途徑]
  G --> H[5 生成]
  H --> I[6 Claude 看圖驗收]
  I -->|不符| F
  I -->|符合| J[7 存檔與 prompt 紀錄]
```

**一次要多張圖**（一篇文章的配圖、系列圖、多方案）：流程一樣，但改讀 [`references/batch-and-article.md`](references/batch-and-article.md)，用分鏡表取代第 2、3 步的單張確認，第 5 步用批次腳本。

## 執行位置：一律 Ann 電腦的本地 session（Codex 訂閱）

點陣圖一律由 **Ann 電腦（ANN-Strix-G）上的本地 Claude Code session** 跑 Codex CLI 產生（她有 Codex 訂閱）。雲端環境不安裝、不登入 Codex，也不要求 Ann 在雲端登入，環境準備腳本與 `update_environment` 都不加 Codex，也不改走雲端網頁途徑冒充。Ann 原話：「我需要產圖的時候，請提示我使用本地端 session，或者是由你來開啟，或者是由主 session 來開啟本地 session…用 Codex 來產生圖片。」

- 在雲端 session、Duet 或主 session 碰到產圖需求：先提示 Ann 改用本地 session，或由 Duet／主 session 開本地 session 來產（Duet 無法開時，提示 Ann 自己用本地 session），再照下面流程做；雲端 Code session 用 `send_message` 請 Duet／主 session 開，不自己硬做。
- 開工第一步先檢查環境：是否在 Ann 電腦（ANN-Strix-G，非雲端）、`codex` 已安裝並登入（`node scripts/generate-image.mjs --check`）。
- **不在本地（雲端）**：停下，提示「這個工作要改在本地 session 執行」，並寫明缺什麼環境（例：雲端沒有 Codex 訂閱登入）。
- **在本地但缺環境**：停下，逐項列出缺哪一項（`codex` 未安裝、未登入、版本太舊、`image_generation` 未開等）。
- 以上兩種停下後，把「此任務要在本地 session 執行」寫進該 repo 的進度檔（`rules/progress.md`），之後同一任務不在雲端重試；不寫 Mem0。
- 都符合：照流程直接做。沒有本地 session 可開時，停下回報、等 Ann 決定，不在雲端裝 Codex、不要求登入。

## 0. 先判斷要不要外部生圖

| 需求 | 做法 |
|------|------|
| 流程圖、架構圖、圖表、資料視覺化、簡單 icon、文字排版為主的圖 | Claude 直接用 SVG／mermaid／程式畫，品質與可編輯性都比 AI 生圖好 |
| 插畫、照片風、產品情境照、海報主視覺、角色、背景、材質 | 走本 skill 的外部生圖流程 |
| 修改既有圖片（換背景、改風格、延伸） | 走外部流程，並把原圖當參考圖附上（見各途徑檔） |

拿不準就問使用者一句，不要猜。

## 1. 訪談需求

讀 [`references/brief-questions.md`](references/brief-questions.md)，依問題清單問。

- 先從使用者原話與對話中**萃取已知答案**，只問缺的，不要把整份清單丟給使用者。
- 一次只問一個決定，用選項題、建議放第一，先問影響最大的（用途、主體、風格、尺寸）。
- 使用者說「隨便」「你決定」時，給一個具體預設並講出來，讓他能改，不要默默假設。
- 必要欄位（用途、主體、風格、比例）都有答案才往下。

## 2. 需求摘要

用 [`references/brief-questions.md`](references/brief-questions.md) 末尾的「需求摘要」格式整理，給使用者確認。這一步防止「生了才發現理解錯」，生圖要耗額度與時間，值得多確認一次。

## 3. 推理細節、填規格檔

單張圖**一律用規格檔**：複製 [`templates/image-spec.example.md`](templates/image-spec.example.md)，改名 `<輸出檔名主體>.spec.md`，依序填「設定 → 理解與推理 → Prompt 欄位」。這一步是 agent 的工作：不是把使用者原話翻成英文，而是先推理出畫面每個要決定的細節，再寫成具體可畫的描述。

- 先讀 [`references/prompt-writing.md`](references/prompt-writing.md) 的「推理細節」與「結構與原則」；用途對得上時參考 [`references/templates.md`](references/templates.md) 的寫法。使用者要通用產圖提示詞、或要一段可貼到任何生圖工具的 prompt 時，用 [`references/universal-prompt.md`](references/universal-prompt.md)（人事時地物）。
- 「理解與推理」每一項都要有答案：推得出來就寫推理，推不出來回頭問使用者，不要自己編；自己決定的標「預設，可改」。
- Prompt 欄位用英文（各家模型對英文最穩）；圖中文字照使用者指定語言逐字寫在引號裡。
- 預覽與檢查：`node <skill 目錄>/scripts/build-prompt.mjs --spec <規格檔>`。有漏填、留著 `⟨…⟩` 範本字、欄位名打錯會列出來，改到通過為止。
- 把組好的 prompt 給使用者看並確認，附一行中文說明。
- 多張或多方案：每張一份規格檔，差異寫清楚；整組同風格的批次改用分鏡表（見 batch-and-article.md）。

## 4. 選途徑

**先用本機兩個 CLI**：Codex CLI 與 agy（Antigravity CLI）都全自動、不需 API Key，**Codex 優先**，失敗時自動換 agy；使用者指定 agy／Gemini 才先用 agy。路由規則與兩者比較讀 [`references/routing.md`](references/routing.md)，用 `generate-image.mjs` 一次做完選途徑、生成、備援。

| 情況 | 先用 | 備援 |
|------|------|------|
| 所有圖的類型（`--kind`：`text`、`design`、`illustration`、`photo`、`edit`、`general`） | Codex | agy |
| 使用者指定 agy／Antigravity／Gemini（`--engine agy`） | agy | Codex |

兩個本機途徑都不可用或都失敗，才依序換網頁途徑（仍受第 5 步的失敗上限限制）。使用者指定途徑時直接用指定的。

| 順序 | 途徑 | 適合 | 細節 |
|------|------|------|------|
| 1 | Codex CLI（本機，已實測） | 文字、版面、插畫；直接存成 PNG；約 80 秒 | [`references/route-codex-cli.md`](references/route-codex-cli.md) |
| 1 | agy／Antigravity CLI（本機，已實測） | Codex 不可用或失敗時的備援；使用者指定 Gemini 畫風、照片寫實或參考圖編輯時可指定先用；JPEG；約 70～130 秒 | [`references/route-agy-cli.md`](references/route-agy-cli.md) |
| 2 | ChatGPT 網頁（已實測） | 本機途徑都不行，或偏好 ChatGPT 畫風；用訂閱額度；約 40 秒、無比例選單 | [`references/route-chatgpt-web.md`](references/route-chatgpt-web.md) |
| 3 | Gemini 網頁（已實測） | 想用 Google 訂閱或免費額度、Nano Banana 風格；約 20 秒、解析度最高、有比例選單 | [`references/route-gemini-web.md`](references/route-gemini-web.md) |
| 4 | Google AI Studio 網頁（**需付費 API Key**） | 只在使用者明確要用、且自己已綁好付費 API Key 時；使用者不要 API 就跳過 | [`references/route-ai-studio.md`](references/route-ai-studio.md) |

只讀用得到的途徑檔：走 `generate-image.mjs` 時讀 `routing.md`，出錯再讀該途徑檔的故障排除；選網頁途徑（2～4）時，另讀共通步驟 [`references/web-common.md`](references/web-common.md)。偵測失敗（沒安裝、沒登入、版本太舊、額度用完）時，**照實說明哪個途徑、什麼狀態**，再換下一個；有自動換途徑（結果的 `fellBack` 為 true）也要說明原因。需要使用者動作（登入、升級、同意下載）就停下來請他做。

暫存位置由環境變數 `MY_IMAGE_GEN_TMPDIR` 決定（例如團隊共用雲端硬碟），沒設就用系統暫存；成功即刪、失敗保留供排查。Codex 一律在本機暫存生圖（它在雲端硬碟上存不了圖），只有失敗的排查檔會搬到 `MY_IMAGE_GEN_TMPDIR`。

各途徑的共同界線：

- 不經手密碼、API Key、付款資訊；要登入或填 Key，請使用者自己來。
- 網頁途徑是操作使用者自己的帳號：送出 prompt 前講清楚要送到哪個服務。
- 下載要使用者同意，但不必每張都問：訪談時已問「生完要不要直接下載存檔」，使用者答「要」（或原話就說了存到、下載），**本次需求範圍內的下載**就算已同意，可以一路做完。範圍只到需求摘要列的張數與服務；超出範圍（多生、換服務、下載其他檔案）、或下一個新需求，都要重新取得同意。這是使用者在對話中親口給的同意，不能寫成永久許可。
- 下載資料夾裡的原檔（例如 `.tmp`）不自行刪除，刪除要另外取得同意。
- 生圖會消耗使用者的訂閱或免費額度，大量生成（超過 4 張）前先確認。

## 5. 生成

照途徑檔的步驟做，**能用腳本的步驟一律用腳本**，不要自己臨時拼指令或猜按鈕。腳本都在 `scripts/`，每支都有 `--help`，失敗回非零碼並說明原因：

| 腳本 | 用途 | 用在 |
|------|------|------|
| `build-prompt.mjs` | 檢查規格檔有沒有漏填，組出最終 prompt 預覽 | 第 3 步 |
| `generate-image.mjs` | `--spec <規格檔>` 一次做完：組 prompt、依 kind 選 Codex 或 agy、失敗自動換另一個、在圖旁寫 `.prompt.md` 與 `.spec.md`；`--check` 看兩邊狀態 | 本機途徑，單張圖的預設入口 |
| `codex-image.mjs` | 檢查 Codex、送 prompt、驗證輸出是圖檔 | 只用 Codex 時 |
| `agy-image.mjs` | 檢查 agy、派子代理生圖、等待／接續對話、從 agy 對話目錄找回圖檔 | 只用 agy 時 |
| `gemini-page.js` | 注入 Gemini 網頁的輔助函式：status、prepare、fill、send、wait、download | Gemini 網頁途徑 |
| `chatgpt-page.js` | 注入 ChatGPT 網頁的輔助函式，介面同上（prepare 不帶比例） | ChatGPT 網頁途徑 |
| `collect-download.mjs` | 下載前記時間；下載後找新檔、依檔頭定副檔名、複製到輸出資料夾 | 所有網頁途徑 |
| `write-record.mjs` | 在圖檔旁寫 `.prompt.md` 紀錄，或追加修改紀錄 | 所有途徑，第 7 步 |
| `batch-codex.mjs` | 依清單檔用 Codex 依序生成多張：共用風格區塊、dry-run、續跑、只重生指定項、超過 4 張要 `--confirmed` | 多張圖，見 batch-and-article.md |

### 多張圖：一張生完才生下一張（所有途徑）

**絕不並行**：上一張結束（成功或失敗都算）才開始下一張，避免服務限流。

- 不同時開多個生圖指令、不用背景任務或多個 subagent／平行工作流各生一張；網頁途徑也不開多個分頁同時送出。
- 批次用 `batch-codex.mjs`（程式內嚴格串行）；agy、網頁途徑照 batch-and-article.md 第 7 節逐張做。
- 遇到限流（429、quota、rate limit、「請稍後再試」）算一次失敗：不立刻重試，也不換途徑連續硬送；先照「失敗上限」回報原因，等使用者決定。

### 失敗上限（所有途徑）

同一張圖**累計失敗 3 次就終止生圖**：不再重跑、換途徑或改 prompt 重試。

- 算一次：生成失敗、逾時、沒產生圖、驗收不符而重生。不算：途徑不可用（check 沒過、沒送出）、使用者自己要求的修改。
- `generate-image.mjs` 一次兩個途徑都生成失敗＝2 次（看 `attempts` 裡 `stage: generate`），之後只剩 1 次。
- 終止時回報：每次用的途徑、錯誤原因原文（不含憑證）、研判的原因、建議下一步。使用者看完後明確要求再試，才重新計數。
- 批次：`batch-codex.mjs` 整批累計失敗 3 張就停，原因在 `stopReason`，照樣回報，不自己重跑。

## 6. 驗收

- 用讀檔工具**親眼看圖**，對照需求摘要逐項檢查：主體、構圖、風格、色彩、文字是否正確、有無變形或多餘元素。
- 圖中文字常出錯（錯字、亂碼），要逐字核對。
- 不符就說明哪裡不符，修 prompt 再生；同一問題連續兩次修不好，告訴使用者並提出替代（換途徑、改成後製加文字、由 Claude 用 SVG 疊字）。
- 驗收結果與圖檔一起給使用者，請他確認或提修改。

## 7. 存檔與紀錄

- **有設媒體庫**（環境變數 `MY_IMAGE_GEN_LIBRARY`，例如團隊共用雲端硬碟的媒體庫資料夾）：驗收通過的圖一律存進媒體庫。生成時 `--out` 只給檔名，腳本會自動放進媒體庫；先存在別處的，驗收後移進去（連同 `.prompt.md`）。使用者指定其他位置時照指定。
- 沒設媒體庫：存到**目前專案的 `generated-images/`**；沒有專案資料夾時問使用者要存哪。
- 檔名：`YYYY-MM-DD-<主題英文短名>[-vN].<副檔名>`，副檔名依實際格式（Codex 多為 png，agy 與 Gemini 為 jpg）。不覆寫既有檔，重生就加版號。
- 每張圖旁存同名 `.prompt.md`：需求摘要、最終 prompt、使用途徑與模型、日期、修改紀錄，這樣之後能重生或微調。用腳本寫，不要手寫：
  ```bash
  node <skill 目錄>/scripts/write-record.mjs --image <圖檔> --prompt-file <prompt 檔> --brief-file <需求摘要檔> --route <codex-cli|agy-cli|chatgpt-web|gemini-web|ai-studio>
  ```
  重生或修改後，用 `--append --note "<改了什麼>"` 追加一筆修改紀錄。
- 要放進 git 的專案，問使用者 `generated-images/` 要不要加進 `.gitignore`。

## 不要做

- 不編造途徑的功能、按鈕名稱或額度數字；不確定標「需確認」，網頁介面以當下畫面為準。
- 不用程式碼畫一張假圖冒充 AI 生圖結果。
- 不生成冒充真人、仿冒品牌商標、或其他會誤導他人的圖片；涉及真人肖像或商標時先問用途。
