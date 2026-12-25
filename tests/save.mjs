// 描いた絵の保存（設計書 3.18）：絵はセーブ本体と分けて IndexedDB の images に1枚ずつ
// セーブ本体の絵は img:<id>（images を指す）か data: の文字（じかに入っている）のどちらか。どちらも正式な形なので、ここで確かめることは
// 正式リリースのあとも残す。仮のマイグレーション（正式リリースで消してよいもの。設計書 6章）は、そう書いたところだけ
import { open, passSplash, check, finish } from './helpers.mjs';

const { page, errors, close, url } = await open();
const r = [];
// ページの中で IndexedDB を読み書きする（ゲームと同じデータベース。名前は store.js の DB_NAME。localStorage のキー LS_KEY も同じ文字）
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
// zip に入れるもの（save.json の文字と、絵のファイルの名前）
const zipFiles = () => page.evaluate(async () => { const S = await import('/js/store.js'); const { json, images } = await S.saveFiles(await S.load()); return { json, names: images.map(x => x.name) }; });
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
// データベースはバージョン1（images の入れ物がない）で作る。バージョン1から開ける道も、ずっと使う道（設計書 3.18「IndexedDB の名前とバージョン」）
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
  // 最初に開いたゲームのページが、バージョン2のデータベースを作っていることがあるので、消してから作る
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
check(r, 'データベースのバージョン1からも開ける（入れ物の作り方を、続きから順に通す）', db.keys.length >= 1);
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

// 5. zip で書き出す（設計書 3.18）：README.txt・save.json・絵が入る
const fs = await import('node:fs'), zlib = await import('node:zlib');
await page.click('#settings'); await page.waitForSelector('#modal-root:not([hidden]) [data-act="export"]'); // 待つ：設定のポップアップが開く
const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('[data-act="export"]')]); // 待つ：zip のダウンロードが始まる
const zipPath = await download.path(), zipBytes = fs.readFileSync(zipPath);
await page.locator('#modal-root:not([hidden]) [data-act="ok"]').click(); await page.waitForSelector('#modal-root', { state: 'hidden' }); // 待つ：書き出した知らせを閉じる
// ページの zip.js で中を読む（ゲームと同じ読み方）
const unzip = b64 => page.evaluate(async b64 => {
  const { readZip } = await import('/js/zip.js');
  const files = await readZip(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))]));
  const dec = new TextDecoder();
  return Object.fromEntries([...files].map(([n, d]) => [n, n.endsWith('.txt') || n.endsWith('.json') ? dec.decode(d) : d.length]));
}, b64);
const inZip = await unzip(zipBytes.toString('base64'));
const names = Object.keys(inZip), imgs = names.filter(n => /^images\/.+\.(webp|png)$/.test(n));
check(r, 'zip に README.txt・save.json・絵が入る', inZip['README.txt'] && inZip['save.json'] && imgs.length >= 1, names.join());
const readme = inZip['README.txt'] || '';
check(r, 'README.txt に、このゲームのセーブであることと、遊んでいた場所のアドレスがそのまま入る', readme.includes('「おえかき暮らし」のセーブデータ') && readme.includes(url + 'index.html'), readme.split('\r\n').find(l => l.startsWith('遊んでいた場所')));
check(r, 'zip の save.json は、絵を名前で指す（絵そのものは images/ に）', !inZip['save.json'].includes('data:image') && inZip['save.json'].includes('"img:'));

// 6. 書き出した zip を読み込む（設定 → セーブを読み込む → ファイルを選ぶ）
const pickZip = async (path, label) => {
  await page.click('#settings'); await page.waitForSelector('#modal-root:not([hidden]) [data-act="import"]'); // 待つ：設定のポップアップが開く
  await page.click('[data-act="import"]'); await page.waitForSelector('#modal-root:not([hidden]) [data-act="file"]'); // 待つ：読み込みのポップアップが開く
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act="file"]')]); // 待つ：ファイルを選ぶ画面が開く
  await chooser.setFiles(path);
  await page.waitForSelector('#modal-root', { state: 'hidden' }); // 待つ：読み込んで、ポップアップが閉じる
  await page.waitForSelector('#pet-card img'); // 待つ：おへやが開き直す
  check(r, label, (await page.textContent('#pet-card')).includes('むかし') && (await page.getAttribute('#pet-card img', 'src'))?.startsWith('blob:'));
};
await pickZip(zipPath, '書き出した zip を読み込むと、相棒と絵が戻る');

