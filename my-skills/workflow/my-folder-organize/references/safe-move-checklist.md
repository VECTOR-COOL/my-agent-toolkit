# 安全搬移與核對清單

執行大量檔案搬移、跨磁碟合併或撰寫搬移計畫時，依本清單與內建腳本操作。

## 1. 內建腳本與執行環境

- 優先使用本 skill 內建的跨平台 Node.js 腳本（`scripts/scan.mjs`、`scripts/move-plan.mjs`），避免在 Windows PowerShell 拼接路徑或特殊字元（空白、`$`、括號）出錯。
- 盤點輸出（`inventory.json`）與搬移計畫（`plan.json`）放在暫存／scratch 目錄，**不污染使用者要整理的目錄**；正式執行的移動紀錄（`manifest.json`）則固定保存在 `<targetRoot>/垃圾桶/_整理紀錄/`，確保未來隨時找得到還原依據。

## 2. 搬移前必檢項目

1. **雲端同步防護**：若來源或目標位於 OneDrive、Dropbox、Google Drive 或 iCloud Drive：
   - 先請使用者**暫停同步**，避免搬移中途發生檔案鎖定或同步競態。
   - 若啟用 OneDrive「隨選檔案（Files On-Demand）」，先將該目錄設為「永遠保留在此裝置上」並等下載完成，再批次搬移，避免觸發大量重載或損毀 NTFS reparse point。
2. **禁止跟隨符號連結**：`scan.mjs` 與 `move-plan.mjs` 皆使用 `lstat` 偵測 symlink／junction，絕不跟隨、不複製外部連結目標。
3. **目標磁碟空間**：跨磁碟機搬移前，`move-plan.mjs` 會以 `fs.statfsSync` 確認目標磁碟可用空間大於待搬移總容量 **+ 1 GB 緩衝**，不足直接中止。
4. **防覆寫與防重疊**：`move-plan.mjs` 預演時自動檢查所有 `from` 是否存在且不重疊、所有 `to` 是否不與既有檔衝突、是否未跑出根目錄；任一失敗立即停止，不變更任何檔案。

## 3. 搬移與驗證流程

### Step A — 預演（Dry-Run，必跑）

```text
node scripts/move-plan.mjs --plan "<暫存路徑>/plan.json"
```

確認預演清單中的每一筆 `from → to`、檔案數、總容量、搬移方式（`同磁碟移動` 或 `複製→核對→移除`）皆符合使用者確認的方案。

### Step B — 正式執行（Apply）

```text
node scripts/move-plan.mjs --plan "<暫存路徑>/plan.json" --apply
```

- **同磁碟機**：直接 `fs.renameSync`（速度快、保留修改時間、零額外空間）。
- **跨磁碟機**：自寫遞迴複製（`COPYFILE_EXCL` 防覆寫 + `utimesSync` 保留原始 `atime`/`mtime`）→ 逐檔核對相對路徑與位元組大小 → **確認 100% 相符後才移除該筆來源**；若涉及重要個人／公司資料，加 `--hash` 啟用逐檔 **SHA-256** 內容比對。
- **Windows 長路徑保護**：腳本自動對絕對路徑補上 `\\?\` 前綴（繞過 260 字元限制）；若新路徑超過 250 字元仍會發出警告，建議縮短分類或子夾名稱，避免一般 Windows 程式無法開啟。
- **逐筆即時寫入移動紀錄**：每完成一筆即寫入 `manifest.json`；若中途因檔案鎖定或權限失敗，立即停止後續項目並保留已完成紀錄。

### Step C — 還原（Undo / Rollback）

若發現搬錯或使用者反悔，直接依移動紀錄反向還原（同樣預設預演，加 `--apply` 才執行）：

```text
node scripts/move-plan.mjs --undo "<targetRoot>/垃圾桶/_整理紀錄/<時間>_manifest.json"
node scripts/move-plan.mjs --undo "<targetRoot>/垃圾桶/_整理紀錄/<時間>_manifest.json" --apply
```

## 4. 新建資料夾與檔名規範（需要重命名時）

除非使用者要求，**保留檔案原本檔名，不隨意批次改名**；需要建立新分類夾、隔離子夾或標準化命名時，依主流研究資料管理規範：

- **日期一律採 ISO 8601**：`YYYY-MM-DD`（或月份 `YYYY-MM`、年份 `YYYY`），確保各作業系統自然依時間排序。
- **分隔符號一致**：不同欄位用底線 `_`（如 `2026-12-15_舊桌面_過時技術`），同欄位內詞彙用連字號 `-`，避免空白與特殊符號（`~ ! @ # $ % ^ & * ? < > | : " '`）。
- **版本號明確**：迭代版本用 `v01`、`v02`（補零對齊），避免 `final`、`final2`。
- **簡潔短路徑**：資料夾名盡量精簡，避免層層疊加逼近 Windows 路徑上限。
