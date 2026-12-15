# my-wordpress-connector

透過 [OpenAPI 3.1](openapi.json) 直接呼叫 WordPress REST API。可驗證身分、搜尋和讀取已發布的文章與頁面。使用 OpenAPI 只需要現有的 WordPress HTTPS 網站與相容用戶端，無須架設 MCP Server、安裝 WordPress 外掛或執行 Node.js。

## Codex 直接安裝

Marketplace 安裝識別碼為 `my-wordpress-connector@my-agent-toolkit`，Codex 的 MCP 註冊名稱為 `my-wordpress-rest`。Codex 以 stdio 啟動本機程序，透過 HTTPS 直接呼叫 WordPress REST API。授權視窗僅用於設定帳密，資料查詢無須經過 Site。

### 從舊版升級

若已透過 marketplace 安裝 `wordpress-connector@my-agent-toolkit`，請先更新 marketplace，安裝新識別碼，確認新外掛已啟用後移除舊識別碼。變更識別碼後，原安裝無法自動切換。

執行新版安裝程式的 `--register-only` 會先註冊並核對 `my-wordpress-rest`，再移除由本安裝程式建立的舊 `wordpress-rest` 註冊。升級沿用原有 `$CODEX_HOME/wordpress-rest/connection.json`，不複製帳密。請保留這個檔案，直到解除安裝。工具名稱如 `wordpress_connect` 與 `wordpress_verify_connection` 維持不變。

### 連線時輸入

本機需安裝 Node.js 22.13 以上、npm 和 Codex CLI。Windows 雙擊 `scripts/install-codex.cmd`，macOS 開啟 `scripts/install-codex.command`，或執行 `node scripts/install-codex.mjs --register-only`。直接開啟啟動檔只會註冊或更新工具並保留現有設定。

開新對話要求「連接 WordPress」，Codex 透過 `wordpress_connect` 發出授權視窗請求。允許開啟後，在同一張表單輸入網站網址、帳號與應用程式密碼（保留空格），按「連線」。成功才儲存，失敗可直接修改。換站時需重新填寫帳密。請勿在對話輸入密碼。

視窗使用 MCP URL elicitation。連接器只在授權期間監聽 `127.0.0.1` 的隨機連接埠，成功、取消或五分鐘後關閉。瀏覽器必須能存取同一台電腦的回送位址。雲端 Codex 和使用者瀏覽器在不同電腦時，無法直接用這個本機視窗。已測試 Linux Codex app-server 的授權請求及 Chromium 模擬站點，原生用戶端顯示方式未驗證。

### 安裝時輸入

在執行 Codex 的電腦上準備 Node.js 22.13 以上、npm 和 Codex CLI，確認終端機可執行 `codex mcp list`。如需在終端機立即設定帳密，從本目錄執行下列指令。

```sh
node scripts/install-codex.mjs
```

依提示輸入 HTTPS 網站網址、WordPress 帳號、應用程式密碼（可含空格，終端機隱藏輸入）。安裝程式向指定網站驗證登入，安裝鎖定的相依套件並透過 `codex mcp add` 註冊 `my-wordpress-rest`。驗證失敗時不會取代原連線。無需設定 GPT Actions 或部署 Site。

在同一台電腦以同一個 Codex 設定目錄開新對話，輸入「用 my-wordpress-rest 驗證連線並列出最近五篇文章」。可用 `codex mcp get my-wordpress-rest` 核對設定。註冊只適用該 Codex 環境，不會跨電腦同步。雲端主機還需要網站的網路存取權。

- 網址由你指定。可在提示時輸入，或傳入 `--site https://example.org/blog` 預填網址。兩種啟動檔都接受相同參數。`--dry-run` 唯讀檢查，`--force` 重新設定此安裝程式建立的連線。
- `--register-only` 僅註冊或更新工具，保留現有連線。初次註冊可略過網址，或用 `--site` 預填下次互動設定時的網址。`--register-only --force` 可清除尚未填寫帳密的預填網址，已有帳密時仍會保留原設定。
- 全新安裝的設定檔在 `$CODEX_HOME/my-wordpress-rest/connection.json`，預設為使用者家目錄的 `.codex/my-wordpress-rest/connection.json`。帳密以明文保存在本機，Unix 檔案權限為 0600，Windows 使用個人資料夾的存取權。只在可信任的個人環境使用，勿分享設定目錄，勿將其放進版本庫。
- 移除時先在 WordPress 撤銷專用密碼，執行 `codex mcp remove my-wordpress-rest`，再移除個人設定目錄中的 `my-wordpress-rest` 資料夾。從舊版升級者也需移除原安裝保留的設定檔。
- 已以 Linux Codex CLI、模擬站點驗證。Windows、macOS、桌面版和真實站點未驗證。

## OpenAPI 快速設定

1. 在 WordPress 後台「使用者 → 個人資料 → 應用程式密碼」為這個連接器建立專用密碼。建議使用最低權限的專用帳號，每個用戶端各建一組。
2. 解壓 REST 安裝包，在自己的瀏覽器開啟 `wordpress-setup.html`。輸入下列三個欄位。設定頁離線運算，沒有連線測試或帳密儲存功能。
3. 按「複製規格」或「下載 JSON」，匯入 Agent 的 OpenAPI 設定。檔案含指定站點網址，不含帳號、密碼或認證值。
4. 在 Agent 的安全設定欄位另外設定 **HTTP Basic**。完成後執行 `verifyWordPress`，確認回傳的使用者 ID 和顯示名稱。公開文章可能允許匿名存取，單看文章清單無法確認登入。

