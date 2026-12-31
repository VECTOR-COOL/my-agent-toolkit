# 文件目錄規則

PRD、計畫、規格、SOP 等文件一律**用目錄依類型區隔**，這是 Ann 整理文件的習慣。這份是 `docs/` 位置與命名的唯一來源；`my-docs`、`my-create-prd`、`my-codebase-init` 都照這裡，不另訂。內容怎麼寫歸各 skill。

```text
docs/
├─ NOTE.md            交接紀錄（唯一一定有的檔）
├─ README.md          文件索引（超過約 5 份文件才建）
├─ prd/               產品需求（PRD）      <主題>.md
├─ plans/             專案執行計畫         YYYY-MM-DD-<主題>.md
├─ specs/             技術規格（SPEC）     <主題>.md
├─ sop/               標準作業流程（SOP）  <主題>.md
├─ guides/            操作指南、手冊       <主題>.md
├─ adr/               架構決策             NNNN-<主題>.md（0001 起，不改號）
├─ diagrams/          獨立圖檔             <主題>.mmd 等
├─ archived/          廢棄文件             保留原檔名
└─ RELEASE_SPEC.md    發佈規格（僅打包部署）
```

## 規則

- **一份一主題，放進對應類型的目錄**；不確定類型就問一句，不放根目錄。
- **有才建**：子目錄有第一份文件才建，不建空目錄。
- 檔名英文小寫、用 `-` 連接（`NOTE.md`、`README.md`、`RELEASE_SPEC.md` 例外）。目錄已表明類型，檔名不再加 `prd-` 之類前綴。
- 計畫和 PRD 一對一：計畫檔開頭連到它依據的 PRD（`prd/<主題>.md`），做完狀態改「已完成」，留在 `plans/`。
- ADR 不刪不改號，被取代改狀態並連到新的；其他過時文件移 `archived/`。
- 文件內的 mermaid 寫在文件裡；獨立維護的圖檔才放 `diagrams/`。
- 已有專案沿用既有 `docs/` 子目錄名（例如 PRD 在 `specs/`），寫進該專案 `AGENTS.md` 的目錄架構，不強制搬。
- `DESIGN.md`（`my-ui-ux`）放根目錄。

| 文件 | 內容結構歸 | 位置歸 |
|------|-----------|--------|
| `NOTE.md` | `my-codebase-init` | 本規則 |
| `prd/` | `my-create-prd` | 本規則 |
| `plans/` | `rules/planning.md`「計畫內容」 | 本規則 |
| `RELEASE_SPEC.md` | `my-release-packaging` | 本規則 |
| 其餘 | `my-docs` | 本規則 |
