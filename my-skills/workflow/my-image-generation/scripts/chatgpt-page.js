// ChatGPT 網頁（chatgpt.com）頁面輔助腳本。
// 用法：把整份檔案內容當作 Claude in Chrome 的 javascript_tool 程式碼送進頁面一次（會掛上 window.__imggen），
// 之後每一步只送一行呼叫，例如 `await __imggen.status()`。重複注入沒有副作用；換頁或重新整理後要再注入。
//
// 選擇器依 2026-11 實測的繁體中文介面（lang=zh-TW）、Plus 帳號。status() 會回報 lang，不是 zh-TW 時
// 文字選擇器可能對不上，改用 find／截圖手動操作，並把新的名稱補進這份檔案。
// 每個函式都回傳 { ok, ... }；ok=false 時看 error，不要猜下一步。
//
// ChatGPT 沒有比例選單：比例寫在 prompt 裡（例如 "Square 1:1 composition"）。

(() => {
  const L = {
    tools: '新增檔案和更多內容',
    imageTool: '製作圖像',
    profile: '開啟個人檔案選單',
    send: '傳送',
    stop: '停止',
    imageAltPrefix: '產生的圖片',
    viewerDownload: '下載',
    viewerClose: '關閉檢視器',
  };
  // 選了「製作圖像」後，輸入框裡會出現這個標籤（不是另外的按鈕）。
  const PILL = '[data-system-hint-type="picture_v2"]';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (e) => !!(e && e.offsetParent);
  const byAria = (label) => [...document.querySelectorAll(`button[aria-label="${label}"]`)].filter(visible).at(-1) || null;
  const editor = () => document.querySelector('.ProseMirror[contenteditable="true"]');
  const images = () => [...document.querySelectorAll(`img[alt^="${L.imageAltPrefix}"]`)];
  const generating = () => !!document.querySelector(`form button[aria-label="${L.stop}"]`);

  async function waitFor(fn, ms = 3000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(150);
    }
    return null;
  }

  function clearEditor(ed) {
    ed.focus();
    getSelection().selectAllChildren(ed);
    document.execCommand('delete');
  }

  function caretToEnd(ed) {
    ed.focus();
    const r = document.createRange();
    r.selectNodeContents(ed);
    r.collapse(false);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }

  // 確認已登入、介面語言、輸入框存在。不回傳名字或 email。
  function status() {
    const loggedIn = !!byAria(L.profile);
    const ed = editor();
    return {
      ok: loggedIn && !!ed,
      lang: document.documentElement.lang,
      loggedIn,
      hasEditor: !!ed,
      imageMode: !!ed?.querySelector(PILL),
      url: location.href,
      error: !loggedIn ? '沒看到個人檔案選單：可能沒登入，請使用者自己登入' : !ed ? '找不到輸入框' : null,
    };
  }

  // 清空輸入框，再選「製作圖像」，讓輸入框只剩工具標籤。
  async function prepare() {
    const ed = editor();
    if (!ed) return { ok: false, error: '找不到輸入框' };
    clearEditor(ed);
    await sleep(200);
    const tools = byAria(L.tools);
    if (!tools) return { ok: false, error: `找不到「${L.tools}」按鈕` };
    const findItem = () =>
      [...document.querySelectorAll('span')].find((e) => visible(e) && e.textContent.trim() === L.imageTool)?.closest('button');
    tools.click();
    let item = await waitFor(findItem);
    if (!item) { tools.click(); item = await waitFor(findItem); }
    if (!item) return { ok: false, error: `選單裡找不到「${L.imageTool}」` };
    item.click();
    const pill = await waitFor(() => ed.querySelector(PILL));
    return { ok: !!pill, imageMode: !!pill, error: pill ? null : '點了製作圖像，但輸入框沒有出現工具標籤' };
  }

  // 在工具標籤後面填入 prompt。不會送出。換行一律換成空白。
  // 輸入框已經有其他文字時，先重新 prepare()，因為清空會連標籤一起刪掉。
  async function fill(prompt) {
    const text = String(prompt).replace(/\s+/g, ' ').trim();
    if (!text) return { ok: false, error: 'prompt 是空的' };
    let ed = editor();
    if (!ed) return { ok: false, error: '找不到輸入框' };
    const extra = ed.innerText.replace(L.imageTool, '').trim();
    if (!ed.querySelector(PILL) || extra) {
      const p = await prepare();
      if (!p.ok) return p;
      ed = editor();
    }
    caretToEnd(ed);
    document.execCommand('insertText', false, text);
    await sleep(300);
    const got = ed.innerText.replace(L.imageTool, '').replace(/\s+/g, ' ').trim();
    const same = got === text && !!ed.querySelector(PILL);
    return { ok: same, length: got.length, imageMode: !!ed.querySelector(PILL), error: same ? null : '輸入框內容和 prompt 不一致，或工具標籤不見了' };
  }

  // 送出。記下送出前已有幾張生成圖，wait() 用它判斷新圖是否出現。
  async function send() {
    const btn = await waitFor(() => byAria(L.send));
    if (!btn) return { ok: false, error: `找不到「${L.send}」按鈕（輸入框可能是空的）` };
    window.__imggenBaseline = images().length;
    btn.click();
    return { ok: true, baseline: window.__imggenBaseline };
  }

  // 等新圖出現而且生成結束（「停止」按鈕消失）。單次最多等 maxMs，沒好就回 done=false，再呼叫一次。
  async function wait(maxMs = 25000) {
    const base = window.__imggenBaseline ?? 0;
    const end = Date.now() + maxMs;
    while (Date.now() < end) {
      if (images().length > base && !generating()) {
        const img = await waitFor(() => { const i = images().at(-1); return i?.naturalWidth ? i : null; }, 5000);
        return { ok: true, done: true, previewWidth: img?.naturalWidth ?? null, previewHeight: img?.naturalHeight ?? null, url: location.href };
      }
      await sleep(1000);
    }
    const replies = [...document.querySelectorAll('[data-message-author-role="assistant"]')];
    const lastText = replies.at(-1)?.innerText?.trim().slice(0, 300) || null;
    return { ok: true, done: false, generating: generating(), lastText };
  }

  // 開啟最新一張圖的檢視器，按「下載」，再關閉檢視器。點之前要先跑 collect-download.mjs --now 記時間。
  async function download() {
    const img = images().at(-1);
    if (!img) return { ok: false, error: '頁面上沒有生成的圖片' };
    const opener = img.closest('button') || img;
    opener.click();
    const dl = await waitFor(() => byAria(L.viewerDownload), 5000);
    if (!dl) return { ok: false, error: `檢視器裡找不到「${L.viewerDownload}」按鈕` };
    dl.click();
    await sleep(1500);
    byAria(L.viewerClose)?.click();
    return { ok: true };
  }

  window.__imggen = { status, prepare, fill, send, wait, download };
  return { ok: true, injected: Object.keys(window.__imggen) };
})();
