# 發文規則（文章頁、Blog、WordPress）

要把稿子放到支援分類標籤的地方（網站文章頁、Blog、WordPress）時，`my-editor` 載入這份。寫作規則仍照 [`blog-writing-rules.md`](blog-writing-rules.md)、[`seo-writing-rules.md`](seo-writing-rules.md)、[`geo-writing-rules.md`](geo-writing-rules.md)。

標記：**〔Ann〕**＝Ann 明說；**〔現況〕**＝2026-12-22 唯讀查到的站上狀況；**〔補充〕**＝Claude 補的建議。

## 一、必做〔Ann〕

1. **分類與標籤**：支援分類標籤的發文位置，一定要建立並指派，不能漏。
2. **網址**：WordPress slug 或文章網址路徑**翻成英文**。
3. **摘要**：一定要寫，符合 SEO／GEO 規則。
4. **清快取**：發佈或更新已公開的文章後，有快取就清掉；Cloudflare 帳戶裡有該網域時，相關網址的快取一併清掉（第九節）。
5. **提交 Google**：發文時查 Search Console 有沒有該網域；**新增**的文章發佈後自動提交（第十節）。
6. **封面與列表圖**：發文的地方（不限 WordPress）支援封面、精選圖片或列表圖時，依內文產生一張並放上去（第十一節）。

## 二、權限界線

- **發佈（狀態 `publish`、排程）一定要 Ann 同意**。
- Ann 要求發文時，才寫入 WordPress，且只動那一篇與它需要的新詞彙；預設存**草稿**（`draft`）。〔補充〕
- 平常查資料一律唯讀。不刪文章、不刪詞彙、不改既有詞彙的名稱或 slug、不改其他文章。〔補充〕
- 目前連線是管理員權限；建議之後改用低權限專用帳號。〔補充〕

## 三、分類

1. 先查站上既有分類（`core-experimental/terms-query`，`taxonomy: category`），**沿用既有的**；沒有合適的才新建，名稱照站上語言，**slug 用英文**。
2. 一篇選 1 個主分類，必要時加 1 個。〔補充〕
3. **不要留「未分類」**。
4. 〔現況〕多數分類掛在 `Blog` 之下；另有 `威得札記`（`weide-notes`），子分類 `中小企業卡點`（`sme-pain-points`）、`心得札記`（`reflections`）。抽查的 3398 是「未分類」。哪一類文章放哪個分類拿不準時問 Ann。

## 四、標籤

1. 先查既有標籤（`taxonomy: post_tag`，有多頁要翻完），沿用既有寫法；缺的才新建，**slug 用英文**。
2. 一篇 3–6 個。〔補充〕
3. 一個詞一個標籤：不把多個詞用分號或逗號黏成一個，不建單一字母或符號。
4. 不建意思重複的詞（例如已有 `AI Agent` 就不再建「AI 代理」）。
5. 〔現況〕站上 381 個標籤裡有上述這類雜訊（如 `A`、`G`、`?`、整串黏在一起的詞、`AI 工具` 與 `AI工具` 並存）。**清理是另一件事，沒有 Ann 要求不動**。

## 五、網址（slug）

- 把標題意思翻成英文，小寫、連字號分隔、3–6 個字，不用拼音。〔Ann／補充〕
- 新建的分類、標籤 slug 同樣用英文。〔Ann〕
- **已發佈文章的網址不改**，改了舊連結會斷；Ann 要改時先提醒要做轉址。〔補充〕
- 建立後回讀確認 slug（撞名時系統會自動加尾碼）。〔補充〕

## 六、摘要與 meta description

- WordPress **摘要（excerpt）一定填**；Yoast 的 **meta description** 一併填，兩者可相同。〔Ann／補充〕
- 第一句直接回答「這篇是什麼、解決什麼」，含主要關鍵字，不堆砌。〔SEO／GEO〕
- 能單獨讀懂：寫出主詞，不以「這個」「它」開頭。〔GEO〕
- 中文建議 60–80 字。〔補充〕
- 不寫內文沒有的事實或數字。
- 社群札記原文轉貼到部落格時也要寫摘要，摘要用平實白話，不帶刻意錯字與 emoji。〔補充〕

## 七、工具能做什麼〔現況，2026-12-22 查能力清單與欄位〕

| 事項 | Composio WordPress 能力 |
|------|--------------------------|
| 建立／更新文章（標題、內文、摘要、slug、狀態、日期、作者） | `core-experimental/content-create`、`content-update` |
| 新建分類、標籤 | `core-experimental/term-create` |
| 上傳圖片到媒體庫（含 alt） | `core-experimental/media-upload`、`media-update` |
| 查分類、標籤 | `core-experimental/terms-query`、`ai/get-post-terms` |
| meta description、SEO 標題 | `yoast-seo/update-post-seo-data` |
| **把分類、標籤指派給文章** | **沒有欄位可設**，走 WordPress 後台 |
| **設定精選圖片** | **沒有欄位可設**，走 WordPress 後台 |

- 走後台要用 Ann 已登入的瀏覽器；沒登入就請她登入，不代打密碼。
- 後台也做不了時，**明說哪幾項沒完成**，列出要她選的分類與標籤，不說「已發文完成」。
- 能力清單會變，動手前用 `COMPOSIO_SEARCH_TOOLS` 與能力查詢再確認。

