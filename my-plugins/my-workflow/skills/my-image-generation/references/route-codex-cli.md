# 途徑 1：Codex CLI（本機，預設）

Codex CLI 有內建生圖功能（feature `image_generation`），用使用者的 ChatGPT 登入額度，不需要 API Key。可全自動完成並直接存檔，所以排第一。

**驗證狀態**：Windows 上 `codex-cli 0.169.0`、ChatGPT 登入，已實測成功（2026-11）。其他平台與版本未驗證。

## 步驟

### 1. 檢查環境

```bash
node <skill 目錄>/scripts/codex-image.mjs --check
```

腳本依序檢查三件事，任一失敗就停在那一步並說明：

| 檢查 | 失敗時 | 誰來處理 |
|------|--------|---------|
| `codex --version` 有沒有 | 找不到 codex | 問使用者是否安裝：`npm install -g @openai/codex`（裝全域套件要先取得同意） |
| `codex login status` 是否已登入 | 未登入 | 請使用者自己在終端機跑 `codex login`，Claude 不經手帳密 |
| `codex features list` 的 `image_generation` | 顯示 `false` 或沒有 | 先升級 Codex（見下方常見錯誤），仍不行就換下一個途徑 |

沒有 Node 時，可以手動跑同樣三個指令代替。

### 2. 存 prompt

把確認過的 prompt 寫進文字檔，例如 `generated-images/2026-11-18-cat-moon.prompt.md` 裡的 prompt 段落，或另存暫存檔。用檔案傳 prompt，可以避開 shell 引號與換行問題。

### 3. 生成

```bash
node <skill 目錄>/scripts/codex-image.mjs \
  --prompt-file <prompt 檔> \
  --out generated-images/2026-11-18-cat-moon.png
```

- 有參考圖：加 `--ref <圖檔>`，可重複。
- 指定模型：加 `--model <名稱>`；不確定名稱就不要加，用 Codex 預設。
- 輸出檔已存在時腳本會拒絕；改檔名加版號（`-v2`），除非使用者明確要求覆寫才加 `--overwrite`。
- 腳本在本機系統暫存的獨立目錄裡跑 Codex，不會動到專案其他檔案；成功後才把圖搬到 `--out` 並刪暫存，失敗則把暫存搬到 `MY_IMAGE_GEN_TMPDIR`（有設時）並在錯誤訊息附上路徑。
- `--out` 只給檔名且設了 `MY_IMAGE_GEN_LIBRARY` 時，成品存進媒體庫。
- 要依圖的類型自動選 Codex 或 agy、失敗互相備援，改用 `generate-image.mjs`（見 [`routing.md`](routing.md)）。
- 一張圖通常要 1～3 分鐘，跑指令時用背景執行或設足夠的逾時時間。

成功時會輸出 JSON：檔案路徑、格式、大小、寬高、Codex 最後訊息。

### 4. 交回主流程

回到 SKILL.md 第 6 步，用讀檔工具看圖驗收。

## 不用腳本時（手動）

```bash
codex exec --skip-git-repo-check -s workspace-write --enable image_generation -C <輸出資料夾> -
```

從 stdin 傳入：要求「用內建生圖工具」「存成指定檔名」「不要用程式碼畫」，接著附上 prompt。跑完要自己確認檔案存在，並檢查檔頭是 PNG／JPEG／WebP。

## 常見錯誤

| 訊息 | 原因 | 處理 |
|------|------|------|
| `model requires a newer version of Codex` | CLI 太舊 | 取得同意後跑 `npm install -g @openai/codex@latest` |
| `failed to refresh available models … unknown variant` | 同上，CLI 太舊 | 同上 |
| `mcp: xxx failed … not logged in` | Codex 自己設定的 MCP 沒登入 | 不影響生圖，可忽略；需要時請使用者跑 `codex mcp login <名稱>` |
| 回 `IMAGE_GENERATION_UNAVAILABLE` 或沒產生檔案 | 方案、模型或地區不支援生圖（需確認） | 照實告訴使用者，換 agy 途徑（`generate-image.mjs` 會自動換），都不行再換 ChatGPT 網頁 |
| 逾時 | 生成太久或卡住 | 加大 `--timeout` 重試一次，再不行換途徑 |
| `unable to locate image at <雲端硬碟路徑>…`、「本機檔案執行階段持續崩潰」 | Codex 的工作目錄在 Google 雲端硬碟等虛擬磁碟上，沙盒存不了圖 | 腳本已固定用本機暫存；手動跑 `codex exec -C` 時也要指本機資料夾，成品再複製到雲端硬碟 |
| 失敗後暫存資料夾還在 | 腳本刻意保留供排查 | 看完原因後可刪（`codex-image-*`） |
