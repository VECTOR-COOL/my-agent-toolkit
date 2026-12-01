// Gemini 網頁（gemini.google.com）頁面輔助腳本。
// 用法：把整份檔案內容當作 Claude in Chrome 的 javascript_tool 程式碼送進頁面一次（會掛上 window.__imggen），
// 之後每一步只送一行呼叫，例如 `await __imggen.status()`。重複注入沒有副作用；換頁或重新整理後要再注入。
//
// 選擇器依 2026-11 實測的繁體中文介面（lang=zh-TW）。status() 會回報 lang，不是 zh-TW 時
// 這份腳本的文字選擇器可能對不上，改用 find／截圖手動操作，並把新的名稱補進這份檔案。
// 每個函式都回傳 { ok, ... }；ok=false 時看 error，不要猜下一步。

(() => {
  const L = {
    tools: '上傳與工具',
    imageTool: '建立圖像',
    imageChipOff: '取消選取「圖片」',
    ratioButton: '顯示比例',
    send: '傳送訊息',
    download: '下載原尺寸圖片',
    accountPrefix: 'Google 帳戶',
  };
  const RATIOS = ['1:1', '9:16', '3:4', '4:3', '16:9'];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (e) => !!(e && e.offsetParent);
  const byAria = (label) => document.querySelector(`button[aria-label="${label}"]`);
  const editor = () => document.querySelector('.ql-editor[contenteditable="true"]');
  const downloadButtons = () => [...document.querySelectorAll(`button[aria-label="${L.download}"]`)];
  const generatedImages = () =>
    [...document.querySelectorAll('img')].filter((i) => i.src.startsWith('blob:') && i.naturalWidth >= 512);

  async function waitFor(fn, ms = 3000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(150);
    }
    return null;
  }

  // 確認已登入、介面語言、輸入框存在、目前是否在圖片模式。
  // 帳戶入口是 <a>，aria-label 用全形冒號（「Google 帳戶：<名字>…」）。只回報有沒有登入，不回傳名字或 email。
  function status() {
    const account = document.querySelector(`[aria-label^="${L.accountPrefix}"]`);
    const ed = editor();
    return {
      ok: !!account && !!ed,
      lang: document.documentElement.lang,
      loggedIn: !!account,
      hasEditor: !!ed,
      imageMode: !!byAria(L.imageChipOff),
      url: location.href,
      error: !account ? '沒看到 Google 帳戶按鈕：可能沒登入，請使用者自己登入' : !ed ? '找不到輸入框' : null,
    };
  }

  // 進入「建立圖像」模式並設定比例。已在圖片模式就只設比例。
  async function prepare(ratio = '1:1') {
    if (!RATIOS.includes(ratio)) return { ok: false, error: `比例只能是 ${RATIOS.join('、')}` };
    if (!byAria(L.imageChipOff)) {
      const tools = byAria(L.tools);
      if (!tools) return { ok: false, error: `找不到「${L.tools}」按鈕` };
      const findItem = () =>
        [...document.querySelectorAll('[role="menuitemcheckbox"]')].find((e) => e.textContent.trim() === L.imageTool);
      tools.click();
      let item = await waitFor(findItem);
      // 頁面剛載入時第一次點可能沒反應，再點一次。
      if (!item) { tools.click(); item = await waitFor(findItem); }
      if (!item) return { ok: false, error: `選單裡找不到「${L.imageTool}」` };
      item.click();
      if (!(await waitFor(() => byAria(L.imageChipOff)))) return { ok: false, error: '點了建立圖像，但沒有進入圖片模式' };
    }
    const ratioBtn = await waitFor(() =>
      [...document.querySelectorAll('button')].find((b) => visible(b) &&
        (b.textContent.trim() === L.ratioButton || RATIOS.includes(b.textContent.trim()))));
    if (!ratioBtn) return { ok: false, error: '找不到比例按鈕' };
    if (ratioBtn.textContent.trim() !== ratio) {
      ratioBtn.click();
      const opt = await waitFor(() => document.querySelector(`[role="menuitemradio"][aria-label="${ratio}"]`));
      if (!opt) return { ok: false, error: `比例選單裡找不到 ${ratio}` };
      opt.click();
      await sleep(300);
    }
    const now = [...document.querySelectorAll('button')].find((b) => visible(b) && RATIOS.includes(b.textContent.trim()));
    return { ok: now?.textContent.trim() === ratio, ratio: now?.textContent.trim() ?? null, imageMode: !!byAria(L.imageChipOff) };
  }

  // 清空輸入框後填入 prompt，並確認內容一致。不會送出。
  // 輸入框（Quill）用 insertText 塞換行會吃掉後面的行，所以換行一律換成空白；prompt 本來就該是一段敘述。
  async function fill(prompt) {
    const ed = editor();
    if (!ed) return { ok: false, error: '找不到輸入框' };
    const text = String(prompt).replace(/\s+/g, ' ').trim();
    ed.focus();
    getSelection().selectAllChildren(ed);
    document.execCommand('delete');
    if (text) document.execCommand('insertText', false, text);
    await sleep(300);
    const norm = (s) => s.replace(/\s+/g, ' ').trim();
    const same = norm(ed.innerText) === text;
    return { ok: same, length: ed.innerText.trim().length, error: same ? null : '輸入框內容和 prompt 不一致' };
  }

  // 送出。記下送出前已有幾個下載按鈕，wait() 用它判斷新圖是否出現。
  async function send() {
    const btn = await waitFor(() => byAria(L.send));
    if (!btn) return { ok: false, error: `找不到「${L.send}」按鈕（輸入框可能是空的）` };
    window.__imggenBaseline = downloadButtons().length;
    btn.click();
    return { ok: true, baseline: window.__imggenBaseline };
  }

  // 等新圖出現。單次最多等 maxMs（預設 25 秒，避免工具逾時），沒好就回 done=false，再呼叫一次。
  async function wait(maxMs = 25000) {
    const base = window.__imggenBaseline ?? 0;
    const end = Date.now() + maxMs;
    while (Date.now() < end) {
      if (downloadButtons().length > base) {
        // 下載按鈕會比預覽圖先出現，再等最多 5 秒讓預覽載入，才能回報尺寸。
        const img = await waitFor(() => generatedImages().at(-1), 5000);
        return { ok: true, done: true, previewWidth: img?.naturalWidth ?? null, previewHeight: img?.naturalHeight ?? null, url: location.href };
      }
      await sleep(1000);
    }
    // 沒出圖時，把最後一段回覆文字帶回去，判斷是額度、拒絕或只回了文字。
    const replies = [...document.querySelectorAll('message-content, .model-response-text')];
    const lastText = replies.at(-1)?.innerText?.trim().slice(0, 300) || null;
    return { ok: true, done: false, lastText };
  }

  // 點最新一張圖的「下載原尺寸圖片」。點之前要先跑 collect-download.mjs --now 記時間。
  async function download() {
    const btns = downloadButtons();
    if (!btns.length) return { ok: false, error: '頁面上沒有下載按鈕' };
    btns.at(-1).click();
    const toast = await waitFor(() => /圖片下載完成/.test(document.body.innerText), 15000);
    return { ok: true, toastSeen: !!toast };
  }

  window.__imggen = { status, prepare, fill, send, wait, download, RATIOS };
  return { ok: true, injected: Object.keys(window.__imggen) };
})();
