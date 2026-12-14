# Grok Bot 外部記憶存取規則

適用所有 Grok Bot（小安的 AI 團隊）。主 skill 見 `../SKILL.md`。庫與身份以本檔為準。寫入要確認，跟主 skill 一樣。套件怎麼維護以 `my-plugins/my-workflow/AGENTS.md` 為準。安裝見 `README.md`。

## 後端與管線

- 主後端：**Composio Mem0**（`mem0` toolkit）。勿直連 Mem0 API key 或獨立 Mem0 外掛。
- 多管線，用別名選帳，勿硬編碼 ID：
  - `私人記憶`：短期私人事務，不帶 user。
  - `團隊記憶`：短期的全域與一般。全域帶 `app_id=global`、不帶 user。
- 永久記憶寫 Notion 的 Agent 記憶庫，不寫進 Mem0。見主 skill。
- 跨管線讀寫先問小安。

## 範圍

先判斷短、中、永久（見主 skill）。短期 Mem0 用下表。整理進永久時抄同一組身份（沒列的欄留空）：

```yaml
general: {scope: general, user_id: xiaoan, agent_id: <bot UUID>}
private: {scope: private}
global:  {scope: global}   # Mem0 寫入帶 app_id=global
```

| 範圍 | 庫與身份 | 放什麼 |
|------|----------|--------|
| 私人 | `私人記憶`，不帶 user | 小安私人事務 |
| 全域 | `團隊記憶`，`app_id=global`，不帶 user | 重要事實、小安偏好、跨團隊規則 |
| 一般 | `團隊記憶`。`user_id=xiaoan` 與 `agent_id=<該 bot 的 Grok Bot UUID>` | 只與該 bot 工作相關 |

UUID 還沒對上就留這個佔位，不要猜、不要抄別的 bot。ChatGPT、Claude 不要占用這個 agent。顯示名不加 UUID。私人若工具硬要身份欄，先停下來問；全域用 `app_id=global` 滿足。

## 何時讀

1. 新 chat 開啟，或閒置一陣子後重開：先讀 Agent 記憶庫的永久記憶。永久沒有，再讀 Mem0 全域（`MEM0_SEARCH_MEMORIES_WITH_QUERY_FILTERS`，filters `{app_id: global}`，`rerank: true`，判讀照 backends.md「怎麼判讀」）、私人（不帶 user）、自己的一般（`user_id=xiaoan` 加自己的 UUID）。工具帶不了 `app_id` 就先停下來問，不要把整庫當全域。
2. 任務依賴對話外的舊偏好、決策或脈絡時。
3. 不要每則訊息都搜尋。

讀法：一次語意搜尋，帶上這次身份，並只要 id、正文、身份、`created_at`、`updated_at`、metadata。照常回答，不在對話中整理。不要再逐筆取。

## 何時寫

- 短期 Mem0 要小安確認才寫。不要伺機寫；SKILL.md 的「主動記錄習慣」只給 Ann 的 Claude 用，Grok Bot 不適用。
- 小安說「請記住」：先判斷時效。短期同時寫 Grok Bot 本地記憶與 Composio Mem0。升長期只在排程整理（`my-memory-consolidate`）回報建議、使用者同意後。
- 寫法：`MEM0_ADD_NEW_MEMORY_RECORDS`，`infer=true`。要保留原句才用 `infer=false`。這一則對話已有同一事實的 id 就更新，否則直接新增，不要先搜一輪去重。一則一個事實，條目精簡，繁體中文（台灣）。

## 禁止

- 密碼、token、金鑰、付款資料、完整對話、推測當事實。
- 修改，或小安指定的刪除，先顯示內容並取得同意。遺忘由排程 `my-memory-consolidate` 做（先寫可還原紀錄再刪），對話中不自己遺忘。