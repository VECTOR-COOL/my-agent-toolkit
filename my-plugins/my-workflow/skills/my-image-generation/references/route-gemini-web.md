# 途徑 3：Gemini 網頁

先讀 [`web-common.md`](web-common.md)，這份只補 Gemini 的差異。

**驗證狀態**：Windows、Claude in Chrome、Google AI Pro 帳號、繁體中文介面，用 `gemini-page.js` 與 `collect-download.mjs` 從注入到收檔全程實測成功（2026-11）。其他語言介面、免費帳號未驗證。介面會改版，以下名稱以當下畫面為準。

| 項目 | 內容 |
|------|------|
| 網址 | `https://gemini.google.com/app` |
| 帳號 | 使用者自己的 Google 帳號；用一般訂閱（Google AI Pro／Ultra）或免費額度，**不需要 API Key** |
| 登入判斷 | 左下角有使用者名稱與方案（例如「Pro」）；看到登入按鈕就請使用者自己登入 |
| 速度 | 實測約 20 秒出圖 |
| 輸出 | 「下載原尺寸」實測：16:9 為 2752×1536、1:1 為 2048×2048，都是 JPEG（約 1.7～3.2 MB） |
| 什麼時候用 | 使用者想用 Google 訂閱或免費額度、偏好 Gemini 風格，或前兩個途徑不可用 |

## 步驟（用 scripts/gemini-page.js，不用猜按鈕）

頁面操作都透過 `scripts/gemini-page.js`。先讀這支腳本，把**整份內容**當成 Claude in Chrome `javascript_tool` 的程式碼送進頁面，注入一次後，每一步只送一行呼叫。換頁或重新整理後要重新注入；送出後網址會變，但同一個分頁不用重新注入。

| # | 動作 | 送進頁面的程式碼 | 看什麼 |
|---|------|-----------------|--------|
| 1 | 開新分頁到網址，等 3 秒，注入腳本 | 整份 `gemini-page.js` | `{ ok: true }` |
| 2 | 檢查狀態 | `__imggen.status()` | `loggedIn` 為 true、`lang` 是 `zh-TW`；沒登入就請使用者自己登入 |
| 3 | 進圖片模式並設比例 | `await __imggen.prepare('16:9')` | `ok` 為 true、`ratio` 正確；比例只能是 1:1、9:16、3:4、4:3、16:9 |
| 4 | 填 prompt（不會送出） | `await __imggen.fill(<prompt 的 JSON 字串>)` | `ok` 為 true；換行會被換成空白 |
| 5 | 送出 | `await __imggen.send()` | `ok` 為 true |
| 6 | 等圖 | `await __imggen.wait()` | `done` 為 true 就往下；false 就再呼叫一次，連續 4 次（約 100 秒）都沒好，看 `lastText` 判斷原因（額度、拒絕、只回文字）並照實回報 |
| 7 | 記下載前時間 | 在終端機跑 `node <skill 目錄>/scripts/collect-download.mjs --now` | 記下印出的數字 |
| 8 | 下載（依 web-common 第 7 步的同意規則） | `await __imggen.download()` | `ok` 為 true；`toastSeen` 為 true 代表出現「圖片下載完成」 |
| 9 | 收檔 | `node <skill 目錄>/scripts/collect-download.mjs --since <第 7 步的數字> --name <檔名主體> --out-dir generated-images` | 輸出 JSON 的 `file`、`format`、寬高 |

prompt 要用 `JSON.stringify` 的形式放進呼叫（例如 `await __imggen.fill("A watercolor ...")`），避免引號弄壞程式碼。

`status()` 回報的 `lang` 不是 `zh-TW`，或任何一步回 `ok: false` 時，代表介面跟腳本不符：**停下來**，改用截圖加 find 手動完成這一步（介面名稱對照下表），並把新的名稱補進 `gemini-page.js`。

| 元素（zh-TW 實測） | 識別方式 |
|------|---------|
| 工具選單 | `button[aria-label="上傳與工具"]` |
| 建立圖像 | 選單中 `role="menuitemcheckbox"`、文字「建立圖像」 |
| 已在圖片模式 | `button[aria-label="取消選取「圖片」"]` 存在 |
| 比例 | 按鈕文字「顯示比例」或目前比例；選項是 `role="menuitemradio"`，`aria-label` 為比例 |
| 輸入框 | `.ql-editor[contenteditable="true"]`，圖片模式提示「請輸入圖片說明」 |
| 送出 | `button[aria-label="傳送訊息"]`（輸入框有字才出現） |
| 下載 | `button[aria-label="下載原尺寸圖片"]`；按鈕數量增加就代表新圖已出現 |
| 已登入 | 有 `aria-label` 開頭為「Google 帳戶」的元素 |

## 下載檔名

實測時 Chrome 存成 `<GUID>.tmp`，內容其實是完整的 JPEG。這個 `.tmp` **之後可能被瀏覽器自己清掉**，所以下載完要立刻跑 `collect-download.mjs` 收檔。腳本會依檔頭決定副檔名、加版號避免覆寫，也不會刪除或移動下載資料夾裡的原檔。

## 其他注意

- 模型選單顯示的名稱（實測為「Hydrogen」）會變動，不要寫死；沒有特別需求就用預設。
- 免費與訂閱的額度張數常變動，不要報數字；遇到額度提示照實轉述。
- 有參考圖時，用「+」選單的「上傳檔案」，上傳前告訴使用者要上傳哪個檔。
- 實測的圖上看不到可見浮水印；Google 可能嵌入不可見的 SynthID 標記（需確認），商用前提醒使用者。
- 構圖可能偏離 prompt，例如要求人物在左三分之一，實際佔到左半邊。驗收時對照需求摘要，必要時在同一個對話接著修改。

## Gemini CLI 不是這條途徑

Gemini CLI 自 2026-06-18 起不能用個人 Google 帳號（含 AI Pro、Ultra）登入（[公告](https://developers.googleblog.com/en/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)），官方生圖擴充功能又需要付費 API Key，所以本 skill 不用它。本機要用 Gemini 生圖走 [agy](route-agy-cli.md)；不想裝 CLI 就走這份的網頁途徑。
