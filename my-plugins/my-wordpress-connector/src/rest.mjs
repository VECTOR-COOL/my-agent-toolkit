import { wordpress, WordPressError } from './wordpress.mjs';

const usage = `node src/rest.mjs verify | search [關鍵字] | fetch <post:ID|page:ID>
從環境變數讀取 WP_URL、WP_USERNAME 和 WP_APPLICATION_PASSWORD。`;
const [command, value, ...extra] = process.argv.slice(2);
if (command === '--help' || command === '-h') {
  console.log(usage);
} else if (!['verify', 'search', 'fetch'].includes(command) || extra.length ||
           (command === 'verify' && value !== undefined) || (command === 'fetch' && !value)) {
  console.error(usage);
  process.exitCode = 2;
} else {
  try {
    const wp = wordpress({
      site: process.env.WP_URL,
      username: process.env.WP_USERNAME,
      password: process.env.WP_APPLICATION_PASSWORD,
    });
    console.log(JSON.stringify(await wp[command](value ?? ''), null, 2));
  } catch (error) {
    console.error(error instanceof WordPressError ? error.message : 'WordPress 回應格式異常。');
    process.exitCode = 1;
  }
}
