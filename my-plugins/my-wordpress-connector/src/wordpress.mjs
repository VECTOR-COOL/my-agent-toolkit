import { basicKey, siteUrl, WordPressError } from './credentials.mjs';
export { siteUrl, WordPressError };

export function wordpress({ site, username, password }, request = fetch) {
  const root = siteUrl(site);
  const authorization = 'Basic ' + basicKey(username, password);

  async function get(path, params) {
    const url = new URL(root + '/wp-json/wp/v2/' + path);
    url.search = new URLSearchParams(params);
    let response;
    try {
      response = await request(url, {
        headers: { Authorization: authorization, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new WordPressError('無法連線，請確認 HTTPS 正式網址、重新導向與網路狀態。');
    }
    if ([401, 403].includes(response.status)) {
      throw new WordPressError('WordPress 拒絕存取，請確認帳號、應用程式密碼與 REST API 權限。');
    }
    if (!response.ok) throw new WordPressError('WordPress REST API 回應 HTTP ' + response.status);
    try {
      return await response.json();
    } catch {
      throw new WordPressError('WordPress 未回傳 JSON，請確認網站網址與 REST API 設定。');
    }
  }

  async function verify() {
    const user = await get('users/me', { _fields: 'id,name' });
    if (!Number.isSafeInteger(user?.id) || user.id <= 0) {
      throw new WordPressError('無法確認 WordPress 登入身分。');
    }
    return { site: root, id: user.id, name: user.name };
  }

  return {
    verify,
    async search(query) {
      // Published content can otherwise be served anonymously with invalid credentials.
      await verify();
      const rows = await get('search', {
        type: 'post', subtype: 'post,page', search: query, per_page: 10,
        _fields: 'id,subtype,title,url',
      });
      return {
        results: rows.filter(row => ['post', 'page'].includes(row.subtype)).map(row => ({
          id: row.subtype + ':' + row.id, title: row.title, url: row.url,
        })),
      };
    },
    async fetch(id) {
      const match = /^(post|page):([1-9]\d*)$/.exec(id);
      if (!match) throw new WordPressError('請使用搜尋結果中的文章或頁面 ID。');
      await verify();
      const [row] = await get(match[1] + 's', {
        include: match[2], status: 'publish', _fields: 'id,status,title,link,content',
      });
      if (row?.status !== 'publish' || row.content?.protected || row.id !== Number(match[2])) {
        throw new WordPressError('只能讀取已發布且無密碼保護的內容。');
      }
      return { id, title: row.title.rendered, url: row.link, text: row.content.rendered };
    },
  };
}
