# 記憶資料格式

讀寫 Mem0 或 Agent 記憶庫前先讀這份。欄位名、型別、選項都以此為準。沒列出來的欄位不要自創，選項不要自造。

判斷與去重見 [SKILL.md](../SKILL.md)、[backends.md](backends.md)。整理由獨立 skill `my-memory-consolidate` 在排程執行。

## Mem0 一筆記憶

讀到的物件長這樣（以長期索引筆為例；欄位沒列的不要自創）：

```yaml
id: mem_abc123            # 更新、刪除用這把
memory: "[長期] 公司在台北 #公司地址 #辦公室 #address → notion:general|claude||company.address https://www.notion.so/..."
user_id: claude           # 沒有就當這筆不帶 user
agent_id: null            # 沒有就當這筆不帶 agent
created_at: 2026-10-01T08:00:00Z   # 存放起點
updated_at: 2026-11-20T08:00:00Z   # 最後一次更新（命中加權、合併、降權）；排程用它算閒置天數，沒有就用 created_at
metadata:                 # 新寫只用這兩個鍵；舊筆若有其他鍵（如 scope）更新時照原樣保留；沒有或 {} 時當 {weight: 1, tier: short}
  weight: 3               # 整數；舊值 normal 當 1、high 當 3
  tier: long              # short | mid | long；long 是長期索引，完整值在 Notion
categories: [work]        # 平台自己加的分類，不是權重也不當層級
```

一次搜尋就帶回 `id`、`memory`、`user_id`、`agent_id`、`app_id`、`created_at`、`updated_at`、`metadata`（filters 搜尋加 `score`）。不要為了補這些欄再取單筆。搜尋分數不是權重。

不要寫 `expiration_date`。它只讓搜尋隱藏，資料仍佔儲存，也會讓這筆以後查不到、因而刪不掉。遺忘是刪除該筆 Mem0。

長期索引筆的正文固定格式：`[長期] <一句摘要> #<關鍵字> → notion:<隔離鍵> <頁面連結>`（見上例）。

- 摘要一句、40 字內，用使用者平常問的講法寫（「公司在哪」比「企業註冊地」容易被搜到）。
- 關鍵字 2～5 個，抄 Notion 那頁的 `關鍵字` 與 `類別`，再補使用者會用的同義詞或英文；Notion 的 `關鍵字` 若是空的，把同一組寫回去。這是語意搜尋命中率的來源，詳細內容不要放這裡，去 Notion 拿。
- 每個 Notion 頁面只對一筆索引，不重複。
- 寫入用 `infer=false` 保留原句；`weight` 沿用升級前的值或 `3`。索引筆不加權、不遺忘。

舊的 `read_count` 不要再加，命中次數直接加在 `weight`（規則見 backends.md「命中加權」）。遺忘與升長期的閥值屬於獨立 skill `my-memory-consolidate`。

**core**：就是 `tier=long` 的長期索引，查詢先查它（backends.md「先查 core」）。不另加 `core`、`priority` 之類的鍵。

更新 `metadata` 會整包覆蓋：把讀到的整個 `metadata` 送回，只改要改的鍵。排程或手動改時送完讀回確認；命中加權只看更新回應，不讀回。

新增若工具沒有 `metadata` 欄，先寫正文，再用該筆 `id` 更新 `metadata`。不要為了塞 metadata 另開一筆。

身份怎麼帶：

| 範圍 | `user_id` | `agent_id` | `app_id` |
|------|-----------|------------|----------|
| 私人 | 不帶 | 不帶 | 不帶 |
| 全域 | 不帶 | 不帶 | `global` |
| 一般 Grok Bot | `xiaoan` | 該 bot 的 UUID | 不帶 |
| 一般 ChatGPT | `gpt` | 不帶 | 不帶 |
| 一般 Claude | `claude` | 不帶 | 不帶 |

全域只認 `app_id=global`，查法見 backends.md `mem0_search_global`。寫私人時工具拒絕空的 `user_id`／`agent_id`，停止並說明。不要改填別的 id 來冒充全域或私人。

## Agent 記憶庫（Notion）

- 頁面：<https://app.notion.com/p/74fc3fcecfc04102a62b75c314bcd132>
- Data source：`collection://b32ed069-fadc-4cf3-9c64-4a2e5a8255e7`

一筆記憶列長這樣。註解是該欄全部可選值，不要自造；`建立時間`、`最後編輯` 由系統寫，不要填。

```yaml
記憶: 溝通偏好                         # 短標題
記憶鍵: personal.communication         # 穩定語意鍵
目前值: 回覆用繁體中文、結論先行         # 合併後的一句事實
隔離鍵: general|claude||personal.communication   # 格式見下方
scope: general        # private | global | general；舊值 agent、conversation 只用於辨認舊列
user_id: claude       # 與來源 Mem0 相同；私人、全域留空
agent_id: ""          # 與來源 Mem0 相同；沒有就留空
agent_name: ""        # 有 agent_id 才填顯示名
層級: profile         # 永久用 profile；另有 log、note
狀態: 有效            # 有效 | 待確認 | 已過時 | 封存；新寫入用 有效
AI 可用: true         # 允許 Agent 使用時勾選
來源: 使用者明示       # 使用者明示 | 使用者確認 | 人工匯入 | AI 推定
優先級: 偏好          # 必須遵守 | 偏好 | 參考
敏感度: 一般          # 一般 | 私人 | 敏感
類別: 回應偏好        # 回應偏好 | 技術偏好 | 設計偏好 | 工作背景 | 工具環境 | 專案偏好 | 決策原則 | 長期目標 | 其他
標籤: [AI 協作]       # 多選：WordPress、內容管理、工作流程、網站維運、工具環境、AI 協作、記憶管理、資料治理、Cloudflare、相容性、遷移、故障排除
關鍵字: 語氣 繁中 回覆格式   # 查詢用，可空
最後確認: 2026-10-31  # 使用者確認當天，可空
Schema 版本: ""       # 沒有新規定就留空
```

隔離鍵用直線 `|` 接起來，空的身份留空段，不要寫成 `null` 或 `-`。

| 範圍 | 格式 | 例子 |
|------|------|------|
| 新列 | `scope\|user_id\|agent_id\|記憶鍵` | 全域 `global\|\|\|personal.communication`；Claude `general\|claude\|\|personal.communication`；Grok Bot `general\|xiaoan\|<uuid>\|editor.role` |
| 舊列 | `user_id\|agent_id\|記憶鍵` | 舊全域常見 `xiaoan\|\|personal.communication` |

去重先對新格式，沒有再對舊格式。對到就更新那一頁。
