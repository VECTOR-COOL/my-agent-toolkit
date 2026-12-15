export class WordPressError extends Error {}

export function siteUrl(value) {
  let url;
  try { url = new URL(value.trim()); } catch { /* invalid input */ }
  if (!url || /[\r\n\t]/.test(value) || url.protocol !== 'https:' || url.username || url.password ||
      /[?#\\]/.test(value) || !/^https:\/\/[^/]/i.test(value.trim())) {
    throw new WordPressError('請填寫 HTTPS 網站根網址，可含子目錄，請移除帳密、查詢參數與片段。');
  }
  return url.origin + url.pathname.replace(/\/+$/, '').replace(/\/wp-json(?:\/wp\/v2)?$/, '');
}

export function basicKey(username, password) {
  if (typeof username !== 'string' || !username.trim() || /[:\r\n]/.test(username)) {
    throw new WordPressError('請填寫 WordPress 帳號。');
  }
  // WordPress displays application passwords in groups of four.
  const compact = typeof password === 'string' && password.replace(/\s+/gu, '');
  if (!compact) throw new WordPressError('請填寫 WordPress 應用程式密碼。');
  const bytes = new TextEncoder().encode(username.trim() + ':' + compact);
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
}
