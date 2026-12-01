# 途徑 2：ChatGPT 網頁

先讀 [`web-common.md`](web-common.md)，這份只補 ChatGPT 的差異。

**驗證狀態**：Windows、Claude in Chrome、ChatGPT Plus 帳號、繁體中文介面，從生成、下載到收檔全程實測成功（2026-11）；`chatgpt-page.js` 的每個選擇器都在實際頁面驗證過。免費帳號、其他語言介面未驗證。

| 項目 | 內容 |
|------|------|
| 網址 | `https://chatgpt.com/` |
| 帳號 | 使用者自己的 ChatGPT 帳號（訂閱額度，不需要 API Key）；免費方案的生圖額度需確認 |
| 速度 | 實測約 40 秒出圖 |
| 輸出 | 實測 1:1 為 1254×1254 PNG（約 2.9 MB） |
| 比例 | **沒有比例選單**，比例寫在 prompt 裡（例如 `Square 1:1 composition`、`Wide 16:9 composition`） |
| 什麼時候用 | Codex CLI 不可用，或使用者偏好 ChatGPT 的畫風 |

## 步驟（用 scripts/chatgpt-page.js，不用猜按鈕）

用法跟 Gemini 途徑一樣：先讀 `scripts/chatgpt-page.js`，把**整份內容**當成 `javascript_tool` 的程式碼送進頁面，注入一次後，每一步只送一行呼叫。換頁或重新整理後要重新注入。

| # | 動作 | 送進頁面的程式碼 | 看什麼 |
|---|------|-----------------|--------|
| 1 | 開新分頁到網址，等 4 秒，注入腳本 | 整份 `chatgpt-page.js` | `{ ok: true }` |
| 2 | 檢查狀態 | `__imggen.status()` | `loggedIn` 為 true、`lang` 是 `zh-TW` |
| 3 | 選「製作圖像」 | `await __imggen.prepare()` | `imageMode` 為 true |
| 4 | 填 prompt（不會送出） | `await __imggen.fill(<prompt 的 JSON 字串>)` | `ok` 為 true；換行會換成空白 |
| 5 | 送出 | `await __imggen.send()` | `ok` 為 true |
| 6 | 等圖 | `await __imggen.wait()` | `done` 為 true 就往下；false 就再呼叫一次，連續 6 次（約 150 秒）都沒好，看 `lastText` 判斷原因並照實回報 |
| 7 | 記下載前時間 | 終端機：`node <skill 目錄>/scripts/collect-download.mjs --now` | 記下印出的數字 |
| 8 | 下載（依 web-common 第 7 步的同意規則） | `await __imggen.download()` | `ok` 為 true；會開大圖檢視器、按「下載」、再關閉檢視器 |
| 9 | 收檔 | `node <skill 目錄>/scripts/collect-download.mjs --since <第 7 步的數字> --name <檔名主體> --out-dir generated-images` | 輸出 JSON 的 `file`、`format`、寬高 |

任何一步回 `ok: false`，或 `lang` 不是 `zh-TW` 時，代表介面跟腳本不符：**停下來**，改用截圖加 find 手動完成這一步（名稱對照下表），並把新的名稱補進 `chatgpt-page.js`。

| 元素（zh-TW 實測） | 識別方式 |
|------|---------|
| 已登入 | `button[aria-label="開啟個人檔案選單"]` |
| 工具選單 | `button[aria-label="新增檔案和更多內容"]` |
| 製作圖像 | 選單中文字「製作圖像」的 `span`，往上找 `button` |
| 圖片模式 | 輸入框內出現 `[data-system-hint-type="picture_v2"]` 標籤 |
| 輸入框 | `.ProseMirror[contenteditable="true"]` |
| 送出／生成中 | `button[aria-label="傳送"]`；生成中時表單內出現 `button[aria-label="停止"]` |
| 生成的圖 | `img[alt^="產生的圖片"]`（對話裡沒有直接的下載鈕） |
| 下載 | 點圖開大圖檢視器 → `button[aria-label="下載"]`；關閉用 `button[aria-label="關閉檢視器"]` |

## 注意

- 「製作圖像」是插在輸入框裡的標籤：**清空輸入框會連標籤一起刪掉**。`fill()` 會自動處理（偵測到舊文字就重新 `prepare()`），手動操作時要先清空、再選工具、最後輸入。
- 下載檔名跟 Gemini 一樣可能是 `<GUID>.tmp`，下載後要立刻用 `collect-download.mjs` 收檔。
- 要修改時，在同一個對話接著說「只改 X，其他保持不變」，再重新 `send()`、`wait()`、`download()`；同時用 `write-record.mjs --append` 記下修改。
- 大圖檢視器還有標註、移除背景、調整大小等編輯工具；需求需要時再用，用之前先跟使用者確認。