## 八、發文前後檢查

1. 分類不是「未分類」，標籤 3–6 個、沒有重複或黏在一起的詞。
2. slug 是英文。
3. 摘要與 meta description 已填。
4. 圖片有 alt、封面與列表圖已依第十一節放上（或明說待 Ann 設）。
5. 狀態正確：沒有 Ann 同意就不是 `publish`。
6. **寫入後回讀**文章、分類標籤與 SEO 欄位，回報實際值與沒完成的項目。
7. 公開內容有變時，網站與 Cloudflare 快取已清（第九節）。
8. 新文章已提交 Search Console（第十節），沒做到的部分已說明。

## 九、發佈後清快取〔Ann〕

只有公開內容有變（發佈、更新已發佈的文章、改網址或分類標籤）才需要；存草稿不用。

**要清的網址**〔補充〕：文章網址（改過網址時新舊都要）、首頁、Blog 列表頁、該篇的分類與標籤彙整頁、`/feed/`、網站地圖。

**順序**〔補充〕：先清網站自己的快取，再清 Cloudflare，免得 Cloudflare 又抓到舊頁。

1. **網站快取**：〔現況〕vector.cool 回應標頭有 `x-litespeed-cache`（主機是 Plesk）。到 WordPress 後台的快取功能清掉該篇與相關頁；後台找不到清除功能時，明說沒清。
2. **Cloudflare**：〔現況〕帳戶裡有 `vector.cool` 這個網域（2026-12-23 唯讀查到）。用 Cloudflare 連線**依網址清除**（`POST /zones/{zone_id}/purge_cache`，body 為 `{"files": [...]}`）；網址多就分批。
3. 其他網域發文時，先查帳戶裡有沒有那個網域；沒有就略過並說明。
4. 清完重新讀取公開網頁，確認內容是新的，回報清了哪些。

**界線**〔補充〕：只清快取。不用 `purge_everything`（要整站清先問 Ann），不改 DNS、快取規則或任何 Cloudflare 設定，不刪任何連結或內容。

## 十、提交 Google Search Console〔Ann〕

每次發文都先查網域；只有**新增文章且已公開**才提交。草稿不提交，排程文章等實際公開後再做，更新舊文不提交〔補充〕。順序在清快取（第九節）之後。

1. **查網域是否存在**：用 Composio `GOOGLE_SEARCH_CONSOLE_LIST_SITES` 找該網域的資源（`sc-domain:網域` 或 `https://網域/`），後面照回傳字串原樣使用。〔現況〕`https://vector.cool/` 已存在，Ann 是擁有者（2026-12-23）。
2. **找不到**：明說沒提交並問 Ann；不自行新增資源或做擁有權驗證（要改 DNS 或網站檔案）。〔補充〕
3. **重送網站地圖（自動）**：`GOOGLE_SEARCH_CONSOLE_SUBMIT_SITEMAP`。〔現況〕已登錄 `https://vector.cool/sitemap_index.xml`。
4. **要求建立索引（自動）**：先用 `GOOGLE_SEARCH_CONSOLE_INSPECT_URL` 查該文章網址；尚未收錄就用 Ann 已登入的 Chrome，在 Search Console 的網址審查按「要求建立索引」，一篇按一次。沒有可用的瀏覽器、要登入、出現驗證或額度用完時停下，回報並附審查結果連結。
5. **回報**：分開寫網站地圖是否送出、有沒有按要求建立索引。**提交成功不等於已收錄**，不要說「已收錄」。

不用 Google Indexing API：官方限定只給含 `JobPosting` 或 `BroadcastEvent` 的頁面（[Indexing API](https://developers.google.com/search/apis/indexing-api/v3/quickstart)）；一般文章用網站地圖與網址審查（[官方說明](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl)）。

## 十一、封面與列表圖〔Ann〕

適用所有發文平台，不限 WordPress；平台沒有這類欄位就略過並說明。

1. **何時做**：新文章，或舊文沒有封面時。Ann 有給圖就用她的；已有封面不換，除非她要求。〔補充〕
2. **依內文產生**：讀完全文，挑一個主題畫面寫成生圖 prompt。預設圖上不放字（生成的文字容易亂碼），不畫真實人物、他人商標或角色。〔Ann／補充〕
3. **產生方式**：載入 `my-workflow` 的 skill `my-image-generation`（本機 Codex CLI，或 Ann 已登入的 ChatGPT／Gemini）。付費服務要先說費用、經她同意。兩條路都走不了就交出 prompt 並明說沒產圖。〔補充〕
4. **規格**：比例照該平台封面與列表版位（先看站上既有文章的圖；看不出來用 1200×630），重要內容置中，免得列表裁切。存圖用英文檔名，alt 描述畫面。〔補充〕
5. **放上去**：上傳媒體庫後設為封面／列表圖。〔現況〕WordPress 能力清單可上傳，但沒有指定精選圖片的欄位，要用 Ann 已登入的瀏覽器到後台設。
6. **確認**：回讀文章頁與列表頁看圖有出現；發佈前把圖連同草稿給 Ann 看。已公開文章換圖後照第九節清快取。
