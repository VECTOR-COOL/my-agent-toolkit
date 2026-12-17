# 命名規範與日後維護

整理完不維護，幾個月就會回到原狀。這份說明新資料夾與檔名怎麼取、整理後怎麼留下規則、多久複查一次。

## 1. 命名規範

預設**保留原檔名**。只有使用者同意，或新建分類夾、隔離子夾時才套用以下規則。

| 項目 | 規則 | 例 |
| --- | --- | --- |
| 日期 | ISO 8601，放在開頭才會依時間排序 | `2026-12-17_會議紀錄.docx`、`2026-12` |
| 版本 | `v01`、`v02` 補零；不用 `final`、`最終版2` | `報價_v03.xlsx` |
| 分隔 | 欄位間用 `_`，欄位內用 `-`；不用空白 | `2026-003_乙品牌_官網改版` |
| 字元 | 避開 `~ ! @ # $ % ^ & * ? < > \| : " '` 與結尾的點或空白 | — |
| 長度 | 檔名約 40–50 字元內，完整路徑遠低於 Windows 260 字元 | — |
| 排序前綴 | 需要固定順序時用兩位數 `01_`、`02_`、`90_備份`；留空號方便插入 | `01_報價與合約/` |
| 案件 | `YYYY-序號_客戶_案名`，或沿用使用者既有案號 | `2025-003_乙品牌_型錄` |

規則要寫下來：整理完在根目錄放一份索引（下一節），之後人和 AI 都照它放檔。

## 2. 留下索引

整理完成、使用者同意後，在整理根目錄建立 `00_索引.md`（或沿用 Johnny.Decimal 的 `00.00`），內容精簡：

```markdown
# 資料夾索引

整理方法：PARA ＋ 照片依日期（2026-12-17 整理）

| 資料夾 | 放什麼 | 不放什麼 |
| --- | --- | --- |
| 1_專案/ | 進行中、有期限的工作，一案一夾 | 結案的案子（移到 4_封存/） |
| 照片/ | YYYY/YYYY-MM/，保留原檔名 | 工作截圖（放對應專案） |

命名：日期 YYYY-MM-DD 開頭、版本 v01、欄位用底線。
收件匣：00_收件匣/，每週清空。
```

只寫結構與規則，不列檔案清單，不寫客戶機密或帳密。

## 3. 維護節奏

| 頻率 | 做什麼 | 對應工具 |
| --- | --- | --- |
| 每週 | 清空收件匣、桌面、下載：逐一決定去處 | `scan.mjs <下載>` 看散檔，`date-plan.mjs` 歸檔截圖 |
| 每月 | 結束的專案整夾移到封存；照片依日期歸檔 | `move-plan.mjs` 預演後執行 |
| 每季 | 複查 `待確認/` 與 `垃圾桶/`，該留的移回、該清的由使用者自己清 | `scan.mjs <垃圾桶> --exclude _整理紀錄` |
| 每年 | 重看頂層是否仍是 4–7 個、索引是否過時；確認備份 | `scan.mjs` 的內容輪廓與建議 |

不要替使用者排程自動搬移或自動刪除；這個 skill 只在被叫用時整理。

## 4. 備份

大量搬移、去重前，重要資料先有獨立備份。一般建議 3-2-1：至少 3 份副本、放在 2 種儲存媒體、其中 1 份在異地（例如外接硬碟加雲端）。同一顆磁碟內的 `垃圾桶/` 和雲端同步資料夾都不算備份：同步會把刪除和誤改一起同步出去。

## 參考來源

查詢日期 2026-12-17。

- 檔名規範：[Harvard Medical School — File naming conventions](https://datamanagement.hms.harvard.edu/collect/file-naming-conventions)、[Cornell — File management](https://data.research.cornell.edu/data-management/storing-and-managing/file-management/)、[UBC Library — Organize your data](https://researchdata.library.ubc.ca/plan/organize-your-data/)
- 定期回顧：GTD Weekly Review，見 [Tips for your filing system from David Allen](https://gettingthingsdone.com/2012/03/tips-for-your-filing-system-from-david-allen/)
- 3-2-1 備份：[CISA — Back up business data](https://www.cisa.gov/back-business-data)
