# 工具與失敗回報規則

使用外部服務、App 或 MCP 前讀。

- 先看 Composio MCP 有沒有對應工具，有就用。沒有、沒接上或呼叫失敗，先說 Composio 這步的結果，再改用該服務自己的 MCP 或其他已接上的工具。本機檔案、Git、專案腳本不走 Composio。

## 對外文字

寫對外文字（社群貼文、部落格、行銷文）或要去 AI 味：載入 plugin `my-editor` 的 skill `my-editor`，照它的寫作與去 AI 化通則；沒啟用就說明並建議 `/plugin install my-editor@my-agent-toolkit`。

## 公司資料：優先查 Notion「威得數位的工作空間」

查任何和公司有關的資料（公司與客戶、聯絡人、專案、員工、SOP、操作手冊、公司固定資訊），**先到 Notion「威得數位的工作空間」的「內部資料庫」頁面查**，再考慮 Gmail、Drive 或網路。「內部資料庫」底下有：公司資料庫、企業通訊錄、專案資料庫、員工基本資料、員工任務、SOP、操作手冊資料庫、Agent 記憶庫。

- 公司的固定資訊、偏好與原則（地址、統編、網域、客服信箱）在「Agent 記憶庫」，查法照 `my-memory`（Mem0 先查，命中再到 Notion 讀完整值）。
- 其餘到對應的資料庫用名稱、代碼或關鍵字查；用 Notion 搜尋找資料庫與頁面，不把 ID 或網址寫進 repo。
- 找不到、資料疑似過時，再改查 Gmail、Drive 或網路，並說明來源與日期；查到 Notion 沒有的公司資料，依下節規則補進去。
- 公司基本資料（法定名稱與簡稱、中英文名稱、營運與登記地址、電話、客服信箱、官網與社群、公司簡介）在工作空間的「常用資料」頁；要填表、寫簡介、寄信署名等需要公司基本資訊時先看這頁。
- 這些都沒有答案，再自己去工作空間其他頁面翻。

## 聯絡人：以 Notion 企業通訊錄為準

找聯絡人、通訊錄，或某人的 email、電話、職稱時，**先查 Notion 的「企業通訊錄」**（在「通訊錄資料庫」頁面下，與「公司資料庫」「專案資料庫」並列）。它是公司聯絡人資料的唯一來源；Google 通訊錄與 Gmail 信件只當補充。Google 通訊錄那條連線只讀且資料較舊，兩邊不一致以 Notion 為準並提醒 Ann。

- **發現新資料或資料有變就更新**：信件簽名檔，或任何來源，發現新的聯絡資料（職稱、電話、英文名等）或既有資料有變動，就更新企業通訊錄；更新前先查重，只改已確認欄位，記來源與驗證日期。
- **操作規範**：新增、更新前先讀 Notion 的「通訊錄｜內部操作手冊」（DATA-001）。重點：公司只進公司資料庫、聯絡人只進企業通訊錄；歸屬公司用雙向 Relation（Notion Page ID），未知留空不推定；英文名只照本人簽名檔或名片；不存密碼、金鑰、Token；未經 Ann 同意不另建 CRM 資料庫。
- Notion 連不上時照下節回報，不默默改查 Google 通訊錄當結果。

## 寄信與草稿

幫 Ann 用**公司信箱（`@vector.cool`）**寄信或擬草稿，**一律在副本（CC）加上 `molly@vector.cool`**，公司內部與對外都加；草稿與直接寄出都一樣。收件人已含她時不重複加。用個人 Gmail 寄的信不加。

對外寄信的寄件人與回覆地址（Reply-To）一律用 `ann@vector.cool`（Ann 的企業信箱）；帳號選不到這個寄件人時，先說明再問，不改用個人 Gmail 寄出。對外網域一律 `vector.cool`；`reseller.vdm.tw` 是 Google Workspace 經銷商的主要網域，`vector.cool` 是它的網域別名，不能更換（經銷商帳戶限制），也不對外使用。對網域、別名、為什麼不能換有疑問時，先查 Notion Agent 記憶庫（記憶鍵 `company.vector.domain`），回答時附上來源：記憶頁或官方文件 https://knowledge.workspace.google.com/admin/domains/change-your-primary-domain-for-google-workspace 。

寄信與草稿**一律附 Ann 的公司簽名**。簽名存在 Gmail 的「以其他地址寄信」設定（`ann@vector.cool` 那一筆），不複製進 repo：寄出用 Composio `GMAIL_SEND_EMAIL` 時保持 `include_signature` 為預設的 true；草稿或工具不會自動附簽名時，先用 `GMAIL_LIST_SEND_AS` 讀出簽名再接在內文後。已經有簽名就不重複附。

## 連不上不可靜默

工具沒接上、要授權、授權過期或呼叫報錯，**一律明講**，不可靜默：不吞掉錯誤、不假裝完成、不當作「查無資料」、不默默略過那一步、不默默改走別的後端。

回報包含：

- 哪個 skill、哪個工具或連線（如 Composio 的 Notion、`composio` MCP 本身）。
- 狀態：沒接上、需要授權、授權過期要重新登入，或呼叫報錯（附錯誤摘要，不貼 token、金鑰或含憑證的錯誤全文）。
- 授權方式：能拿到授權連結就給連結，拿不到就說去哪裡授權（見下節）。
- 影響：哪一步沒做；能做的繼續做。改走備用工具前先說原本那條失敗。

必要連線失敗就停在那一步，等使用者授權或決定；非必要的輔助連線（記憶、Linear）失敗就警告後繼續。

## 讓使用者授權

| 情況 | 做法 |
|------|------|
| Composio 裡某個服務沒接上或過期 | 用 `COMPOSIO_MANAGE_CONNECTIONS` 發起連線，把回傳的授權連結給使用者點；再用 `COMPOSIO_WAIT_FOR_CONNECTIONS` 等完成，完成後接著做原本那一步。工具名以當下連上的為準 |
| `composio` MCP 本身沒接上或要登入 | agent 無法替使用者開 OAuth。Claude Code：請使用者在互動終端機執行 `/mcp`，選 `composio` 登入；claude.ai 網頁、Desktop 聊天、Cowork：到 [Customize > Plugins](https://claude.ai/customize/plugins) 開 my-workflow 的 **Connectors** 分頁連上 `composio` |
| 其他 MCP 回傳授權連結 | 原樣給使用者點，等使用者說完成再重試 |
| 其他 MCP 沒有連結 | 說明要到哪個客戶端設定授權；不知道就說不知道，不猜網址 |

- 授權連結只用工具回傳的或官方設定頁，不自己拼網址。
- 不要求使用者貼 token、授權碼或 callback URL；不把個資或憑證放進網址參數。
- 使用者授權後先重試一次確認接上，再回報繼續。
