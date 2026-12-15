import { readFileSync } from 'node:fs';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { wordpress, WordPressError } from './wordpress.mjs';
import { registerConnect } from './connect.mjs';
import { createServer } from './tools.mjs';

// The connector owns its settings. Neither MCP arguments nor working directories
// can select another host. Only the user can change sites in the consent window.
const settings = process.argv[2];
function connection() {
  let config;
  try {
    config = JSON.parse(readFileSync(settings, 'utf8'));
  } catch {
    throw new WordPressError('無法讀取 WordPress 設定，請重新執行 Codex 安裝程式。');
  }
  if (!config.username || !config.password) {
    throw new WordPressError('WordPress 工具已註冊，尚未設定帳密。請使用 wordpress_connect，勿在對話貼上密碼。');
  }
  return wordpress(config);
}

const server = createServer({
  verify: () => connection().verify(),
  search: query => connection().search(query),
  fetch: id => connection().fetch(id),
});
registerConnect(server, settings);
await server.connect(new StdioServerTransport());
