import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { wordpress, WordPressError } from './wordpress.mjs';
import { createServer } from './tools.mjs';

const [mode = '--stdio'] = process.argv.slice(2);
const env = process.env;
try {
  if (mode === '--help' || mode === '-h') {
    console.log(`node src/server.mjs [--stdio | --http]
  --stdio  WP_URL, WP_USERNAME, WP_APPLICATION_PASSWORD
  --http   WP_URL, MCP_ORIGIN, MCP_REDIRECT_URIS, PORT (default 3000)
請透過環境變數設定，勿在指令列傳入密碼。`);
  } else if (mode === '--stdio') {
    const wp = wordpress({
      site: env.WP_URL, username: env.WP_USERNAME, password: env.WP_APPLICATION_PASSWORD,
    });
    await createServer(wp).connect(new StdioServerTransport());
  } else if (mode === '--http') {
    const { createApp } = await import('./http.mjs');
    const app = createApp(env);
    const port = Number(env.PORT || 3000);
    app.listen(port, '127.0.0.1', error => {
      if (error) {
        console.error('無法啟動 HTTP，請檢查 PORT。');
        process.exitCode = 1;
      } else {
        console.error('WordPress MCP listening on 127.0.0.1:' + port);
      }
    });
  } else {
    throw new WordPressError('無效的模式，請使用 --help。');
  }
} catch (error) {
  console.error(error instanceof WordPressError ? error.message : '無法啟動連接器，請檢查設定。');
  process.exitCode = 1;
}
