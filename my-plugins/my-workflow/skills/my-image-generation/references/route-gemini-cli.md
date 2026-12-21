# 途徑：Gemini CLI（本機，付費，未實測）

Gemini CLI 本身不能產圖，要裝官方擴充功能 [`nanobanana`](https://github.com/gemini-cli-extensions/nanobanana)，用 **Gemini API Key** 呼叫 Nano Banana 生圖模型。

**只在使用者指定「用 Gemini CLI」時用**（`--engine gemini`）。不在自動排序裡，也不當 Codex／agy 的備援，避免沒講就花錢。只說「用 Gemini」時先用 `agy`（用帳號額度），不要走這條。

**驗證狀態**：腳本的單元測試通過；**實際生圖未實測**（要付費）。依 2026-12-21 查到的資料與 Gemini CLI 0.27.3 的參數寫成。

## 費用與帳號（2026-12-21 查，價格會變，用前重查）

| 項目 | 內容 |
|------|------|
| 生圖模型免費額度 | 沒有（[定價頁](https://ai.google.dev/gemini-api/docs/pricing)） |
| 每張價格 | 約 US$0.04～0.24，依模型與解析度；擴充功能預設模型 1K 約 US$0.067 |
| Google 帳號登入 | 2026-06-18 起個人帳號（免費、AI Pro、Ultra）不能再用 Gemini CLI；付費 API Key 與企業授權可用（[公告](https://developers.googleblog.com/en/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)） |

## 準備（使用者自己做）

1. 在 Google AI Studio 建 API Key 並開帳單。
2. 設環境變數 `NANOBANANA_API_KEY`（沒設時擴充功能改用 `GEMINI_API_KEY`）。Claude 不經手 Key。
3. 安裝擴充功能（使用者同意後才裝）：

   ```bash
   gemini extensions install https://github.com/gemini-cli-extensions/nanobanana
   ```

換模型：設 `NANOBANANA_MODEL`。

## 步驟

```bash
node <skill 目錄>/scripts/gemini-image.mjs --check     # 不花錢
node <skill 目錄>/scripts/generate-image.mjs --spec <規格檔.spec.md> --engine gemini
```

- 生成前告訴使用者這是付費途徑、要生幾張、大約多少錢，得到同意再跑。
- 只預先允許 `generate_image`、`edit_image` 兩個工具，不用 `--yolo`。
- 參考圖只支援一張；比例寫在指示裡，擴充功能不保證照做，驗收時對照。
- 失敗會自動改用 Codex 或 agy（不花 API 費用）；只想用這條就加 `--no-fallback`。已送到 API 的請求即使後面失敗也可能收費（需確認）。
- 寫紀錄時 `--route` 用 `gemini-cli`。

## 故障排除

| 狀況 | 處理 |
|------|------|
| `沒裝 nanobanana 擴充功能` | 見「準備」第 3 步 |
| `沒有 Gemini API Key` | 使用者自己設環境變數，重開終端機或 Claude |
| 回覆含 `IMAGE_GENERATION_UNAVAILABLE` 或 quota／billing 錯誤 | 多半是 Key 沒開帳單或額度用完，照實轉述 |
| 有回覆但沒有圖、訊息提到工具要核准 | Gemini CLI 版本的核准規則可能改了（需確認），保留的暫存目錄路徑在錯誤訊息裡 |
