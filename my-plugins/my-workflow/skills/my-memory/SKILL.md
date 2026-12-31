---
name: my-memory
description: 先判斷短、中、永久。查記憶先 Mem0 查 core（長期索引），沒命中再搜全部，命中長期索引就到 Notion 讀完整值，沒命中再用 Notion 結構化過濾。對話中只做命中加權（用上的短中期筆 weight+1）；整理（去重、升中期、遺忘）不在對話中做，由排程 agent 跑獨立 skill my-memory-consolidate（另行安裝）；升長期建議須使用者確認，長期完整值在 Notion、Mem0 留索引（tier=long）；穩定身分事實或使用者說永久記住可直達長期。寫入用 infer，不為去重另搜。私人不帶 user；全域帶 app_id=global、不帶 user 與 agent，查全域用 filters 搜尋；一般 Mem0 只有 Grok Bot 分 agent 與 user，Claude 與 ChatGPT 各用一個共用 user_id。升長期與指定改刪須確認，禁止憑證。使用者問自己、公司、團隊的既有資訊（公司地址、聯絡方式、偏好、先前決定）而對話裡沒有答案時，也先載入本 skill 查記憶。
---

# 外部記憶管理

規則見 [rules/memory.md](rules/memory.md)，使用本 skill 先讀。後端與流程見 [backends.md](references/backends.md)；欄位格式見 [schemas.md](references/schemas.md)，寫入前先讀，不自創欄位或選項。

## 先判斷

1. **留多久**：短期、中期或永久。**直達永久**：使用者說「永久記住」，或明示的穩定身分事實（公司地址、統編、聯絡方式、固定偏好與原則）。任務狀態、還在改的、推測的一律短期。
2. **範圍**（只用於 Mem0）：私人、全域、一般。不按 session 另開 id。

```mermaid
graph TD
  Q[需要記憶] --> T{留多久}
  T -->|短期| M[Mem0 tier short]
  T -->|中期| Mid[Mem0 tier mid]
  T -->|永久| N[Notion Agent 記憶庫 完整值]
  N --> Idx[Mem0 tier long 索引]
  M --> S{範圍}
  S -->|私人| P[私人記憶 不帶 user]
  S -->|全域| G[團隊記憶 app_id global]
  S -->|一般| C{客戶端}
  C -->|Grok Bot| GA[xiaoan 加該 bot UUID]
  C -->|ChatGPT| GPT[user_id 為 gpt]
  C -->|Claude| CL[user_id 為 claude]
```

| 層級 | 判斷 | 去處 |
|------|------|------|
| **短期** | 剛寫入，`tier` 不是 `mid` | Mem0 |
| **中期** | 已去重，`tier=mid`，權重未滿 3 | Mem0 |
| **永久** | 權重 ≥ 3 升上來，或直達條件成立 | 完整值在 Notion Agent 記憶庫；Mem0 留索引（`tier=long`，一句摘要＋Notion 指向） |

完整值只留一處；Mem0 管短期與語意入口（又小又快，免費額度內），Notion 管完整值。去重、升中期、遺忘由排程 agent 跑 `my-memory-consolidate`（沒裝就不整理）；索引筆不加權、不遺忘。直達永久不走權重，但仍先顯示確認。技能與文件的指向放知識庫或 repo，不進記憶。

## 身份

| 範圍 | 庫 | 誰 | 怎麼帶 |
|------|----|----|--------|
| 私人 | `私人記憶` | 全部 | 不帶 user、不帶 agent |
| 全域 | `團隊記憶` | 全部 | `app_id=global`，不帶 user、不帶 agent |
| 一般 | `團隊記憶` | Grok Bot | `user_id=xiaoan` 與該 bot 的 UUID（未填留佔位） |
| 一般 | `團隊記憶` | ChatGPT | `user_id=gpt`，所有 session 共用，不設 `agent_id` |
| 一般 | `團隊記憶` | Claude | `user_id=claude`，所有環境共用，不設 `agent_id` |

其他客戶端沒有 `user_id` 就先問，不仿造、不按 session 換。整理進永久時把同一組 `scope`、`user_id`、`agent_id` 抄進 Agent 記憶庫。讀全域一律用 `app_id=global` 過濾（backends.md 的 `mem0_search_global`），不把整庫當全域；讀一般一定帶身份。其他 `app_id` 或沒有任何身份的舊紀錄不算全域，要併進來先問，不自己搬或刪。寫私人時工具硬要身份欄就停下來問。

## 讀取

