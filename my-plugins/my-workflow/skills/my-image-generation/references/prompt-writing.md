# 生圖 prompt 寫法

單張圖用規格檔 `templates/image-spec.example.md` 填寫：先推理（本檔「推理細節」），再依「結構」寫各欄位，腳本 `build-prompt.mjs` 會檢查並依下列順序組成一段 prompt。

## 推理細節（填欄位前先想）

模型只會畫 prompt 寫出來的東西，沒寫的就隨機補。好圖來自 agent 先把畫面在腦中「拍」一次，把每個會影響結果的決定都做掉。依序問自己：

1. **觀看情境決定一切**：圖放在哪、多大、看幾秒？手機縮圖要主體大、背景單純；簡報投影要高對比；印刷要高解析與留出血。
2. **只有一個視覺重點**：說得出「第一眼看到什麼」。說不出一個就拆成多張，或把次要元素降成背景。
3. **把抽象變具體**：「效率」「安心」「高級感」畫不出來；換成具體的人、物、動作、場景（例：「整齊書桌前專注工作的人」）。
4. **補齊使用者沒說、但畫面一定要決定的事**：時代與地點、季節與時刻、人物年齡、穿著與族群、物件材質與尺寸、品牌感與價位感。依用途與受眾推理，推不出來就問。
5. **檢查真實合理性**：光源方向一致、物件比例正確、液體與蒸氣的物理、文化細節（文字、服裝、餐具）符合場景地點。
6. **光線與色彩服務情緒**：要的感覺 → 光的方向與軟硬、色溫、主色。品牌色寫色碼。
7. **構圖預留用途**：要放標題就指定留白位置與大小；直式要留上下安全區；系列圖固定主體位置。
8. **預先處理易錯點**：手部、圖中文字拼字、產品外觀被改、元素過多、風格混搭。每項寫一個對策（例：文字很長就改成無字底圖再後製）。
9. **寫出驗收清單**：3～6 個生成後能逐項打勾的檢查點，第 6 步驗收照它看。

**寫成欄位時**：每欄寫看得見的名詞與動作，不寫空泛形容詞（`beautiful`、`amazing`、`high quality` 沒有資訊量）；同一件事只在一個欄位寫一次；比例交給設定，不寫在 prompt 裡。

## 結構

依這個順序寫成一段英文敘述（不是關鍵字堆疊；目前的生圖模型理解完整句子比關鍵字好）：

1. **媒材與風格**：`A watercolor illustration of…`、`A photorealistic product photo of…`
2. **主體**：是誰／什麼、外觀特徵、動作、表情
3. **場景與背景**：地點、時間、周圍元素
4. **構圖與鏡頭**：景別、視角、主體位置、留白（例如 `leave empty space on the right for text`）
5. **光線與色調**：光源方向、色溫、主色（品牌色寫色碼）
6. **氛圍**：溫馨、科技感、靜謐……
7. **圖中文字**（若有）：`with the text "春季特賣" in bold sans-serif at the top`，文字用引號原文照抄
8. **比例**：`Square 1:1 composition`、`Wide 16:9 banner`
9. **排除**：`No watermark, no extra text, no logos`（用正面描述為主，排除只寫關鍵幾項）

## 原則

- **具體勝於形容詞**：`a golden retriever puppy sitting on a red picnic blanket` 比 `a cute dog` 好。
- **一張圖一個重點**：元素太多會互相干擾；多個重點就拆多張。
- **風格只選一種**：混搭（寫實又動漫）會不穩定。
- **品牌一致性**：同系列多張圖，共用同一段風格描述與色碼。
- **文字少而短**：AI 生文字易錯，超過一行或很重要的文字，建議生成無字底圖，再由 Claude 用 SVG／HTML 疊字或請使用者後製。
- **修改時只改一處**：迭代時保留其他描述，只調整不符的部分，才知道是哪句起作用。

## 範本

```text
A [媒材/風格] of [主體與特徵], [動作/狀態], set in [場景].
[構圖與鏡頭]. [光線], [色調/主色]. The mood is [氛圍].
[圖中文字，若有]. [比例] composition. No watermark, no extra text.
```

## 範例

需求：部落格文章封面，主題「在家工作的效率」，16:9，扁平插畫，品牌色 #2B6CB0，右側留標題空間。

```text
A flat vector illustration of a young person working at a tidy home desk with a laptop,
a coffee mug and a small potted plant, looking focused and calm. The figure is placed on
the left third of the frame, leaving clean empty space on the right for a headline.
Soft daylight from a window, a limited palette of blue (#2B6CB0), white and light gray.
The mood is calm and productive. Wide 16:9 composition. No text, no watermark, no logos.
```

給使用者確認時附一行中文：「扁平插畫，人物在左、右側留白放標題，品牌藍＋白灰，16:9，不含文字。」
