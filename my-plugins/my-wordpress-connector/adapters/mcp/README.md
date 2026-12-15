# 選配 MCP 轉接器

使用 [REST 連接器](../../README.md) 可略過本頁。以下指令從 plugin 根目錄執行。

## 本機 MCP

若已取得 MCPB 安裝包且用戶端支援此格式，直接匯入並填入網站網址、帳號和應用程式密碼即可。由原始碼安裝時，準備 Node.js 22.13 以上和 npm，在 plugin 根目錄執行以下指令。

```sh
npm ci --ignore-scripts
```

在 Agent 的 MCP 設定中加入 stdio 伺服器，將路徑換成實際絕對路徑。若介面提供安全環境變數欄位，直接設定下方環境檔中的三個變數，並移除下面的 `--env-file` 參數。

```json
{
  "mcpServers": {
    "my-wordpress-rest": {
      "command": "node",
      "args": [
        "--env-file=/absolute/private/wordpress.env",
        "/absolute/my-agent-toolkit/my-plugins/my-wordpress-connector/src/server.mjs"
      ]
    }
  }
}
```

若用環境檔，放在版本庫外，只允許本人讀寫。每行一個變數，密碼整串用雙引號包起來，將下列空值換成實際資料。若程序已設定同名環境變數，Node 會優先使用它們。

```dotenv
WP_URL="https://example.org/blog"
WP_USERNAME=""
WP_APPLICATION_PASSWORD=""
```

**Marketplace**　如需隨 plugin 啟動 MCP，請將本目錄的 [mcp.json](mcp.json) 或 Claude 的 [.mcp.json](.mcp.json) 複製到 plugin 根目錄，並在實際安裝目錄安裝相依套件。確認 MCP 子程序可以取得三個環境變數。也可以使用上面的獨立設定，兩者擇一。

## ChatGPT 自訂 MCP App 與遠端 MCP

使用自訂 MCP App 需要能存取的 HTTPS 服務，以及允許自訂 MCP App 的帳號與工作區。上傳本機 MCPB 或 skill ZIP 無法啟動遠端服務。每個服務固定一個站點，授權頁預填並鎖定網址，使用者各自填入帳號及應用程式密碼。

1. 在可信任的主機安裝 Node.js 22.13 以上，在 plugin 根目錄執行 `npm ci --ignore-scripts`。
2. 設定服務環境變數。可用版本庫外的 `remote.env`。範例列出 ChatGPT 常見的回呼網址，請以用戶端實際要求的完整網址為準，只保留信任的項目。多個 HTTPS 回呼用逗號分隔。

   ```dotenv
   WP_URL=https://example.org/blog
   MCP_ORIGIN=https://mcp.example.org
   MCP_REDIRECT_URIS=https://chatgpt.com/connector_platform_oauth_redirect,https://platform.openai.com/apps-manage/oauth
   PORT=3000
   ```

3. 執行 `node --env-file=/absolute/private/remote.env src/server.mjs --http`。服務只監聽 `127.0.0.1`。用同主機的 HTTPS 反向代理轉送整個專用網域，保留原始 Host、Origin、Authorization、Cookie 和 Set-Cookie，勿記錄請求內容、認證標頭及授權參數。代理端應限制請求速率。Caddy 設定範例如下。

   ```caddyfile
   mcp.example.org {
       reverse_proxy 127.0.0.1:3000 {
           header_up -X-Forwarded-For
       }
   }
   ```

4. 在 ChatGPT 的 Apps 設定中開啟可用的開發人員模式並建立自訂 App，填入 `https://mcp.example.org/mcp`，選 OAuth 動態用戶端註冊。其他遠端 Agent 也需要支援 Streamable HTTP、OAuth DCR 和 PKCE S256。
5. 在連接器授權頁核對網站和接收授權的網域，再填帳號和應用程式密碼。驗證成功後返回 Agent，請它「確認 WordPress 連線並列出最近五篇文章」。

遠端模式適合單一程序的小型私人部署。帳密衍生的認證資料和授權只保留在記憶體。存取權杖有效一小時，更新時輪換，最長授權 24 小時。用戶端註冊有效 14 天。重啟會清空註冊和授權，用戶端需要重新註冊及連線。請勿在多個副本間分配請求。

## 工具與排錯

| 工具 | 參數 | 回傳 |
| --- | --- | --- |
| `wordpress_verify_connection` | 無 | 透過 `/wp-json/wp/v2/users/me` 驗證網站、使用者 ID 和顯示名稱 |
| `search` | `query`，可用空字串 | 最多十筆文章與頁面的 ID、標題和網址 |
| `fetch` | 搜尋結果的 `id`，例如 `page:42` | 已發布且沒有密碼保護的內容 HTML、標題與來源連結 |

- **401 或 403**　檢查應用程式密碼、帳號權限、網站是否允許 REST API，以及代理有沒有轉送 Authorization。
- **重新導向、404 或非 JSON**　請使用最終 HTTPS 正式網址，確認網站支援 `/wp-json/wp/v2/` 路由。連接器不跟隨轉址。
- **OAuth 失敗**　核對對外網域、完整回呼網址和瀏覽器 Cookie。若服務重啟或註冊過期，請重新新增連線。

## 測試與打包

```sh
npm test
npm run bundle -- --dry-run
npm run bundle
```

測試用模擬 WordPress 和本機 MCP，無須真實帳密。打包命令會在新的 `dist/bundle-*` 目錄安裝鎖定的依賴，透過 npm 執行 MCPB CLI，產出 `my-wordpress-connector.mcpb`。只分享安裝包。未簽章的安裝包是否可匯入取決於用戶端政策。
