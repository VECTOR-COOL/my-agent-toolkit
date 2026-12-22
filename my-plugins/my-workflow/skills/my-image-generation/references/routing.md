# 本機途徑路由：Codex 優先，agy 備援

兩個本機 CLI 途徑都能全自動生圖、不需要 API Key，是 Claude 生圖的主力。用 `scripts/generate-image.mjs` 統一呼叫：**Codex 優先**，失敗時自動改用 agy。

使用者說「用 Gemini／Gemini CLI 在本機生圖」時指定 `--engine agy`：Gemini CLI 不能用訂閱登入，agy 走使用者的 Google 訂閱。

## 兩者比較

| 項目 | Codex CLI | agy（Antigravity CLI） |
|------|-----------|------------------------|
| 帳號與額度 | ChatGPT 登入額度 | Antigravity 帳號額度 |
| 底層 | OpenAI 生圖（Codex 內建 `image_generation`） | Gemini 生圖（`image-generator` 子代理，模型名稱未公開，需確認） |
| 輸出 | 指定檔名，多為 PNG | 只有 JPEG，固定存在 agy 對話目錄，由腳本找回 |
| 比例 | 寫在 prompt 裡（腳本自動加） | 可指定比例（實測 4:3 → 1200×896） |
| 速度（實測） | 約 80 秒 | 約 70～130 秒（含等子代理） |
| 參考圖 | `-i` 附檔，已支援 | 複製進工作目錄請子代理參考，未實測 |
| 不穩定處 | CLI 太舊時模型不支援 | 子代理非同步，偶爾要接續對話才拿得到圖 |

## 強項與路由

各類型目前都是 Codex 優先，是使用者的偏好，不是品質排名。畫風與品質的強項是一般觀察，各家模型會更新；實測有明顯差異時，把該類型改回 agy 優先並更新這張表。

| `--kind` | 圖的類型 | 先用 | 理由 |
|----------|---------|------|------|
| `text` | 圖中要有文字：海報標題、標語、招牌、資訊圖、UI 畫面 | Codex | OpenAI 生圖的文字較準；輸出 PNG、解析度較高方便後製（2026-12 實測：簡單英文短字兩邊都正確，Codex 1254×1254 PNG、agy 1024×1024 JPG 且多了白框；長句與中文字尚未比對） |
| `design` | 精確版面、指定元素位置、icon 風格、要 PNG 的素材 | Codex | 照指示排版較穩；可指定檔名與 PNG |
| `illustration` | 一般插畫、角色、場景 | Codex | 兩者都行；Codex 檔名與格式可控、較快，排第一 |
| `photo` | 照片寫實：產品情境、人像、食物、空間、風景 | Codex | 使用者要求 Codex 優先（2026-12-22）；想要 Gemini 生圖的寫實光影與質感時，指定 `--engine agy` |
| `edit` | 依參考圖修改、延伸、換背景、保持同一角色或產品一致 | Codex | 同上；Codex 以 `-i` 附參考圖，Gemini 擅長保持一致時指定 `--engine agy` |
| `general` | 拿不準時 | Codex | 預設 |

使用者指定途徑（「用 Codex」「用 Antigravity／Gemini」）時用 `--engine` 指定，另一個仍當備援；使用者說只要某一個時加 `--no-fallback`。

## 備援規則

```mermaid
graph TD
  A[依 kind 排出順序] --> B[第一個途徑 check]
  B -->|不可用| D[換第二個]
  B -->|可用| C[生成]
  C -->|成功| E[回傳結果與 engine]
  C -->|參數錯誤 結束碼 1| F[停止，不換途徑]
  C -->|生成失敗 結束碼 3| D
  D --> G{第二個成功?}
  G -->|是| E
  G -->|否| H[結束碼 2 或 3，列出兩邊原因]
```

- **會換**：途徑不可用（沒裝、沒登入）、生成失敗、逾時、沒產生圖。
- **不換**：參數錯誤、輸出檔已存在（換途徑也一樣會錯）。
- 換了途徑要告訴使用者：結果 JSON 的 `fellBack: true` 與 `attempts` 列出原因。畫風會不同，驗收時要特別看風格是否仍符合需求。
- 同一張圖累計失敗 3 次就終止並回報原因（SKILL.md「失敗上限」）。
- 兩邊都失敗才往網頁途徑走（ChatGPT／Gemini 網頁），網頁要使用者同意與已登入的瀏覽器。

## 用法

```bash
node <skill 目錄>/scripts/generate-image.mjs --check                      # 兩個途徑的狀態
node <skill 目錄>/scripts/generate-image.mjs --spec <規格檔.spec.md>      # 建議：kind、aspect、out 都寫在規格檔
node <skill 目錄>/scripts/generate-image.mjs \
  --prompt-file <prompt 檔> --out generated-images/2026-12-01-poster.png \
  --kind text --aspect 1:1                                                # 沒有規格檔時
```

用 `--spec` 時，命令列另外給的選項會覆蓋規格檔（例如 `--engine agy` 強制改用 agy）。

成功輸出 JSON：`engine`（實際用哪個）、`fellBack`、`attempts`、檔案路徑、格式、寬高。寫紀錄時 `--route` 用 `codex-cli` 或 `agy-cli`，對應 `engine`。

## 暫存位置與媒體庫

| 環境變數 | 用途 | 沒設時 |
|----------|------|--------|
| `MY_IMAGE_GEN_TMPDIR` | 暫存根目錄。agy 在這裡建工作目錄；Codex 一律在本機系統暫存生圖，只有失敗時把排查檔搬來這裡 | 系統暫存 |
| `MY_IMAGE_GEN_LIBRARY` | 媒體庫。`--out` 只給檔名（不含資料夾）時，成品存進這裡 | `--out` 照原樣 |

- 成功就刪工作目錄；失敗保留並在錯誤訊息附上路徑，方便其他 agent 一起看失敗現場。
- **Codex 不能在 Google 雲端硬碟等虛擬磁碟上生圖**：2026-12 實測工作目錄放在 Google 雲端硬碟（Windows 掛成磁碟機）的共用資料夾下時，Codex 回 `unable to locate image at …`、「本機檔案執行階段持續崩潰」，改回系統暫存就成功。所以 Codex 的工作目錄固定在本機，不跟 `MY_IMAGE_GEN_TMPDIR`。成品寫到雲端硬碟（媒體庫）沒有問題，因為那是腳本自己複製過去的。

設定方式（Windows，使用者層級，設完要重開終端機或 Claude 才讀得到）：

```powershell
[Environment]::SetEnvironmentVariable('MY_IMAGE_GEN_TMPDIR', '<暫存資料夾>', 'User')
[Environment]::SetEnvironmentVariable('MY_IMAGE_GEN_LIBRARY', '<媒體庫資料夾>', 'User')
```
