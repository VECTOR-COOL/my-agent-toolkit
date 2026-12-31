# 通用產圖提示詞（人事時地物）

Notion「提示詞模板 prompts」資料庫也有同名頁面；改一邊要同步另一邊。

## 方法

先定**用途**，再想清楚**人、事、時、地、物**，最後決定**怎麼拍**。模型只畫寫出來的東西，沒寫的會隨機補。

| 格 | 要回答 | 寫法重點 |
|----|--------|----------|
| 用途 | 放哪、多大、比例、第一眼看到什麼 | 只留一個視覺重點 |
| 人 | 年齡層、臉孔、穿著、表情、視線、手在做什麼、入鏡範圍 | 沒有人就刪掉；不寫真人姓名 |
| 事 | 正在發生的一個動作或事件 | 用動詞；「效率」「安心」要換成看得見的畫面 |
| 時 | 年代、季節、時刻、天氣 | 決定光線 |
| 地 | 地點、室內外、前景與背景 | 寫出真實的生活痕跡 |
| 物 | 主要物件的材質、顏色、大小、數量 | 交代與人或桌面的比例 |
| 鏡頭 | 景別、視角、主體位置、留白、景深 | 鏡頭型號只是風格暗示，不保證照做 |
| 光色 | 每個光源的方向與軟硬、色溫、主色 | 品牌色寫色碼 |
| 風格 | 一種媒材或攝影風格 | 不混搭 |
| 圖中文字 | 逐字內容、位置、字體 | 用引號照抄；越短越好，長文字改後製 |
| 不要 | 幾項具體的東西 | 能用正面描述就不寫「不要」 |

## 提示詞（交給 AI 幫你寫 prompt）

```text
你是圖片美術指導，幫我把需求寫成生圖 prompt。

主題或文章段落：{{主題}}
圖片用途：{{用途}}
比例：{{比例}}
參考圖：{{參考圖；沒有就寫無}}

步驟：
1. 用表格填出：用途、人、事、時、地、物、鏡頭、光色、風格、圖中文字、不要。我沒提供的自行合理推定並標「推定」；會明顯改變結果的才問我，一次只問一個決定，用選項、建議放第一。
2. 依序寫成一段完整的英文句子（不要堆關鍵字）：媒材風格 → 主體（人）→ 動作（事）→ 地點時間 → 物件 → 構圖鏡頭 → 光線色彩與氛圍 → 圖中文字 → 比例 → 不要。
3. 附繁體中文對照。
4. 附中文 alt 與 title，呼應這張圖的目的，不只描述畫面。
5. 列 3～6 項驗收清單。

規則：
- 避開老梗構圖，例如單一人物坐在電腦前、握手、發光大腦。
- 畫面可以有生活感、敘事性或抽象意境，不必過度完美。
- 有人物時預設自然的東方臉孔與真實環境。
- 避免塑膠皮膚、過度銳利、假棚拍與明顯 AI 感。
- 不用「高品質、超精緻、masterpiece」這類沒有資訊的字。
```

## 直接填空版：生圖

```text
A {{風格}} of {{人或主體}}, {{事：正在做什麼}}, in {{地}}, {{時}}.
Details: {{物：材質、顏色、大小、數量}}.
Composition: {{景別、視角、主體位置、留白、景深}}.
Light and color: {{光源方向與軟硬、色溫、主色色碼}}. Mood: {{氛圍}}.
Text in the image: "{{逐字文字}}", {{位置與字體}}. No other text.
{{比例}} composition. Avoid: {{不要的東西}}.
```

不要圖中文字時，把 Text 那行換成 `No text, no watermark, no logos.`

## 直接填空版：改圖（有參考圖）

```text
Image 1 is {{角色：要修改的原圖}}. Image 2 is {{角色：風格或物件參考；沒有就刪}}.
Change only {{要改的一件事：對象 + 新的樣子}}.
Keep unchanged: {{人物長相、姿勢、構圖、鏡頭角度、光線、文字與 Logo}}.
Do not {{不可發生的事}}.
```

## 修改與迭代

- 一次只改一件事，每次都重寫「保持不變」的清單。
- 從滿意的版本往下改一兩步；跑掉就回到那一版，不要一直疊。
- 一個像素都不能動的區域，改完用後製疊回原圖。
- 圖中文字逐字核對。

## 範例

需求：文章段落「持續做小改善，久了就看得出差別」，部落格封面 16:9。

```text
A natural-light documentary photograph of a Taiwanese woman in her sixties,
repotting a young plant with soil on her fingers, looking down with quiet satisfaction,
on a narrow apartment balcony early on a spring morning.
Details: a row of five clay pots on the ledge, plants growing from smallest to largest,
a worn enamel watering can.
Composition: half-body shot from a slight side angle, the woman on the left third,
the row of pots leading to clean open space on the right for a headline, shallow depth of field.
Light and color: low warm sunlight from the right with soft shadows, leaf green and terracotta.
Mood: patient and calm. No text, no watermark, no logos.
Wide 16:9 composition. Avoid: glossy skin, over-sharpening, studio lighting.
```

## 依據（2026-12-21 查）

整理自官方指南並加上本工作流的偏好；模型更新快，結果不對時以實測為準。

- [OpenAI：Image prompting](https://developers.openai.com/api/docs/guides/image-prompting)（GPT Image 2.6）
- [Google Cloud：Nano Banana prompting guide](https://cloud.google.com/blog/products/ai-machine-learning/ultimate-prompting-guide-for-nano-banana)（Nano Banana 3）
- [Google DeepMind：Gemini image prompt guide](https://deepmind.google/models/gemini-image/prompt-guide/)

「人事時地物」的分格是本工作流把上述要素重新整理的做法，不是官方名詞。