**時機**：使用者要求回想，或這一步依賴對話外的舊偏好、決策；問到本人、公司、團隊的既有資訊（地址、聯絡方式、統編、偏好、先前決定）而對話與專案檔案沒有答案時也查。自己答得了不讀，不每則訊息搜。記憶沒答案時，公司相關資料照 `rules/company.md`「公司資料」查，都沒有才說不知道。新對話要不要先讀，照當前客戶端那一份。

**哪類問題去哪找**（記憶一律從 Mem0 開始，永久層命中再到 Notion 讀完整值）：

| 問題 | 去哪 |
|------|------|
| Ann 或公司自己的固定資訊、偏好、原則（公司地址、統編、慣用做法） | Mem0 先查永久層（`tier=long`），命中到 Notion Agent 記憶庫讀完整值 |
| 先前的決定、最近進行中的事、剛說過的習慣 | Mem0 短期與中期 |
| 客戶、廠商、他人的聯絡資料（email、電話、職稱）與公司往來資料 | **不走記憶**，查 Notion「企業通訊錄」「公司資料庫」（`rules/company.md`） |
| 專案進度、任務狀態 | 不走記憶，看版本 checklist 與進度檔（`rules/progress.md`） |

**方法**：

1. Mem0 語意搜，參數照 [backends.md](references/backends.md)：一般用 `mem0_search`（帶上表身份）；全域用 `mem0_search_global`（filters `app_id=global`）；兩者都要就用 `OR` 合成一次；filters 搜尋帶 `rerank: true`，先只查 core（`tier=long`），重排後 `score` 都 < 0.5 才拿掉 `tier` 條件再查一次，仍都 < 0.5 算沒命中，跳到第 4 步。Composio 用別名選帳。最多兩次，不為整理再搜或逐筆補讀。
2. 命中 `tier=long`：用索引的隔離鍵到 Agent 記憶庫讀那頁 `目前值`。找不到或 `狀態` 不是 `有效`，回報不一致，問使用者刪索引還是恢復頁面。
3. 命中短期或中期：照常回答，不整理；真的用進回答的筆 `weight +1`（同一對話每筆最多一次，送完整 metadata，見 backends.md「命中加權」）。
4. 沒命中或不夠：Agent 記憶庫照 backends.md 的 `notion_filter` 過濾，不整庫拉。查到而 Mem0 沒索引的頁面補一筆。
5. 沒有工具或 MCP 失敗：說哪個後端、什麼失敗；不貼 token；不改讀別種充數。

## 寫入

- 使用者說記住或指定種類才寫，先說寫進哪一種。同一件事不同時留兩種。
- **主動記錄習慣**（唯一例外，只給 Ann 的 Claude 客戶端；Grok Bot 不適用）：使用者自己講出、以後也適用的工作習慣或偏好（「我習慣…」「以後都…」「我不要…」、糾正做事方式），不必等她說記住，主動寫進全域短期：`app_id=global`、`infer=false`、一句繁中、`weight=1`、`tier=short`；寫完在回覆用一行說記了什麼，她說不要就刪。照她的原意寫一句，不加推測，也不記只對這次任務的指示、閒聊、私事（健康、家庭、財務、私人行程）與禁存項目。同一對話同一件事只寫一次；升長期照舊等她同意。排程等無人在場的執行不主動記。
- 直達永久：顯示內容與隔離鍵，同意後寫 Notion、讀回，再在 Mem0 新增索引（`infer=false`、`tier=long`，格式見 schemas.md）。Notion 沒寫成就不寫索引。
- 短期用 `infer=true`。這一則對話已有同一事實的 id 就更新，否則直接新增，不先搜去重。
- 使用者拿到排程整理的升長期建議並同意：先顯示，寫長期並讀回成功才刪對應 Mem0。使用者明確要求手動整理時才載入 `my-memory-consolidate`。
- 使用者指定的改或刪，先顯示並取得同意。禁存完整對話、閒聊、推測、密碼、Token、金鑰、付款資料。失敗如實說。

## 回應

讀到：後端 + 摘要。無結果：查詢範圍 + 請補充或指定後端。寫入：內容、後端、新增或更新。MCP 失敗：哪條、原因、這步有沒有做成。未用記憶一般不宣告。

## 依客戶端

只讀當前環境那一份；內建記憶跟 Mem0 不是同一套。

| 環境 | 檔 |
|------|-----|
| Claude Code／Desktop／claude.ai／雲端 session | [claude.md](references/claude.md) |
| Claude Code 專案裡綁定 ai-team 角色的 thread | [claude-code.md](references/claude-code.md) |
| Grok Bot | [grok-bot.md](references/grok-bot.md) |
| ChatGPT 網頁與 App | [chatgpt.md](references/chatgpt.md) |
| Codex | [codex.md](references/codex.md) |
