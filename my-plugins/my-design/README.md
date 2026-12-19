# my-design

VECTOR LTD 設計 plugin，三條路線：**參考**（找案例、拆解設計元素）、**素材來源**（找免費現成素材）、**素材產生**（找不到時產生）。全程只用免費來源。

| 路線 | skill | 說明 |
|------|-------|------|
| 參考 | `my-design` | 釐清需求 → 讀自己的 Pinterest 看板（Composio）＋ Unsplash 找案例 → 拆解配色、字體、版面、元件 → 產出設計參考 |
| 素材來源 | `my-design-source` | 釐清用途 → Unsplash 搜照片、插圖 → 確認授權、記錄來源 → 同意後才下載 |
| 素材產生 | 沿用 `my-workflow` 的 `my-image-generation` | 找不到現成素材時轉過去；未來需要再在本 plugin 新增專屬 skill |

後續路線會陸續加入。

## 前置

- 已連上 Composio 並授權 Pinterest（安裝 [`my-workflow`](../my-workflow/README.md) 即附 Composio MCP）。未授權時 skill 會給授權連結。
- 官方 Pinterest 連線只能讀自己的看板，無法搜公開 pins；公開搜尋只有付費第三方（如 getanyapi），本 plugin 刻意不用。
- Unsplash 需有 Unsplash 連接器；沒有就請使用者提供參考圖或連結。

## 安裝

```text
/plugin marketplace add https://github.com/VECTOR-COOL/my-agent-toolkit
/plugin install my-design@my-agent-toolkit
```

網頁、Cowork、雲端 session 在 [Customize > Plugins](https://claude.ai/customize/plugins) 加入並開 **Sync automatically**。Codex、Gemini **未驗證**。

## 與其他 skill

網站與介面：參考結果交給 `my-workflow` 的 `my-ui-ux` 寫進 `DESIGN.md`。圖片：交給 `my-image-generation`。
