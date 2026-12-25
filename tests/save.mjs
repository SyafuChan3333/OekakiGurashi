// 描いた絵の保存（設計書 3.18）：絵はセーブ本体と分けて IndexedDB の images に1枚ずつ
// セーブ本体の絵は img:<id>（images を指す）か data: の文字（じかに入っている）のどちらか。どちらも正式な形なので、ここで確かめることは
// 正式リリースのあとも残す。正式リリースまでの補正（消してよいもの）は、そう書いたところだけ
import { open, passSplash, check, finish } from './helpers.mjs';

const { page, errors, close, url } = await open();
const r = [];
// ページの中で IndexedDB を読み書きする（ゲームと同じデータベース。名前は store.js の KEY。localStorage の名前も同じ）
const DB = 'oekaki-kurashi-v2';
const readDb = () => page.evaluate(async DB => {
  const db = await new Promise((res, rej) => { const q = indexedDB.open(DB); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const get = (store, fn) => new Promise((res, rej) => { const q = fn(db.transaction(store).objectStore(store)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const state = await get('kv', s => s.get('state')), keys = db.objectStoreNames.contains('images') ? await get('images', s => s.getAllKeys()) : [];
  db.close();
  return { text: JSON.stringify(state), keys, state };
}, DB);
// images の絵を入れる・消す（put：id → 入れる絵の種類。'png' なら小さな絵、'x' なら絵でない中身）
const editImages = ({ put = {}, remove = [] }) => page.evaluate(async ({ DB, put, remove }) => {
  const blobs = {};
  for (const [id, kind] of Object.entries(put)) {
    if (kind === 'png') { const cv = document.createElement('canvas'); cv.width = cv.height = 16; blobs[id] = await new Promise(res => cv.toBlob(res, 'image/png')); }
    else blobs[id] = new Blob(['x'], { type: 'image/png' });
  }
  const db = await new Promise((res, rej) => { const q = indexedDB.open(DB); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  await new Promise((res, rej) => {
    const t = db.transaction('images', 'readwrite'), s = t.objectStore('images');
    for (const id of remove) s.delete(id);
    for (const [id, b] of Object.entries(blobs)) s.put(b, id);
    t.oncomplete = res; t.onerror = () => rej(t.error);
  });
  db.close();
}, { DB, put, remove });
const petSrc = () => page.getAttribute('#pet-card img', 'src');
const portableText = () => page.evaluate(async () => { const S = await import('/js/store.js'); return JSON.stringify(await S.portable(await S.load())); });
async function reopen() {
  await page.reload();
  await passSplash(page); // 待つ：起動の完了（起動時のセーブと、読めない絵の知らせまで済んでいる）
  await page.waitForSelector('#pet-card'); // 待つ：続きから、おへやが開く
}

// テスト用に、IndexedDB を使えなくできるようにする（sessionStorage に印があるときだけ。ゲームより先に動く）
await page.addInitScript(() => {
  if (sessionStorage.getItem('test-no-idb')) Object.defineProperty(window, 'indexedDB', { get: () => ({ open() { throw Error('IndexedDB が使えない（テスト）'); } }) });
});

// 1. data: の文字の絵がじかに入ったセーブ（古いセーブ・localStorage に入れたセーブと同じ形）を用意する
// ゲームが読み込む前に入れたいので、同じ場所の別のページ（絵ファイル）を開いてから書く
// 正式リリースまでの補正：データベースを版1（images のしまい場所がない）で作る。正式リリースで版1を読まなくなったら、版2で作る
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
  // 最初に開いたゲームのページが、版2のデータベースを作っていることがあるので、消してから作る
  await new Promise((res, rej) => { const q = indexedDB.deleteDatabase(DB); q.onsuccess = res; q.onerror = () => rej(q.error); });
  const db = await new Promise((res, rej) => { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(s, 'state'); t.oncomplete = res; t.onerror = () => rej(t.error); });
  db.close();
}, DB);

// 2. ゲームを開く → 読み込んだときに一度セーブするので（checkSave）、絵が images に移る
await page.goto(url + 'index.html');
await passSplash(page); // 待つ：起動の完了（起動時のセーブまで済んでいる）
await page.waitForSelector('#pet-card'); // 待つ：続きから、おへやが開く
let db = await readDb();
check(r, '（正式リリースまで）版1のデータベースからも開ける', db.keys.length >= 1);
check(r, 'data: の文字の絵は、読み込んだあと images に移り、セーブ本体には残らない', !db.text.includes('data:image') && db.text.includes('"img:') && db.keys.length >= 1, `絵 ${db.keys.length} 枚`);
check(r, '同じ絵が何か所にあっても、それぞれ名前で指す', (db.text.match(/"img:/g) || []).length === 4);
const first = await petSrc();
check(r, 'data: の文字の相棒の絵が出る', !!first, first?.slice(0, 20)); // 起動時の表示は移す前の data: の文字のこともある（次に描き直したときに blob: になる）
const petOk = await page.evaluate(src => fetch(src).then(x => x.blob()).then(b => b.size > 0 && b.type.startsWith('image/')), first);
check(r, 'blob: の URL から、絵が読める', petOk);

// 3. どこからも指されていない絵を足しておき、開き直す → 絵は読み直され、指されていない絵は消える
await editImages({ put: { orphan: 'x' } });
await reopen();
db = await readDb();
check(r, '開き直すと、相棒の絵は images から読んだ blob: の URL で出る', (await petSrc())?.startsWith('blob:'));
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
const text = await portableText();
check(r, '書き出す文字のセーブには、絵が data: の文字で入る', text.includes('data:image') && !text.includes('blob:') && !text.includes('"img:'));

// 6. images から読めない絵：名前を消さずに代わりの絵を出す。指されていない絵も消さない
const petId = db.state.pet.image.slice('img:'.length);
await editImages({ remove: [petId], put: { orphan2: 'x' } });
await reopen();
db = await readDb();
check(r, '読めない絵は、代わりの絵を出す', (await petSrc())?.startsWith('assets/missing.svg#'));
check(r, '読めない絵があると、起動時に知らせる', (await page.textContent('#toast')).includes('読み込めませんでした'));
check(r, '読めない絵も、セーブには名前（img:<id>）が残る', db.state.pet.image === 'img:' + petId);
check(r, '読めない絵があるときは、指されていない絵を消さない', db.keys.includes('orphan2'));
const text2 = await portableText();
check(r, '書き出す文字のセーブにも、読めない絵は名前で残る（代わりの絵は入れない）', text2.includes(`"img:${petId}"`) && !text2.includes('missing.svg'));
// 絵が読めるようになる（ここでは、同じ名前で入れ直す）→ 開き直すと絵が戻り、指されていない絵も消える
await editImages({ put: { [petId]: 'png' } });
await reopen();
db = await readDb();
check(r, '絵が読めるようになると、名前から絵が戻る', (await petSrc())?.startsWith('blob:'));
check(r, 'すべて読めると、指されていない絵を消す', !db.keys.includes('orphan2'));

// 7. IndexedDB が使えない（localStorage だけ）：絵は data: の文字のままセーブ本体に入れて、容量が許すかぎり遊べる
// いまのセーブ（絵は img:<id>）に、新しく描いた絵を1枚足したものを localStorage に置いてから、IndexedDB を使えなくする
await page.evaluate(({ KEY, body }) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 16; cv.getContext('2d').fillRect(0, 0, 8, 8);
  body.decor.medium.push({ id: 'd-ls', image: cv.toDataURL('image/png'), self: true, drawnDay: 3 });
  localStorage.setItem(KEY, JSON.stringify(body));
  sessionStorage.setItem('test-no-idb', '1');
}, { KEY: DB, body: db.state });
await reopen();
const ls = await page.evaluate(KEY => JSON.parse(localStorage.getItem(KEY)), DB);
check(r, 'IndexedDB が使えなくても、localStorage のセーブで続きから遊べる', ls?.pet?.name === 'むかし');
check(r, 'IndexedDB が使えないとき、新しい絵は data: の文字のまま localStorage に入る', ls.decor.medium.some(x => x.id === 'd-ls' && x.image.startsWith('data:image/')));
check(r, 'IndexedDB が使えないとき、images の絵は代わりの絵になり、セーブには名前が残る', (await petSrc())?.startsWith('assets/missing.svg#') && ls.pet.image === 'img:' + petId && !JSON.stringify(ls).includes('missing.svg'));
// IndexedDB が使えるようになる → localStorage のセーブの名前から、images の絵が読める
await page.evaluate(() => sessionStorage.removeItem('test-no-idb'));
await reopen();
const back = await page.evaluate(async KEY => {
  const S = await import('/js/store.js');
  const s = JSON.parse(localStorage.getItem(KEY));
  await S.attachPictures(s);
  return s.pet.image;
}, DB);
check(r, 'IndexedDB が使えるようになると、localStorage のセーブの名前から絵が戻る', back.startsWith('blob:'), back.slice(0, 20));

finish(r, errors);
await close();