// 7. PC で解凍して、フォルダごと圧縮し直した zip（deflate・フォルダの中）も読める
{
  const files = Object.entries(await page.evaluate(async b64 => {
    const { readZip } = await import('/js/zip.js');
    const files = await readZip(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))]));
    const out = {}; for (const [n, d] of files) { let s = ''; for (const x of d) s += String.fromCharCode(x); out[n] = btoa(s); } return out;
  }, zipBytes.toString('base64'))).map(([n, b64]) => [`セーブ/${n}`, Buffer.from(b64, 'base64')]);
  const parts = [], dir = []; let off = 0;
  for (const [n, data] of files) {
    const name = Buffer.from(n), comp = zlib.deflateRawSync(data), crc = zlib.crc32(data);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x0800, 6); l.writeUInt16LE(8, 8); l.writeUInt32LE(crc, 14); l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    parts.push(l, name, comp); dir.push(c, name); off += 30 + name.length + comp.length;
  }
  const d = Buffer.concat(dir), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(d.length, 12); end.writeUInt32LE(off, 16);
  const { OUT } = await import('./helpers.mjs'), p = OUT + 'save-rezipped.zip';
  fs.writeFileSync(p, Buffer.concat([...parts, d, end]));
  await pickZip(p, '圧縮し直した zip（フォルダの中）も読み込める');
}

// 8. 保存できる場所が残り少ないときは、自分で描く・見本を見せるが押せない（魔法のペンは選べる）
await page.evaluate(async () => (await import('/js/store.js')).setLowSpaceForTest(true));
await page.click('[data-a="remodel"]'); await page.waitForSelector('#modal-root:not([hidden]) [data-act="slot"][data-id="wall1"]'); // 待つ：模様替えが開く
await page.click('[data-act="slot"][data-id="wall1"]'); await page.waitForSelector('#modal-root:not([hidden]) [data-act="new"]'); // 待つ：ポスターの一覧が開く
await page.click('[data-act="new"]'); await page.waitForSelector('#modal-root:not([hidden]) [data-act="self"]'); // 待つ：描き方を選ぶポップアップが開く
check(r, '保存できる場所が少ないときは、自分で描けない（わけを添える）', await page.locator('[data-act="self"]:disabled').count() && (await page.textContent('.sheet')).includes('残り少ない'));
await page.click('[data-act="pen"]'); await page.waitForSelector('#modal-root:not([hidden]) [data-act="sample"]'); // 待つ：魔法のペンの一覧が開く
check(r, '魔法のペンの絵は選べるが、見本を見せるは押せない', await page.locator('[data-act="sample"]:disabled').count() && await page.locator('[data-act="pick"]:not(:disabled)').count());
await page.evaluate(async () => (await import('/js/store.js')).setLowSpaceForTest(false));

// 9. しまう → また使う → すてる（設計書 3.18）。すてた絵は、次の保存で images からも消える
const M = s => `#modal-root:not([hidden]) ${s}`;
// 8 のポップアップを閉じる（魔法のペンの一覧を閉じると、ポスターの一覧に戻るので、閉じきるまで押す）
for (let i = 0; i < 4 && await page.locator('#modal-root:not([hidden])').count(); i++) { await page.click('.sheet-close'); await page.waitForTimeout(200); } // 待つ：閉じたあと、前の画面が開き直すかどうか（暫定：秒数）
await page.waitForSelector('#modal-root', { state: 'hidden' }); // 待つ：ポップアップが閉じきる
await page.click('[data-a="remodel"]'); await page.waitForSelector(M('[data-id="wall1"]')); // 待つ：模様替えが開く
await page.click('[data-id="wall1"]'); await page.waitForSelector(M('[data-act="away"]')); // 待つ：ポスターの一覧が開く
await page.click('[data-act="away"]'); await page.waitForSelector(M('[data-act="put"]')); // 待つ：しまう絵を選ぶ画面が開く
await page.locator('[data-act="put"]').first().click(); await page.waitForSelector(M('[data-act="new"]')); // 待つ：しまって、ポスターの一覧に戻る
check(r, 'しまうと、ポスターの一覧から外れる', !(await page.locator('.pen-grid [data-act="put"]').count()));
await page.click('.sheet-close'); await page.waitForSelector('#modal-root', { state: 'hidden' });
await page.click('#sketchbook-btn'); await page.waitForSelector(M('.sketch-grid'));
const stored = page.locator('.sketch-grid .pen-item', { hasText: 'しまってある' });
check(r, 'しまった絵は、スケッチブックに「しまってある」と並ぶ', await stored.count() === 1);
await stored.click(); await page.waitForSelector(M('[data-act="restore"]')); // 待つ：絵の画面が開く
await page.click('[data-act="restore"]'); await page.waitForSelector(M('.sketch-grid')); // 待つ：戻して、スケッチブックに戻る
check(r, '「また使う」で、ポスターの一覧に戻る', !(await page.locator('.sketch-grid .pen-item', { hasText: 'しまってある' }).count()));
const keysBefore = (await readDb()).keys.length;
await page.locator('.sketch-grid .pen-item', { hasText: 'ポスター' }).filter({ has: page.locator('.self-mark') }).first().click(); await page.waitForSelector(M('[data-act="throw"]')); // 待つ：絵の画面が開く
await page.click('[data-act="throw"]'); await page.waitForSelector(M('[data-act="save-throw"]')); // 待つ：すてる確かめが開く
check(r, 'すてる確かめに、ダウンロードしてからすてるがある', (await page.textContent('.sheet')).includes('もとに戻せません'));
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('[data-act="save-throw"]')]); // 待つ：絵のダウンロードが始まる
await page.waitForSelector(M('.sketch-grid')); // 待つ：すてて、スケッチブックに戻る
check(r, 'ダウンロードしてからすてると、PNG が保存される', /\.png$/.test(dl.suggestedFilename()), dl.suggestedFilename());
const keysAfter = (await readDb()).keys.length;
check(r, 'すてた絵は、保存したときに images からも消える', keysAfter < keysBefore, `${keysBefore} → ${keysAfter}`);

