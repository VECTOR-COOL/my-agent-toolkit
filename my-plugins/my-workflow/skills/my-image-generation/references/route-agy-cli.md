# 途徑：agy（Antigravity CLI，本機）

Google Antigravity 的命令列 `agy` 內建生圖子代理 `image-generator`，用使用者的 Antigravity 帳號額度，不需要 API Key。底層是 Gemini 的生圖模型（工具沒有回報確切名稱，需確認）。

**驗證狀態**：Windows、`agy` 1.5.21、Antigravity 帳號已登入，2026-12 實測成功。其他平台與版本未驗證。

## agy 生圖的實際行為（封裝的原因）

| 行為 | 影響 | `agy-image.mjs` 怎麼處理 |
|------|------|------|
| 主代理沒有 `generate_image`，只能派給 `image-generator` 子代理 | 多一層代理，較慢 | 指示裡要求它派子代理並等結果 |
| 子代理是**非同步**；print 模式下主代理常在圖存好前就結束這一輪 | 指令回 `SUCCESS` 但沒有圖 | 結束後到對話目錄等最多 `--wait` 秒；仍沒有就用 `--conversation` 接續同一段對話催一次 |
| 圖存成 **JPEG**，固定放在 agy 的對話目錄 `~/.gemini/antigravity-cli/brain/<對話ID>/`，不能指定檔名、格式、位置 | 不在工作目錄，副檔名可能跟要求不同 | 從回覆的路徑與對話目錄找本次新產生的圖，複製到 `--out`；副檔名依實際格式改正，結果標 `extAdjusted` |
| `accept-edits` 模式沒有人可以按允許，**執行指令一律被拒** | agy 無法自己轉檔或搬檔 | 不要求它跑指令；轉檔搬檔由腳本做 |
| 比例可以指定（實測 4:3 → 1200×896） | — | `--aspect` 寫進指示 |

## 步驟

### 1. 檢查環境

```bash
node <skill 目錄>/scripts/agy-image.mjs --check
```

| 檢查 | 失敗時 | 誰來處理 |
|------|--------|---------|
| 找得到 `agy`（`AGY_BIN` → PATH → `~/.gemini/bin/agy`） | 找不到 agy | 請使用者安裝 Antigravity；裝了但不在 PATH 就設 `AGY_BIN` |
| `agy models` 能列出模型 | 列不出（多半未登入或連線失敗） | 請使用者自己開 Antigravity 或在終端機跑 `agy` 完成登入，Claude 不經手帳密 |

### 2. 生成

```bash
node <skill 目錄>/scripts/agy-image.mjs \
  --prompt-file <prompt 檔> \
  --out generated-images/2026-12-01-coffee-dripper.jpg \
  --aspect 16:9
```

- 輸出檔名直接用 `.jpg`；寫 `.png` 也行，但實際是 JPEG 時會改成 `.jpg`。`--out` 只給檔名且設了 `MY_IMAGE_GEN_LIBRARY` 時，成品存進媒體庫。
- 工作目錄在 `MY_IMAGE_GEN_TMPDIR`（沒設用系統暫存）；agy 在 Google 雲端硬碟上跑沒問題（2026-12 實測）。
- 有參考圖：加 `--ref <圖檔>`，可重複。參考圖會複製進工作目錄的 `refs/`，請子代理依它修改或延伸（**未實測，需確認**）。
- 一張通常 1～3 分鐘（含等子代理）；跑指令時用背景執行或設足夠的逾時。
- 成功輸出 JSON：檔案路徑、格式、寬高、`source`（agy 原圖位置）、`conversationId`、每輪的秒數與 token。
- 原圖留在 agy 的對話目錄，腳本不刪；要清理用 `agy conversations clean`，刪除前先問使用者。

### 3. 交回主流程

回到 SKILL.md 第 6 步，用讀檔工具看圖驗收。

## 不用腳本時（手動）

```bash
agy -p "<指示＋prompt>" --mode accept-edits --print-timeout 400s --output-format json
```

指示要寫：派 `image-generator` 子代理、等它完成再結束、不要用程式畫、不要跑指令、存好後回 `IMAGE_PATH: <絕對路徑>`。跑完從 JSON 取 `conversation_id`，到 `~/.gemini/antigravity-cli/brain/<conversation_id>/` 找新的 `.jpg`；沒有就 `agy --conversation <ID> -p "圖還沒存好，等子代理完成後回報路徑"` 再跑一輪。

## 故障排除

| 狀況 | 原因 | 處理 |
|------|------|------|
| `找不到 agy` | 沒裝 Antigravity，或 `agy` 不在 PATH | 確認 `~/.gemini/bin/agy(.exe)`；在別處就設 `AGY_BIN` |
| `agy 無法列出模型` | 未登入、網路或服務異常 | 請使用者開 Antigravity 確認登入；仍不行換 Codex |
| 回 `SUCCESS` 但 `沒有產生圖檔` | 子代理沒跑完或失敗，腳本等過也催過了 | 看錯誤裡的對話 ID，`agy --conversation <ID> -p "回報 image-generator 結果"` 查原因；加大 `--wait` 重試一次，再不行換 Codex |
| 回覆說 `permission check failed`／`user denied permission to run command` | agy 想跑指令（轉檔、搬檔），print 模式會拒絕 | 正常，腳本會自己找圖；不要改用 `--dangerously-skip-permissions` |
| 回 `IMAGE_GENERATION_UNAVAILABLE` | 帳號方案或地區不支援（需確認） | 照實告訴使用者，換 Codex |
| `agy 沒有回傳可解析的 JSON` | agy 版本改了輸出格式或當掉 | 看輸出末段；手動跑一次 `agy -p "OK" --output-format json` 比對格式 |
| 找到的是別的圖 | 同時間有其他 agy 對話在生圖（腳本會找本次開始後有變動的對話目錄） | 生圖時不要同時在別處用 agy 生圖；以 `source` 欄位核對 |
| 逾時 | 生成太久或卡住 | 加大 `--timeout` 重試一次，再不行換 Codex |
| 失敗後暫存資料夾還在 | 腳本刻意保留供排查 | 看完原因後可刪（在 `MY_IMAGE_GEN_TMPDIR` 或系統暫存下的 `agy-image-*`） |
