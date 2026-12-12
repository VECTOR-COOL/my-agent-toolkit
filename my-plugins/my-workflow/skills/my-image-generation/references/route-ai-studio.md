# 途徑 4：Google AI Studio 網頁（需要付費 API Key）

**驗證狀態**：2026-11 實測，**沒有生成**。生圖模型要先綁定付費 API Key 才能執行，測試停在綁定畫面，沒有綁定也沒有送出。

## 實測發現

| 項目 | 內容 |
|------|------|
| 網址 | `https://aistudio.google.com/` → 左側「Playground」（`/prompts/new_chat`） |
| 介面語言 | 英文（`lang=en-US`），跟 Gemini 網頁不同 |
| 生圖模型 | 模型選單（點右側 Run settings 的模型卡）→「Images」分類。實測列出 Nano Banana 2.1（`gemini-nano-banana-2.1`）、Nano Banana 2 Lite、Nano Banana 2 等，**每個都標示價格**（例如每張輸出圖約 $0.03，以頁面為準） |
| 設定 | 選了生圖模型後，Run settings 有 Output format（Images & text／Images only）、Aspect ratio、Resolution（1K 等） |
| 執行條件 | 輸入區顯示「No API key selected」，點開是「Link a paid API key」：要選專案與 API Key、設定帳單，再儲存 |

## 結論：什麼時候用

這條路走的是 **Gemini API 計費**，不是 Google 的一般訂閱。所以：

- 使用者說過「不要用 API」或「只用訂閱」→ **不要走這條**，改用 Gemini 網頁。
- 只有使用者明確要用 AI Studio，而且自己已經綁好付費 API Key 時才走。

## 如果使用者要走

先讀 [`web-common.md`](web-common.md)，再加上這些界線：

- **不代為綁定 API Key、設定帳單、按「Save paid API key」**，也不建立、複製或顯示任何 API Key；這些都請使用者自己完成。
- 頁面頂部可能有帳單提示橫幅（例如要求改成預付），不要點；照實轉述給使用者。
- 生成會產生費用：送出前跟使用者確認「用 <模型> 生 N 張，頁面標示每張約 <價格>」，取得同意後才送出。
- 介面元素還沒寫成頁面腳本（沒能實際生成），操作時用截圖加 find，按當下畫面的名稱操作，不要猜。實際跑通後，把選擇器補成 `scripts/ai-studio-page.js`，並更新這份文件。