// 10. images から読めない絵：名前を消さずに代わりの絵を出す。指されていない絵も消さない
db = await readDb();
const petId = db.state.pet.image.slice('img:'.length);
await editImages({ remove: [petId], put: { orphan2: 'x' } });
await reopen();
db = await readDb();
check(r, '読めない絵は、代わりの絵を出す', (await petSrc())?.startsWith('assets/missing.svg#'));
check(r, '読めない絵があると、起動時に知らせる', (await page.textContent('#toast')).includes('読み込めませんでした'));
check(r, '読めない絵も、セーブには名前（img:<id>）が残る', db.state.pet.image === 'img:' + petId);
check(r, '読めない絵があるときは、指されていない絵を消さない', db.keys.includes('orphan2'));
const out = await zipFiles();
check(r, '書き出す zip にも、読めない絵は名前で残る（代わりの絵のファイルは入れない）', out.json.includes(`"img:${petId}"`) && !out.json.includes('missing.svg') && !out.names.some(n => n.includes(petId)), out.names.join());
// 絵が読めるようになる（ここでは、同じ名前で入れ直す）→ 開き直すと絵が戻り、指されていない絵も消える
await editImages({ put: { [petId]: 'png' } });
await reopen();
db = await readDb();
check(r, '絵が読めるようになると、名前から絵が戻る', (await petSrc())?.startsWith('blob:'));
check(r, 'すべて読めると、指されていない絵を消す', !db.keys.includes('orphan2'));

// 11. IndexedDB が使えない（localStorage だけ）：絵は data: の文字のままセーブ本体に入れて、容量が許すかぎり遊べる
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
// IndexedDB が使えないときに zip を読み込むと、zip の絵は data: の文字で localStorage に入る（名前だけにならない）
const keep = ls; // 下で、IndexedDB が戻ったときに読むセーブ
await pickZip(zipPath, 'IndexedDB が使えなくても、zip を読み込める');
const ls2 = await page.evaluate(KEY => JSON.parse(localStorage.getItem(KEY)), DB);
check(r, 'IndexedDB が使えないときに読み込んだ zip の絵は、data: の文字で localStorage に入る', ls2.pet.image.startsWith('data:image/'), ls2.pet.image.slice(0, 20));
await page.evaluate(({ KEY, body }) => localStorage.setItem(KEY, JSON.stringify(body)), { KEY: DB, body: keep });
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

// 12. 遊んでいる間に、ほかのタブで新しいゲーム（データベースのバージョンが上）が開く → こちらは接続を譲り、読み込み直してもらう
// 新しいゲームのふりは、いまのバージョンより1つ上でデータベースを開いて作る（このあとの確かめは、すべてこの上で）
// テストの道具の都合で、別のタブではなく同じページから開く（ゲームの接続から見れば、別の接続なので同じこと）
const lsBefore = await page.evaluate(KEY => localStorage.getItem(KEY), DB);
const upgraded = await page.evaluate(DB => new Promise(res => {
  const peek = indexedDB.open(DB);
  peek.onsuccess = () => {
    const v = peek.result.version; peek.result.close();
    const q = indexedDB.open(DB, v + 1);
    q.onupgradeneeded = () => q.result.createObjectStore('newer');
    q.onsuccess = () => { q.result.close(); res(v + 1); };
    q.onblocked = () => res('blocked'); // 古いタブが接続を譲らないと、ここで止まる
  };
}), DB);
check(r, '新しいゲームがデータベースを新しくしようとすると、開いているゲームは接続を譲る', typeof upgraded === 'number', String(upgraded));
await page.waitForSelector('#modal-root:not([hidden]) [data-act="reload"]'); // 待つ：読み込み直してほしい、の知らせが開く
check(r, '譲ったあとは、読み込み直してもらう', (await page.textContent('.sheet')).includes('ほかのタブで、新しいゲーム'));

// 13. 新しいゲームのデータベースがあるところで、古いゲームを開く → localStorage に逃げず、読み込み直してもらう
await page.reload();
await passSplash(page); // 待つ：起動の完了（読み込み直してほしい、の知らせを出したところで止まる）
await page.waitForSelector('#modal-root:not([hidden]) [data-act="reload"]'); // 待つ：知らせが開く
check(r, '新しいゲームのセーブがあると、古いゲームは遊ばずに、読み込み直してもらう', (await page.textContent('.sheet')).includes('新しいゲームで保存されています') && !(await page.locator('.sheet-close').count()));
const saved = await page.evaluate(async () => (await import('/js/store.js')).save((await import('/js/store.js')).newState()));
check(r, 'そのときは、localStorage にもセーブしない（セーブが2つに分かれないように）', saved === 'failed' && await page.evaluate(KEY => localStorage.getItem(KEY), DB) === lsBefore);

finish(r, errors);
await close();
