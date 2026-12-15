# my-wordpress-connector

- REST 入口為 `openapi.json`，搭配 `plugin.json` 和 `skills/my-wordpress-connector/SKILL.md`。直接使用 REST 不需要 npm 套件。MCP 設定範本放在 `adapters/mcp/`，按需啟用。
- 離線設定頁用 `npm run setup` 建置，與 CLI 共用 `src/credentials.mjs`。產出的 OpenAPI 文件不得包含帳密或認證值。
- WordPress REST 存取只放在 `src/wordpress.mjs`。保持唯讀、HTTPS、限制路徑，不讓模型提供密碼或指定連線目標。
- 遠端模式由 `src/http.mjs` 和 `src/oauth.mjs` 處理。每個授權獨立，禁止記錄表單、Authorization、授權碼或 token。
- 在本目錄執行 `npm ci --ignore-scripts`、`npm test`。測試一律使用模擬站點。安裝、打包與平台驗證範圍見 README。
