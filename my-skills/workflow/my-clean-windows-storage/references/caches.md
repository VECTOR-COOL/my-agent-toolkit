# Windows 快取辨識與保留清單

表內路徑只用來找候選。先從工具設定或實際安裝位置確認所屬程式、使用者與設定檔。可能有自訂路徑、不同版本或多個瀏覽器設定檔。只列出該次找到的精確目標。

## 套件與開發工具

| 類別 | 如何確認 | 保留與跳過條件 |
|---|---|---|
| npm | 用 `npm config get cache` 找實際位置，分開估算 `_cacache` 和 `_npx`。前者核對內容與索引結構。 | 授權清下載快取不含 npx 執行環境、全域安裝或專案依賴。清除後可能需聯網。 |
| npx | 逐個核對 `_npx` 下的工具環境、套件清單、位置和最近使用時間。比對執行中的 Node、開發伺服器及 MCP 工具，只在本機比對程序參數。 | 正在使用、無法判斷占用、有非預期資料或連結的環境整組跳過。不要輸出完整命令列。 |
| Python uv | 先用 `uv cache dir` 核對目標。整個快取均獲授權時才用 `uv cache clean` 指定已核對的快取路徑，尊重使用中檢查。 | 不加 `--force`。保留 `.venv`、已安裝的工具與 Python 版本。若環境以符號連結依賴快取，先保留。硬連結會影響實際回收量。 |
| Vite | 在已確認的專案 `node_modules/.vite` 下分開量測 `deps` 和 `deps_temp_` 開頭的暫存子目錄。核對最後寫入及產生的 JS、來源對照檔與套件描述檔。 | 開發伺服器或建置仍在執行、無法判定所屬專案時，整個相關目錄跳過。否則只列已確認的舊暫存，保留 `deps`、近期寫入、未辨識檔案與其他依賴。 |
| VS Code | 在已確認的使用者資料夾區分 `CachedData`、`Code Cache` 和 `CachedExtensionVSIXs`。唯讀檢查安裝快取內的封裝是否含 `extension/package.json`，不解壓執行。 | 保留無法驗證的封裝、離線唯一安裝來源、已安裝擴充套件、`User`、`workspaceStorage`、`globalStorage` 和狀態資料庫。更新或安裝期間跳過。 |
| 其他工具 | Yarn、pnpm、pip、Composer、Gradle 優先使用工具提供的快取查詢與清理功能。確認 `.wrangler/tmp`、框架測試快取或專案 `.cache` 的建立者及用途。 | 區分共用套件儲存區與可丟棄的下載檔。保留 Wrangler 本機狀態、資料庫、Gradle 設定及安裝中的工具。 |

若要移除整個 `node_modules`，另列為可重裝依賴，確認 lockfile、套件來源與私有套件可用，另取授權。不能把同一份 Vite 快取同時計入依賴與快取。

## 瀏覽器、網站與混合暫存

- Chrome、Edge 依設定檔分列 `Cache` 與 `Code Cache`。優先用能限定設定檔且只清快取的內建功能。若只能直接操作檔案，等待對應程式和背景程序關閉再處理；正在使用就跳過，不能只憑單檔未上鎖判定安全。
- 保留 Cookies、登入、密碼、書籤、歷史紀錄、擴充套件、Local Storage、IndexedDB、離線網站資料與整個設定檔。不要為了清快取重設瀏覽器。
- WAMP、WordPress、Laravel 只列經確認的執行期位置，如 `wp-content/cache`、站台 `content/cache`、`storage/framework/cache`。保留上傳檔、備份、工作階段與目錄保護檔。排除 `vendor/.../Cache`、`src/.../Cache`、`wp-includes/.../Cache` 和外掛內的程式碼。
- `%TEMP%`、剪輯軟體快取和雲端硬碟資料可能混有復原檔、專案副本或未同步變更。依產生來源、用途與最後寫入分組。找不到證據就只報占用，不整包清空。
