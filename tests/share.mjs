// スマホで確かめる：手元のサーバーを立ち上げ、cloudflared の一時トンネルでインターネットに出す（npm run share）
// 同じ Wi-Fi につなげなくても、表示された https://….trycloudflare.com をスマホで開けば遊べる。URL は毎回変わる
// 止めるときは Ctrl+C（サーバーとトンネルの両方が止まる）。cloudflared は winget install Cloudflare.cloudflared で入れる
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.mjs';

// cloudflared の場所：環境変数 CLOUDFLARED → PATH → Windows の既定のインストール先（入れた直後の端末は、PATH にまだ入っていない）
const onPath = (process.env.PATH || '').split(delimiter).flatMap(d => [join(d, 'cloudflared.exe'), join(d, 'cloudflared')]);
const bin = [process.env.CLOUDFLARED, ...onPath, 'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe', 'C:\\Program Files\\cloudflared\\cloudflared.exe'].find(p => p && existsSync(p)) || 'cloudflared';

const { server, url: local } = await startServer(Number(process.env.PORT) || 0);
console.log(`手元のサーバー：${local}`);

const tunnel = spawn(bin, ['tunnel', '--no-autoupdate', '--url', local], { stdio: ['ignore', 'pipe', 'pipe'] });
tunnel.on('error', e => {
  console.error(`cloudflared を動かせませんでした（${e.message}）。winget install Cloudflare.cloudflared で入れてください`);
  server.close(); process.exit(1);
});
const stop = () => { tunnel.kill(); server.close(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
tunnel.on('exit', code => { console.log(`トンネルが止まりました（${code}）`); server.close(); process.exit(code ?? 0); });

// cloudflared は URL を標準エラーに出す。最初に見つけた https://….trycloudflare.com を知らせる
let found = false;
const watch = chunk => {
  const m = !found && String(chunk).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!m) return;
  found = true;
  const share = `${m[0]}/?debug`;
  // tests/out/ に書いておく（Claude がここを読んで QR コードを作る）
  const out = fileURLToPath(new URL('./out/', import.meta.url));
  mkdirSync(out, { recursive: true });
  writeFileSync(out + 'share-url.txt', share + '\n');
  console.log(`\nスマホで開く：${share}\n（つながるまで数十秒かかることがある。止めるときは Ctrl+C）\n`);
};
tunnel.stdout.on('data', watch);
tunnel.stderr.on('data', watch);
