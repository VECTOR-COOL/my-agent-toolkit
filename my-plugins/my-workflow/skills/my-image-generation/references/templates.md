# 依用途分類的 prompt 模板

先依 [`prompt-writing.md`](prompt-writing.md) 的結構與原則，再挑這裡對應用途的模板填空。`[方括號]` 是要填的欄位，**沒資訊的欄位回訪談問，不要自己編**；使用者說「你決定」就填預設，並在需求摘要標「（預設，可改）」。

| 用途 | 預設比例 | 重點 |
|------|---------|------|
| [文章／部落格封面](#文章部落格封面) | 16:9 | 留標題空間、一眼看懂主題 |
| [社群貼文](#社群貼文) | 1:1 或 4:5（服務沒有 4:5 就用 3:4） | 小尺寸也看得清、主體大 |
| [限時動態／直式海報](#限時動態直式海報) | 9:16 | 上下留安全區 |
| [產品情境照](#產品情境照) | 1:1 或 4:3 | 產品外觀不能被改、光線材質 |
| [人物／角色](#人物角色) | 3:4 | 臉部比例、手部、表情 |
| [簡報插圖](#簡報插圖) | 16:9 或 4:3 | 簡潔、配色跟簡報一致 |
| [背景／桌布](#背景桌布) | 依螢幕 | 低對比、不搶前景 |
| [系列圖（同一組）](#系列圖共用風格區塊) | 依用途 | 共用風格區塊，確保一致 |

不適合 AI 生圖、由 Claude 直接做的：流程圖、資訊圖表、資料圖、icon 組、以文字排版為主的圖。

---

## 文章／部落格封面

```text
A [媒材：flat vector illustration / editorial photo / 3D render] representing [文章主題的具體畫面，不是抽象概念],
featuring [主體與動作]. The main subject is placed on the [left/right] third of the frame,
leaving clean empty space on the [right/left] for a headline.
[光線], [主色，品牌色寫色碼]. The mood is [氛圍].
Wide 16:9 composition. No text, no watermark, no logos.
```

- 抽象主題（例如「效率」「資安」）要轉成具體畫面（「整齊書桌前專注工作的人」「上鎖的發光門」）。
- 標題文字之後由 Claude 用 SVG／HTML 疊上，或使用者自己排版，不要讓模型畫字。

## 社群貼文

```text
A [媒材] of [主體], [動作/狀態], filling most of the frame with a bold, simple silhouette
that reads clearly at small size. [背景：solid / soft gradient / simple scene] background in [顏色].
[光線]. The mood is [氛圍]. [比例] composition. No text, no watermark.
```

- 手機上縮圖很小：主體大、背景單純、對比清楚。
- 要放文案就留一塊乾淨色塊，文字後製。

## 限時動態／直式海報

```text
A vertical [媒材] of [主體], centered in the middle of the frame, with calm empty areas
at the top and bottom (safe zones for app UI and captions). [場景]. [光線], [主色].
The mood is [氛圍]. Tall 9:16 composition. No text, no watermark.
```

## 產品情境照

```text
A photorealistic product photo of [產品，外觀特徵要寫清楚：顏色、材質、形狀],
placed on [檯面/場景] in [環境]. [鏡頭：eye-level / 45-degree / top-down flat lay], [景深：shallow depth of field].
[光線：soft diffused studio light / natural window light from the left], [背景色調].
Clean commercial style. [比例] composition. No text, no watermark, no extra logos.
```

- 使用者有真實產品照時，**當參考圖附上**（Codex 用 `--ref`，網頁用上傳），並寫 `Keep the product's shape, color and details exactly as in the reference image`。
- 驗收時特別比對產品外觀有沒有被改掉（形狀、Logo、顏色），有就重生或改用後製合成。

## 人物／角色

```text
A [媒材] portrait of [人物描述：年齡層、髮型、服裝、表情；不要寫真實人名],
[姿勢/動作], [背景]. [鏡頭：head-and-shoulders / half-body], [光線].
The mood is [氛圍]. Portrait 3:4 composition. No text, no watermark.
```

- **不生成可辨識的真實人物**；使用者要「像某某人」時先問用途，並改成描述特徵。
- 驗收重點：手指數量、眼睛對稱、臉部是否變形。

## 簡報插圖

```text
A clean, minimal [媒材：flat illustration / isometric illustration] showing [概念的具體畫面],
using only [2–3 個簡報主色，色碼] on a [white / light gray] background.
Simple shapes, generous whitespace, no clutter. [16:9 / 4:3] composition. No text, no watermark.
```

- 同一份簡報的插圖用[系列圖](#系列圖共用風格區塊)的做法，風格才會一致。

## 背景／桌布

```text
A [媒材] background of [場景/紋理], with low contrast and soft detail so foreground content stays readable.
[色調], [光線]. Subtle, calm and uncluttered. [比例] composition. No text, no watermark, no focal subject in the center.
```

## 系列圖（共用風格區塊）

一組圖（文章插圖、簡報、社群系列）要看起來像同一套，就先寫一段**風格區塊**，每張 prompt 的最後都原封不動帶上：

```text
STYLE: [媒材與技法], [線條/筆觸], [固定色票：#xxxxxx, #xxxxxx, #xxxxxx], [光線],
[背景處理], [氛圍]. Consistent style across the whole series. No text, no watermark.
```

- 每張 prompt 只寫「畫面內容 + 構圖 + 比例」，風格全部交給風格區塊。
- 同一系列優先用**同一個途徑與模型**；不同服務的畫風差很多。
- 批次生成時，風格區塊寫在清單檔的 `style` 欄位，由腳本自動接在每張 prompt 後面（見 [`batch-and-article.md`](batch-and-article.md)）。
- 驗收時把整組圖一起看，風格跑掉的那張單獨重生，不要整組重來。
