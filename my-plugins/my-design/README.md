# my-design

VECTOR LTD 設計研究 plugin：做設計前先透過 Composio 連 Pinterest 找最新案例，拆解設計元素，再交給後續設計流程。

| 元件 | 說明 |
|------|------|
| skill `my-design` | 釐清需求 → 搜 Pinterest（Composio）→ 備案 Unsplash → 拆解配色、字體、版面、元件 → 產出設計參考 |

## 前置

- 已連上 Composio 並授權 Pinterest（安裝 [`my-workflow`](../my-workflow/README.md) 即附 Composio MCP）。未授權時 skill 會給授權連結。
- 備案 Unsplash 需有 Unsplash 連接器；沒有就只回報 Pinterest 結果不足。

## 安裝

```text
/plugin marketplace add https://github.com/VECTOR-COOL/my-agent-toolkit
/plugin install my-design@my-agent-toolkit
```

網頁、Cowork、雲端 session 在 [Customize > Plugins](https://claude.ai/customize/plugins) 加入並開 **Sync automatically**。Codex、Gemini **未驗證**。

## 與其他 skill

網站與介面：研究結果交給 `my-workflow` 的 `my-ui-ux` 寫進 `DESIGN.md`。圖片：交給 `my-image-generation`。
