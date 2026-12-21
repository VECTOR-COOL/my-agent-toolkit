# 生圖規格：⟨主題，中文一句話⟩

<!--
用法（給 agent）：
1. 複製本檔，改名為 <輸出檔名主體>.spec.md（例如 2026-12-01-coffee-dripper.spec.md），放在暫存或專案裡。
2. 依序填三段：先「設定」，再「理解與推理」想清楚，最後才寫「Prompt 欄位」。
3. 所有 ⟨…⟩ 都要換成實際內容；不需要的選填欄位整段刪掉或寫 none。
4. 先預覽：node <skill 目錄>/scripts/build-prompt.mjs --spec <檔案>
   沒問題再生成：node <skill 目錄>/scripts/generate-image.mjs --spec <檔案>
5. HTML 註解（像這段）不會送出，可以留著。
-->

## 設定

<!-- out 只給檔名時，有設 MY_IMAGE_GEN_LIBRARY 就存進媒體庫。kind 決定先用 Codex 或 agy，見 references/routing.md。engine 填 gemini 是付費途徑。ref 可寫多行。 -->

- out: ⟨YYYY-MM-DD-主題英文短名.png⟩
- kind: ⟨text｜design｜illustration｜photo｜edit｜general⟩
- aspect: ⟨1:1｜16:9｜9:16｜4:3｜3:4｜3:2｜2:3｜4:5⟩
- engine: auto
- ref: none

## 理解與推理

<!--
用中文寫，給人看、存進紀錄，不會送進 prompt。目的是在下筆前把圖「想清楚」，
而不是把使用者原話翻成英文。每一題都要有具體答案；推得出來就寫推理，推不出來就回頭問使用者。
-->

- 用途與觀看情境：⟨放在哪裡、多大、誰在看、看幾秒；例如手機上的社群縮圖、簡報投影、印刷海報⟩
- 第一眼要看到什麼：⟨唯一的視覺重點；說不出一個，就是要拆成多張圖⟩
- 要傳達的感覺或訊息：⟨看完要覺得什麼，對應到光線、色調、構圖⟩
- 推理補上的細節：⟨使用者沒說、但畫面一定要決定的事：時代與地點、季節與時間、人物年齡穿著與族群、物件材質與品牌感、真實世界的合理性（物理、比例、文化）⟩
- 預設的地方：⟨由 agent 決定、使用者沒指定的選擇，標「預設，可改」⟩
- 易錯點與對策：⟨手指、文字拼字、產品外觀被改、元素太多、風格混搭、品牌色偏掉……各寫一個對策⟩
- 驗收清單：⟨生成後要逐項看的 3～6 點，第 6 步驗收時照這裡檢查⟩

## Prompt 欄位

<!--
用英文寫完整句子或片語（不要堆關鍵字），每欄寫「具體可畫出來的東西」，不寫抽象形容詞。
腳本會依下列順序組成一段 prompt；比例由 aspect 設定自動處理，不要寫在這裡。
必填：medium、subject、setting、composition、lighting、color、text。其他選填。
-->

### medium

⟨媒材與風格，只選一種。例：A photorealistic product photo / A flat vector illustration / A soft watercolor illustration⟩

### subject

⟨主體與外觀特徵：是誰或什麼、顏色、材質、形狀、年齡、穿著。例：of a matte white ceramic pour-over coffee dripper with a thin handle⟩

### action

⟨選填：主體在做什麼、狀態或表情。例：hot coffee dripping into a clear glass server below⟩

### setting

⟨場景與背景：地點、時間、周圍元素，背景要比主體單純。例：on a light oak kitchen counter in a minimal Scandinavian kitchen, softly blurred shelves in the background⟩

### composition

⟨構圖：主體位置、大小、留白、視線動線。例：The dripper sits on the left third of the frame, leaving calm empty space on the right for a headline⟩

### camera

⟨選填：景別、視角、鏡頭與景深。例：eye-level close-up, 50mm lens look, shallow depth of field⟩

### lighting

⟨光源方向、軟硬、色溫、時間。例：soft natural morning light from a window on the left, gentle highlights on the glaze⟩

### color

⟨主色與配色，品牌色寫色碼。例：warm neutral palette of cream, oak and coffee brown with a muted sage-green accent (#8FA58C)⟩

### mood

⟨選填：氛圍，一兩個詞。例：calm, slow, inviting⟩

### details

⟨選填：讓畫面可信的具體細節與質感。例：faint steam rising from the server, a few coffee beans scattered near the base, subtle wood grain⟩

### text

⟨圖中文字。沒有就寫 none。有的話逐字寫在引號內，並寫字體感與位置。例："GRAND OPENING" in bold rounded sans-serif across the top center⟩

### avoid

⟨選填：真的需要排除的少數幾項，用逗號分隔。例：watermark, logos, extra text, distorted hands⟩
