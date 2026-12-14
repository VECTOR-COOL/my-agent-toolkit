# 記憶後端細節

主流程與身份在 [SKILL.md](../SKILL.md)，欄位格式在 [schemas.md](schemas.md)。實際讀寫後端時才讀。

## 選後端

完整值只放**一個主後端**；跨後端先說明。例外是長期：完整值在 Agent 記憶庫，Mem0 另留索引（`tier=long`）讓語意搜尋搜得到。記憶是索引與脈絡，不取代 Git `docs/`。

| 後端 | 何時用 | 入口 |
|------|--------|------|
| **Agent 記憶庫** | 永久記憶完整值 | [Agent 記憶庫](https://app.notion.com/p/74fc3fcecfc04102a62b75c314bcd132)；`collection://b32ed069-fadc-4cf3-9c64-4a2e5a8255e7` |
| **Mem0 `私人記憶`** | 短、中期私人事務與私人長期索引 | Composio 別名，勿硬編碼 ID。不帶 user |
| **Mem0 `團隊記憶`** | 短、中期全域與一般及其長期索引 | 先 Composio；無則 Mem0 MCP。全域帶 `app_id=global`、不帶 user；一般才帶身份 |
| **Notion Memory** | Notion 個人摘要，不是永久記憶或私人庫 | `notion-memory-search`；先讀 `notion://docs/memory`；沒工具就跳過 |

組織知識庫（SOP、研究全文）走 `my-notion` + 專案 `notion.knowledge_db`，不與 Agent 記憶庫混用。

## Agent 記憶庫（Notion）

永久記憶，短期不寫這裡。

- **查**：(a) Mem0 命中 `tier=long`：用隔離鍵找那頁讀 `目前值`；找不到或 `狀態` 不是 `有效`，回報不一致並問使用者，不自己補寫。(b) 沒命中或不夠：用下方 `notion_filter` 過濾，禁整庫拉。
```yaml
notion_filter:
  狀態: 有效
  AI 可用: true
  scope: <依身份>          # 加 user_id、agent_id 同條件
  also: {scope: global, user_id: ""}   # 可一併讀全域列
```

- **寫**：欄位與值只用 schemas.md。寫入並讀回成功後在 Mem0 留索引；沒索引的舊頁面查到時補。從短期升進來（排程建議經使用者同意）先去重合併，再更新同一隔離鍵：先對新鍵 `scope|user_id|agent_id|記憶鍵`，沒有再對舊鍵 `user_id|agent_id|記憶鍵`，對到就更新那一筆，不改寫既有列。
- 敏感度高於「一般」時謹慎寫入。工具細節見 [`my-notion`](../../my-notion/SKILL.md)。

## Mem0

**通路（依序）**：

1. **Composio**：搜 `mem0` toolkit；ACTIVE 時用別名 `私人記憶`／`團隊記憶` 選帳。
2. **Mem0 MCP**：Composio 沒接上、要重新登入或失敗時，先說 Composio 失敗，再在 MCP 目錄找 `mem0` namespace（或含 search／add／update／delete memory 的工具），先讀 schema 再呼叫。
3. 皆無或失敗 → 說哪條失敗。短期就回報無法使用，不改寫進永久庫。

**空間與身份**：`私人記憶`＝短期私人（與 Grok Bot 同庫）；`團隊記憶`＝全域與一般：全域靠 `app_id=global`，一般靠 `user_id`（Grok Bot 加 `agent_id`）分開。跨庫先問。語意搜尋優先；只用不猜的正式工具與參數；不靜默切 scope。

**配額與速度**（免費方案，額度以 [Mem0 定價頁](https://mem0.ai/pricing) 為準，**需確認**）：

- 每題只搜一次，不拆多次、不逐筆補讀、不列整庫。一般搜尋（`mem0_search`）不 `rerank`；filters 搜尋（全域與合併）要帶，見下：

```yaml
mem0_search:
  query: "<原話> <同義詞1> <同義詞2>"   # 合成一句
  top_k: 5                            # 通常 5～10
  user_id: <依身份>                    # 一般才帶；全域改用下方 mem0_search_global
  fields: [id, memory, user_id, agent_id, created_at, metadata]
```

全域查法：Composio 的 `MEM0_PERFORM_SEMANTIC_SEARCH_ON_MEMORIES` 必須帶 `user_id`／`agent_id`／`run_id` 其一，查不到全域，改用 `MEM0_SEARCH_MEMORIES_WITH_QUERY_FILTERS`：

```yaml
mem0_search_global:
  tool: MEM0_SEARCH_MEMORIES_WITH_QUERY_FILTERS
  query: "<原話> <同義詞1> <同義詞2>"
  filters: {app_id: global}
  top_k: 5
  rerank: true        # 重新排序，相關的排前面
  threshold: 0.5
  fields: [id, memory, user_id, agent_id, app_id, created_at, metadata, score]
# 一般與全域都要時合成一次，不分兩次搜（rerank、threshold 照帶）：
# filters: {OR: [{user_id: <依身份>}, {app_id: global}]}
```

**怎麼判讀**（2026-12-14 實測）：

- `rerank` 有效：沒帶時舊條目常排前面，帶了相關的排第一。
- `threshold` 擋不掉低分結果：回傳的 `score` 是重排後的分數，0.1 多的照樣回來。所以**自己看分數**：`score` ≥ 0.5 才算命中；全部 < 0.5 就當沒命中，直接轉 Agent 記憶庫 `notion_filter`，不降門檻重搜。
- 不用 `keyword_search` 當退路：中文實測找不到對的條目。
- 分數只用來判斷有沒有命中，不是權重；命中後仍要讀內文確認真的回答了問題。

- Mem0 MCP 沒有 filters 搜尋時，用它能帶 `app_id` 的搜尋；連 `app_id` 都帶不了就停下來問，不把整庫當全域。
- 寫全域：`MEM0_ADD_NEW_MEMORY_RECORDS` 帶 `app_id=global`，不帶 `user_id`、`agent_id`（新增工具至少要一個 id，`app_id` 就是全域那一個）。
- 回答自足就不搜；同一對話沿用前次結果。
- 寫入批次：同組 metadata 更新一次、重複 id 一次批次刪；不為「確認寫成」再搜。
- 儲存靠遺忘與去重壓低；長期只留索引不留複本。命中率靠索引正文的摘要與關鍵字（schemas.md），不靠多搜。

**寫改刪**：短期 `infer=true`，由 Mem0 擋完全相同的句子；同一對話已有同一事實的 id 就更新，否則直接新增。單一耐久事實寫完要驗證。使用者指定的改或刪先顯示並取得同意。推測不當事實。去重、加權、遺忘由排程 agent 的 `my-memory-consolidate` 做。

**整理計數**（排程維護，對話中只讀不改）：`metadata` 格式見 [schemas.md](schemas.md)；`long` 不加權、不遺忘、不合併；存放時間用 `created_at`，沒有就不遺忘。新增工具若沒有 metadata 欄，寫入成功後再更新，不另開一筆。
