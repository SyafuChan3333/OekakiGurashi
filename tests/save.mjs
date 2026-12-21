// 描いた絵の保存（設計書 3.18）：絵はセーブ本体と分けて IndexedDB の images に1枚ずつ。古いセーブの絵は読み込んだときに移す
import { open, passSplash, check, finish } from './helpers.mjs';

const { page, errors, close, url } = await open();
const r = [];
// ページの中で IndexedDB を読み書きする（ゲームと同じデータベース。名前は store.js の KEY）
const DB = 'oekaki-kurashi-v2';
const readDb = () => page.evaluate(async DB => {
  const db = await new Promise((res, rej) => { const q = indexedDB.open(DB); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const get = (store, fn) => new Promise((res, rej) => { const q = fn(db.transaction(store).objectStore(store)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const state = await get('kv', s => s.get('state')), keys = db.objectStoreNames.contains('images') ? await get('images', s => s.getAllKeys()) : [];
  db.close();
  return { text: JSON.stringify(state), keys, pet: state?.pet?.image ?? null };
}, DB);

// 1. 古いセーブ（版1のデータベース。絵は data: の文字のままセーブ本体に入っている）を用意する
// ゲームが読み込む前に入れたいので、同じ場所の別のページ（絵ファイル）を開いてから書く
await page.goto(url + 'assets/favicon.svg');
await page.evaluate(async DB => {
  const S = await import('/js/store.js');
  const cv = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas'); cv.width = cv.height = 64; // 開いているのは SVG なので、HTML の canvas を名前空間つきで作る
  const g = cv.getContext('2d'); g.fillStyle = '#e2603f'; g.fillRect(8, 8, 48, 48);
  const pic = cv.toDataURL('image/png');
  const s = S.newState();
  s.started = true;
  s.pet = { name: 'むかし', personality: 'curious', image: pic, self: true, createdDay: 1, drawnDay: 1, layers: { line: pic, color: pic } };
  s.decor.wall.push({ id: 'd-old', image: pic, self: true, drawnDay: 1 }); s.placed.wall1 = 'd-old';
  const db = await new Promise((res, rej) => { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(s, 'state'); t.oncomplete = res; t.onerror = () => rej(t.error); });
  db.close();
}, DB);

// 2. ゲームを開く → 読み込んだときに一度セーブするので（checkSave）、絵が images に移る
await page.goto(url + 'index.html');
await passSplash(page); // 待つ：起動の完了（起動時のセーブまで済んでいる）
await page.waitForSelector('#pet-card'); // 待つ：古いセーブの続きから、おへやが開く
let db = await readDb();
check(r, '古いセーブの絵は、読み込んだあと images に移り、セーブ本体には残らない', !db.text.includes('data:image') && db.text.includes('"img:') && db.keys.length >= 1, `絵 ${db.keys.length} 枚`);
check(r, '同じ絵が何か所にあっても、それぞれ名前で指す', (db.text.match(/"img:/g) || []).length === 4);
const petSrc = await page.getAttribute('#pet-card img', 'src');
check(r, '古いセーブの相棒の絵が出る', !!petSrc, petSrc?.slice(0, 20)); // 起動時の表示は移す前の data: の文字のこともある（次に描き直したときに blob: になる）
const petOk = await page.evaluate(src => fetch(src).then(x => x.blob()).then(b => b.size > 0 && b.type.startsWith('image/')), petSrc);
check(r, 'blob: の URL から、絵が読める', petOk);

// 3. どこからも指されていない絵を足しておき、開き直す → 絵は読み直され、指されていない絵は消える
await page.evaluate(async DB => {
  const db = await new Promise((res, rej) => { const q = indexedDB.open(DB); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  await new Promise((res, rej) => { const t = db.transaction('images', 'readwrite'); t.objectStore('images').put(new Blob(['x'], { type: 'image/png' }), 'orphan'); t.oncomplete = res; t.onerror = () => rej(t.error); });
  db.close();
}, DB);
await page.reload();
await passSplash(page); // 待つ：起動の完了
await page.waitForSelector('#pet-card'); // 待つ：おへやが開く
db = await readDb();
check(r, '開き直すと、相棒の絵は images から読んだ blob: の URL で出る', (await page.getAttribute('#pet-card img', 'src'))?.startsWith('blob:'));
check(r, 'どこからも指されていない絵は、開いたときに消える', !db.keys.includes('orphan') && db.keys.length >= 1, db.keys.join());

// 4. 新しく描いた絵（data: の文字）も、次のセーブで images に入る
const before = db.keys.length;
await page.evaluate(async () => {
  const S = await import('/js/store.js');
  const cv = document.createElement('canvas'); cv.width = cv.height = 32; cv.getContext('2d').fillRect(0, 0, 16, 16);
  // ゲームの state は外から触れないので、読み込み直した写しに足して保存する（ゲームと同じ関数を通る）
  const s = await S.load();
  s.decor.small.push({ id: 'd-new', image: cv.toDataURL('image/webp', 0.9), self: true, drawnDay: 2 });
  await S.save(s);
});
db = await readDb();
check(r, '新しく描いた絵も、セーブすると images に入る', db.keys.length === before + 1 && !db.text.includes('data:image'), `${before} → ${db.keys.length}`);

// 5. 文字のセーブの書き出しには、絵を data: の文字に戻して入れる（zip にするまでのつなぎ。3.18）
const text = await page.evaluate(async () => { const S = await import('/js/store.js'); return JSON.stringify(await S.portable(await S.load())); });
check(r, '書き出す文字のセーブには、絵が data: の文字で入る', text.includes('data:image') && !text.includes('blob:') && !text.includes('"img:'));

finish(r, errors);
await close();
