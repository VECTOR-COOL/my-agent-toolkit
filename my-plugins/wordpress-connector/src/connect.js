'use strict';
const secret = location.hash.slice(1);
history.replaceState(null, '', '/');
const byId = id => document.getElementById(id);
const form = document.querySelector('form');
const password = byId('password');
const show = byId('show');
let timer;
const expired = '授權視窗已失效。請關閉視窗，回到 Codex 重新連線。';

function reveal(visible) {
  password.type = visible ? 'text' : 'password';
  show.setAttribute('aria-pressed', String(visible));
  show.setAttribute('aria-label', visible ? '隱藏密碼' : '顯示密碼');
}

function finish(title, message) {
  clearTimeout(timer);
  form.reset();
  form.hidden = true;
  document.querySelector('h1').textContent = title;
  byId('info').textContent = message;
}

async function post(path, payload = {}) {
  const response = await fetch('/' + path, {
    method: 'POST', redirect: 'error', credentials: 'omit',
    headers: { 'Content-Type': 'application/json', 'X-WP-Session': secret },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok && !result.error) throw Error();
  return result;
}

show.onclick = () => reveal(password.type === 'password');
byId('site').oninput = () => { password.value = ''; reveal(false); };
async function submit(cancel) {
  reveal(false);
  byId('alert').textContent = '';
  const payload = cancel ? {} : {
    site: byId('site').value, username: byId('username').value, password: password.value,
  };
  for (const control of form.elements) control.disabled = true;
  if (!cancel) byId('submit').textContent = '驗證中…';
  try {
    const result = await post(cancel ? 'cancel' : 'connect', payload);
    if (result.error) {
      byId('alert').textContent = result.error;
      for (const control of form.elements) control.disabled = false;
      byId('submit').textContent = '重新連線';
    } else if (cancel) {
      finish('已取消連線', '原有設定未變更，可以關閉視窗。');
    } else {
      finish('已連接 WordPress', result.site + ' 已驗證。請關閉視窗，回到 Codex。');
    }
  } catch {
    finish('無法確認連線狀態', expired);
  }
}
byId('cancel').onclick = () => submit(true);
form.onsubmit = event => { event.preventDefault(); submit(false); };
post('initial').then(({ site, replace, remaining }) => {
  timer = setTimeout(() => finish('授權已逾時', expired), remaining);
  byId('site').value = site;
  if (replace) byId('info').textContent = '驗證成功後，會取代目前的 WordPress 連線。';
  form.hidden = false;
  byId(site ? 'username' : 'site').focus();
}).catch(() => finish('無法開啟連線', expired));
