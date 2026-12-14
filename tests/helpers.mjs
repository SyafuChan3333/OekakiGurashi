// ブラウザでの確認に使う共通の下ごしらえ。
// CHROME_PATH を指定するとそのブラウザを使う（未指定なら Playwright の Chromium）。
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.mjs';

// URL の pathname ではなく fileURLToPath で直す（Windows では pathname が /C:/... になり、使えない）
export const OUT = fileURLToPath(new URL('./out/', import.meta.url));

export async function open({ phone = true, query = '' } = {}) {
  await mkdir(OUT, { recursive: true });
  const { server, url } = await startServer();
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 760 } });
  // 字体はネットから取るので、テストでは待たない（なくても動く）
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url + 'index.html' + query);
  const close = async () => { await browser.close(); server.close(); };
  return { page, errors, close, url };
}

// 起動画面を抜ける
// 起動画面が消えたあとも、セーブできるかの確かめ（checkSave）などが続くので、起動が終わった印 body[data-ready] まで待つ
// （起動画面が消えた時点で確かめると、はじめかたの画面がまだ出ていないことがあり、テストがときどき落ちていた）
export async function passSplash(page) {
  await page.waitForSelector('#splash.ready', { timeout: 10000 });
  await page.click('#splash');
  await page.waitForSelector('#splash', { state: 'detached' });
  await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 10000 });
}

// はじめかた：魔法のペンで絵 → 名前と性格 → 確認
export async function createPet(page, { name = 'しろ', personality = 'curious', pick = 3 } = {}) {
  await page.click('[data-act="pen"]');
  await page.click(`[data-act="pick"][data-i="${pick}"]`);
  await page.waitForSelector('[data-act="ok"]', { timeout: 5000 });
  await page.click('[data-act="ok"]');
  await page.fill('#pet-name', name);
  await page.click(`[data-id="${personality}"]`);
  await page.click('[data-act="next"]');
  await page.click('[data-act="go"]');
  await page.waitForSelector('#pet-card');
}

export function check(results, name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'ok  ' : 'NG  '} ${name}${detail ? ' — ' + detail : ''}`);
}

export function finish(results, errors) {
  if (errors.length) console.log('ページのエラー:\n  ' + errors.join('\n  '));
  const ng = results.filter(r => !r.ok).length + (errors.length ? 1 : 0);
  console.log(ng ? `\n${ng} 件 NG` : '\nすべて ok');
  process.exitCode = ng ? 1 : 0;
}

// ---- ページの中で動かす関数 ----
// ページを待つときは、まず Playwright のセレクタで書く（要素が出る・消える、文字が変わるは locator の hasText など）。
// セレクタで書けないもの（数を比べる、など）だけ、関数をページに渡す。
//
// selfContained(fn)：ページにも渡せる「自己完結の関数」の印。自分の引数と、Node にもページにもあるグローバル（Number・Math など）だけを使う。
// 関数は文字列にしてページへ送る（ECMAScript 2019 から、toString() は書いたとおりのソースを返す）。外の変数は付いていかない。
// 包んだ時点で文字列から作り直し、テスト側でも作り直した版を使う。外の変数に頼っていれば、テスト側でも同じように壊れて気づける。
// アロー関数か function 式で書く（メソッドの省略記法や組み込みの関数は渡せない）。
export function selfContained(fn) {
  const src = fn.toString();
  if (src.includes('[native code]')) throw Error('組み込みの関数や bind した関数は、ページに渡せません');
  const copy = (0, eval)(`(${src})`); // 外の変数が見えない場所で作り直す
  return Object.assign(copy, { src });
}

// waitForPage(page, fn, ...args)：ページの中で fn(...args) が真になるまで待つ。fn と、args のうち selfContained の関数は、そのまま渡せる
export function waitForPage(page, fn, ...args) {
  if (!fn.src) throw Error('waitForPage に渡す関数は selfContained で包む');
  const arg = a => (typeof a === 'function' ? (a.src ? `(${a.src})` : (() => { throw Error('関数の引数は selfContained で包む'); })()) : JSON.stringify(a));
  return page.waitForFunction(`(${fn.src})(${args.map(arg).join(', ')})`);
}

