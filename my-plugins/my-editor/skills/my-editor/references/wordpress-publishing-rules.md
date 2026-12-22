# 發文規則（文章頁、Blog、WordPress）

要把稿子放到支援分類標籤的地方（網站文章頁、Blog、WordPress）時，`my-editor` 載入這份。寫作規則仍照 [`blog-writing-rules.md`](blog-writing-rules.md)、[`seo-writing-rules.md`](seo-writing-rules.md)、[`geo-writing-rules.md`](geo-writing-rules.md)。

標記：**〔Ann〕**＝Ann 明說；**〔現況〕**＝2026-12-22 唯讀查到的站上狀況；**〔補充〕**＝Claude 補的建議。

## 一、必做〔Ann〕

1. **分類與標籤**：支援分類標籤的發文位置，一定要建立並指派，不能漏。
2. **網址**：WordPress slug 或文章網址路徑**翻成英文**。
3. **摘要**：一定要寫，符合 SEO／GEO 規則。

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
4. 圖片有 alt、精選圖片已設（或明說待 Ann 設）。
5. 狀態正確：沒有 Ann 同意就不是 `publish`。
6. **寫入後回讀**文章、分類標籤與 SEO 欄位，回報實際值與沒完成的項目。