| 欄位 | 範例或格式 |
| --- | --- |
| 網站網址 | `https://example.org/blog`，保留子目錄，移除 `/wp-admin`，接受結尾的 `/wp-json/` |
| 帳號 | WordPress 使用者名稱，保留中間空格 |
| 應用程式密碼 | 可整串貼入，設定頁會去除分組空白。請勿使用一般登入密碼 |

**只有原始碼時**，可以直接把 [openapi.json](openapi.json) 的 `servers[0].url` 改為你的站點 REST 根網址，例如 `https://example.org/blog/wp-json/wp/v2`。範本的 `example.invalid` 無法連線。需要設定頁時，可用 Node.js 22.13 以上執行 `node scripts/setup.mjs`，開啟 `dist/wordpress-setup.html`。重新產生時加上 `--force`。

## ChatGPT、Muse 和其他 Agent

| 使用環境 | 設定方式 | 狀態 |
| --- | --- | --- |
| ChatGPT 自訂 GPT | 在 GPT 編輯器的 Actions 新增動作，貼上 Schema。在 Authentication 選 API Key 和 Basic，若介面會自動加上 Basic 前綴，貼入「複製 Base64」的值。按設定頁的「複製 GPT 指示」貼到 Instructions，分享權限選「僅限本人」。 | 未驗證，需有建立 GPT Actions 的權限 |
| Muse 或其他支援 OpenAPI 的 Agent | 匯入產生的 JSON，選 HTTP Basic。請依實際版本確認是否支援規格匯入與認證方式。 | 未驗證 |
| 支援命令列的本機 Agent | 使用下方的 REST CLI，可直接執行，不用安裝 npm 套件。 | 已用模擬站點測試 |
| 只支援 MCP 的用戶端 | 另見[選配 MCP 轉接器](adapters/mcp/README.md)。 | 產品實機未驗證 |

自訂 GPT **Actions** 和 ChatGPT **Apps** 的連接方式不同。此處的 REST 規格適用於 Actions。安裝 marketplace plugin 只會載入操作指引，API 連線仍由用戶端設定。

### 選擇正確的認證格式

- **分開的帳號、密碼欄位**　直接填使用者名稱與去除分組空白的應用程式密碼，由用戶端編碼。
- **Basic 單一金鑰欄位**　若用戶端會加上前綴，使用「複製 Base64」。編碼內容是 UTF-8 的 `帳號:去空白後的應用程式密碼`。
- **自訂 Authorization 標頭**　使用「複製含 Basic 前綴的值」。確認只出現一次 `Basic `。

認證值可還原成帳密。請勿貼入對話、工具參數、Schema 或版本庫。使用後清空欄位與剪貼簿歷程。只把連線設定交給可信任的服務，避免公開分享或發佈帶有個人權限的 GPT。停用時回 WordPress 撤銷密碼。OpenAPI 只描述 GET 操作，應用程式密碼本身仍繼承帳號權限。

## REST 操作

所有路徑均相對於 `/wp-json/wp/v2`。使用指定站點的正式 HTTPS 網址，確保 REST API 和應用程式密碼已啟用。

| operationId | GET 路徑 | 用途 |
| --- | --- | --- |
| `verifyWordPress` | `/users/me` | 用 `_fields=id,name` 驗證身分 |
| `searchWordPress` | `/search` | 用 `search` 搜尋，限定 `subtype=post,page`，回傳數字 ID、類型、標題及連結 |
| `readPosts` | `/posts` | 取得已發布的文章，使用 `include` 指定一篇 |
| `readPages` | `/pages` | 取得已發布的頁面，使用 `include` 指定一頁 |

清單預設取十筆。全文查詢請指定 `include`、`status=publish` 和 `_fields=id,status,title,link,content`。忽略受保護的內容。操作範例為「先確認我的 WordPress 登入身分，列出最新五篇文章並附上連結」。

若回傳 401 或 403，檢查帳號、認證值、權限及代理是否傳遞 Authorization。若回傳 404 或 HTML，確認網站子目錄、固定網址與 REST 路由。瀏覽器直接呼叫跨網域 API 還需要站點允許該來源的 CORS。

## 選用本機 REST CLI

Node.js 22.13 以上。將下列環境檔放在版本庫外，限本人讀寫。以雙引號包住完整值，填入實際資料。

```dotenv
WP_URL="https://example.org/blog"
WP_USERNAME=""
WP_APPLICATION_PASSWORD=""
```

從本目錄執行，程式直接連到站點，執行後結束。

```sh
node --env-file=/absolute/private/wordpress.env src/rest.mjs verify
node --env-file=/absolute/private/wordpress.env src/rest.mjs search "最新消息"
node --env-file=/absolute/private/wordpress.env src/rest.mjs fetch post:42
```

CLI 使用 `post:42` 或 `page:42` 區分內容類型，OpenAPI 的 `include` 直接傳數字。CLI 不會跟隨轉址，也不接受任意網址當工具參數。

## 開發驗證

執行 `node --test test/rest.test.mjs` 可單獨驗證 REST，不需要安裝相依套件。若要連同選配 MCP 測試，執行 `npm ci --ignore-scripts` 和 `npm test`。測試只使用模擬資料。
