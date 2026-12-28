// ゲームの状態とルール。画面描画からは切り離す（6章）。
import { PEN, STARTER_DISHES, GUESTS, ORDER_WEIGHTS, HOUSES, CAFE, SLOT_SIZES, PHASES, OUTINGS_PER_DAY, WALKS, WALK_TIERS, CAFE_LEVELS, HARAHARA, FAME, SHOP_START, NEW_ITEM_PRICE, SELF_DISCOUNT, FEELING, FACE_SLOTS, FEELING_FACE, CAFE_WAIT } from './data.js';

// IndexedDB のデータベースの名前と、localStorage のキー（設計書 3.18「IndexedDB の名前とバージョン」）
// 名前を変えると、空の別のデータベースになり、前のセーブが読めなくなる。だから正式リリースまでは変えない
// 末尾の -v2 はバージョンではなく、名前の一部（はじめからこの名前だった）
// 修正予定：正式リリースのとき（セーブを引き継がずにやり直せるとき）に、まぎらわしくない名前に変える（設計書 6章・8章）
const DB_NAME = 'oekaki-kurashi-v2';
const LS_KEY = 'oekaki-kurashi-v2'; // localStorage のキー。中身は DB_NAME と同じだが、役目が別なので分けて持つ（変えるときも同じく正式リリースで）
// 描いた物の id。同じ時刻に2つ作っても、かぶらないように乱数を足す（しまった物とも、かぶらないように）
const uid = head => head + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const clamp = n => Math.max(0, Math.min(100, Math.round(n)));

export function newState() {
  return {
    v: 1,
    started: false,
    day: 1,
    phase: 0,             // いまの時間帯（PHASES の番号。0＝朝）。おでかけから帰ると進む（設計書 3.7）
    coins: 350,
    mode: 'normal',       // 'normal' | 'harahara'
    modeNext: 'normal',   // 次の日から反映
    pet: null,            // { name, personality, image, self, createdDay }
    stats: { hunger: 70, mood: 70, bond: 30 },
    care: { dirty: 0, sick: 0, lonely: 0, status: 'ok' }, // status: ok | sick | escaped | gone
    shop: [], // コンビニに自分で足した商品だけ。はじめからある商品は SHOP_START から読む（shopItems。設計書 6.1）
    bag: { 's-cookie': 2, 's-ball': 1 }, // 持ち物（はじめはクッキー2つとボール） { 商品id: 個数 }。おもちゃは1つあれば何度でも遊べる
    decor: emptyDecor(),  // 描いた飾り。置き場所の大きさごと { small: [{ id, image, self, drawnDay, drawnAt, pen? }], … }（設計書 3.12）
    placed: {},           // 置き場所に置いている物 { 置き場所の id: 飾りの id }
    house: 'washitsu',
    owned: ['washitsu'],
    cafe: {
      level: 0,
      menu: STARTER_DISHES.map(id => penDish(id)),
      guestNo: 0,         // いま対応しているお客さまの通し番号（来た順に 0, 1, 2…）
      queue: [],          // 並んでいるお客さま [{ no, guest: GUESTS の id, wants: 料理の種類 }]。先頭がいまの人（設計書 3.19）
      picked: null,
      step: 'order',      // order | made | served
      waited: 0,          // いまのお客さまを待たせている秒数（カフェにいる間だけ数える）
      fame: 0,            // お店の評判（設計書 3.19）。出来ばえ「よい」のときだけ上がる。数字は画面に出さない
      talkIn: null,       // あと何人で、相棒がひとこと言うか（評判の段階が1つ上がってから数える。3.19）
    },
    served: 0,
    memories: [],         // 手直し前の絵・お別れした子（スケッチブックに並ぶ。名前は互換のため memories のまま）
    backupSuggested: false, // 書き出しのおすすめ（3日目。設計書 3.18）を出したか
    stored: [],           // しまった物 [{ list: 'menu' | 'shop' | 飾りの大きさ, item }]（スケッチブックに残る。設計書 3.18）
    sound: true,          // 音のオン・オフ（BGM と効果音の両方）
    bgmVolume: 0.5,
    seVolume: 0.7,
  };
}

function penDish(id) {
  const d = PEN.dish.find(x => x.id === id);
  return { id: 'm-' + id, name: d.name, cat: d.cat, price: d.price, image: d.src, self: false, sold: 0 };
}

// ---- 保存（IndexedDB、だめなら localStorage） ----
// データベースの中の入れ物（object store）の作り方を、データベースのバージョンの順に並べる（設計書 3.18）
// バージョン N のデータベースは、DB_STEPS の 1〜N 番目を通ったもの。入れ物を足す・消す・作り直すときは、ここに1つ足す
// （一度入れた手順は書き換えない。新しくはじめる人も、いつも1番目から順に通る）
// セーブの中身の書き方が変わるだけなら、ここではなく、フォーマットのバージョン（セーブの v。設計書 6章）のほう
const DB_STEPS = [
  db => db.createObjectStore('kv'),     // 1：セーブ本体（'state'）
  db => db.createObjectStore('images'), // 2：描いた絵（絵の id → Blob。#78）
];
const DB_VERSION = DB_STEPS.length;
// IndexedDB が使えるのに、このページからは使ってはいけないとき（設計書 3.18）
//   'newer'：もっと新しいゲームが、新しいバージョンでデータベースを作っている（古いタブ・古いブランチ）
//   'replaced'：開いている間に、新しいゲームがデータベースを新しくしようとした
// このときは localStorage にも逃げない（セーブが2つに分かれてしまうので）。読み込み直してもらう
let blocked = null, onBlocked = () => {};
export const storageBlocked = () => blocked;
export const whenStorageBlocked = fn => (onBlocked = fn);
const block = why => { if (!blocked) { blocked = why; onBlocked(why); } };
function idb() {
  return new Promise((res, rej) => {
    const q = indexedDB.open(DB_NAME, DB_VERSION);
    q.onupgradeneeded = e => { for (let i = e.oldVersion; i < DB_STEPS.length; i++) DB_STEPS[i](q.result); };
    q.onsuccess = () => {
      const db = q.result;
      // 新しいゲームがデータベースを新しくしたいときは、こちらの接続を閉じて譲る（閉じないと、相手はずっと待たされる）
      db.onversionchange = () => { db.close(); dbp = null; block('replaced'); };
      res(db);
    };
    q.onerror = () => {
      if (q.error?.name === 'VersionError') block('newer');
      dbp = null; rej(q.error);
    };
    // 古いゲームが接続を閉じずに開いたままだと、ここで待たされる（閉じてもらえば続く）
    q.onblocked = () => onBlocked('waiting');
  });
}
let dbp = null;
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// ---- 描いた絵の保存（設計書 3.18） ----
// セーブ本体の絵は、2つの形のどちらか（どちらも正式な形。古いセーブ用の一時的な形ではない）
//   img:<id>：images に1枚ずつ Blob で置いた絵を指す（ふつうはこちら）
//   data: の文字：セーブ本体にじかに入った絵（新しく描いた絵、IndexedDB が使えず localStorage に入れたとき、古いセーブ）
// 遊んでいる間（メモリの中の state）は、絵を blob: の URL で持つ。画面側は、いままでどおり image をそのまま <img> や絵の板に使える
// data: の文字の絵は、次に保存するときに Blob にして images に入れ、state の中を blob: の URL に置き換える
// images から読めなかった絵は、名前を消さずに代わりの絵（MISSING）を出す。保存するときは img:<id> に戻すので、読めるようになれば絵も戻る
const IMG = 'img:';
const MISSING = 'assets/missing.svg#'; // 読めなかった絵の代わり。#<id> を付けて、1枚ずつ違う URL にする（URL から id に戻せるように）
const pics = { url: new Map(), id: new Map(), waiting: new Map() }; // id → URL、URL → id、まだ images に入っていない絵（id → { blob, data }）
const isData = v => typeof v === 'string' && v.startsWith('data:image/');
export const isMissing = v => typeof v === 'string' && v.startsWith(MISSING);
// state の中で、読めなかった絵の数（起動時の知らせに使う）
export function missingPictures(s) {
  let n = 0;
  eachString(s, v => { if (isMissing(v)) n++; });
  return n;
}
// state の中の文字を、すべて fn に通す（fn が文字を返したら、そこを置き換える）
function eachString(o, fn) {
  if (!o || typeof o !== 'object') return;
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (typeof v === 'string') { const n = fn(v); if (typeof n === 'string') o[k] = n; }
    else eachString(v, fn);
  }
}
function dataToBlob(data) {
  const [head, body] = data.split(','), type = head.slice(5).split(';')[0], bin = atob(body), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type });
}
function adopt(id, blob) {
  const url = URL.createObjectURL(blob);
  pics.url.set(id, url); pics.id.set(url, id);
  return url;
}
function hold(id) {
  const url = MISSING + id;
  pics.url.set(id, url); pics.id.set(url, id);
  return url;
}
// 新しく描いた絵を blob: の URL に置き換える（images に入れるのは save）
function takeNewPictures(s) {
  eachString(s, v => {
    if (!isData(v)) return;
    const id = uid(''), blob = dataToBlob(v);
    pics.waiting.set(id, { blob, data: v });
    return adopt(id, blob);
  });
}
// セーブ本体に入れる形の写し（blob: の URL → img:<id>）。dataFor：images に入っていない絵は、data: の文字のまま入れる（localStorage 用）
function bodyOf(s, dataFor = false) {
  const c = structuredClone(s);
  eachString(c, v => {
    const id = pics.id.get(v);
    if (id == null) return;
    return (dataFor && pics.waiting.get(id)?.data) || IMG + id;
  });
  return c;
}
// 読み込んだセーブの img:<id> を、images の絵の blob: の URL にする。読めない絵（IndexedDB が使えない・絵がない）は代わりの絵に
// prune：セーブから指されていない絵を images から消す（すてた絵など）。読めない絵が1枚でもあるときは消さない（どこかおかしいので、念のため）
export async function attachPictures(s, prune = false) {
  const ids = new Set();
  eachString(s, v => { if (v.startsWith(IMG)) ids.add(v.slice(IMG.length)); });
  let store = null;
  try {
    dbp = dbp || idb();
    store = (await dbp).transaction('images', prune ? 'readwrite' : 'readonly').objectStore('images');
  } catch {}
  if (store) {
    for (const id of ids) {
      if (pics.url.has(id) && !isMissing(pics.url.get(id))) continue;
      const blob = await req(store.get(id)).catch(() => null);
      if (blob) adopt(id, blob);
    }
    const all = [...ids].every(id => pics.url.has(id) && !isMissing(pics.url.get(id)));
    if (prune && all) for (const key of await req(store.getAllKeys())) if (!ids.has(key)) store.delete(key);
  }
  eachString(s, v => {
    if (!v.startsWith(IMG)) return;
    const id = v.slice(IMG.length), url = pics.url.get(id);
    return url && !isMissing(url) ? url : hold(id);
  });
}
// ---- 保存できる場所の残り（設計書 3.18）：絵の数の上限はブラウザが決める。残りが少ないときは、新しく描けなくする ----
export const LOW_SPACE = 20 * 1024 * 1024; // 残りがこれを切ったら（8章。提案の数）
// 描く画面をすぐ出せるよう、残りは保存のたびに測っておき（checkSpace）、spaceLow はその結果を返す
let low = false, lowForTest = false;
export const setLowSpaceForTest = on => (lowForTest = on);
export const spaceLow = () => lowForTest || low;
export async function checkSpace() {
  try { const { quota, usage } = await navigator.storage.estimate(); low = quota - usage < LOW_SPACE; } catch { low = false; } // わからないときは止めない
}
// できるだけ長く残してもらうよう、ブラウザに頼む。認められなくても何もしない
export function askToKeep() { try { navigator.storage?.persist?.().catch(() => {}); } catch {} }
// しばらく続けて遊んでくれた人に、一度だけ書き出しをすすめる（ゲームの中で3日目から）
export const BACKUP_DAY = 3;
export const shouldSuggestBackup = s => s.started && s.day >= BACKUP_DAY && !s.backupSuggested;

// ---- zip での書き出し・読み込み（設計書 3.18） ----
// zip の中：save.json（{ format, state }。絵は img:<id>）と images/<id>.<webp|png>、人が読む README.txt（読み込みでは使わない）
const EXT = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }, TYPE = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg' };
export async function saveFiles(s) {
  takeNewPictures(s);
  const body = bodyOf(s), ids = new Set();
  eachString(body, v => { if (v.startsWith(IMG)) ids.add(v.slice(IMG.length)); });
  const images = [];
  for (const id of ids) {
    if (isMissing(pics.url.get(id))) continue; // 読めない絵は、ファイルを入れず名前だけ残す（読み込んだ先で読めれば戻る）
    const blob = await (await fetch(pics.url.get(id))).blob();
    images.push({ name: `images/${id}.${EXT[blob.type] || 'png'}`, data: new Uint8Array(await blob.arrayBuffer()) });
  }
  return { json: JSON.stringify({ format: 'oekaki-kurashi', state: body }), images };
}
// zip の中身（名前 → Uint8Array）からセーブを作る。フォルダに入れ直した zip でも読めるよう、名前の終わりで探す
// zip に入っていない絵は img:<id> の名前のまま返す（読めなかった絵を書き出したとき）。読み込む側で attachPictures を通す
export function stateFromFiles(files) {
  const dec = new TextDecoder(), names = [...files.keys()];
  const jsonName = names.find(n => n === 'save.json' || n.endsWith('/save.json'));
  if (!jsonName) throw Error('このゲームのセーブではありません');
  let x;
  try { x = JSON.parse(dec.decode(files.get(jsonName))); } catch { throw Error('セーブのファイルが壊れています'); }
  if (x.format !== 'oekaki-kurashi' || !valid(x.state)) throw Error('このゲームのセーブではありません');
  const byId = new Map(names.map(n => { const m = n.match(/(?:^|\/)images\/([^/]+)\.(\w+)$/); return m && [m[1], { name: n, type: TYPE[m[2].toLowerCase()] || 'image/png' }]; }).filter(Boolean));
  eachString(x.state, v => {
    if (!v.startsWith(IMG)) return;
    const id = v.slice(IMG.length), f = byId.get(id);
    if (!f) return;
    if (!pics.url.has(id) || isMissing(pics.url.get(id))) {
      // data: の文字も作っておく（IndexedDB が使えないときは、これを localStorage に入れる）
      const bytes = files.get(f.name), blob = new Blob([bytes], { type: f.type });
      let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      pics.waiting.set(id, { blob, data: `data:${f.type};base64,${btoa(bin)}` }); adopt(id, blob);
    }
    return pics.url.get(id);
  });
  return x.state;
}

export async function load() {
  if (blocked) return newState();
  try {
    dbp = dbp || idb();
    const db = await dbp;
    const v = await req(db.transaction('kv').objectStore('kv').get('state'));
    if (valid(v)) { await attachPictures(v, true); return v; }
  } catch {}
  if (blocked) return newState(); // 新しいゲームのデータベースがあるときは、localStorage の古いセーブを読まない
  // IndexedDB が使えないときは localStorage から。data: の文字の絵はそのまま使え、img:<id> の絵は読めれば読む（読めなければ代わりの絵）
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY));
    if (valid(v)) { await attachPictures(v); return v; }
  } catch {}
  return newState();
}
// 保存の結果：'ok'（IndexedDB に入った）・'fallback'（localStorage に入った）・'failed'（どちらにも入らなかった）
// 開発用に、わざと失敗させられる（設定の開発用ボタン）
let failForTest = false;
export const setSaveFailForTest = on => (failForTest = on);
export async function save(s) {
  if (failForTest || blocked) return 'failed';
  takeNewPictures(s);
  try {
    dbp = dbp || idb();
    const db = await dbp;
    const waiting = [...pics.waiting];
    await new Promise((res, rej) => {
      // 新しい絵とセーブ本体を、1つのまとまりで入れる（片方だけ入ることがないように）
      const t = db.transaction(['kv', 'images'], 'readwrite');
      const body = bodyOf(s), used = new Set();
      eachString(body, v => { if (v.startsWith(IMG)) used.add(v.slice(IMG.length)); });
      const images = t.objectStore('images');
      for (const [id, { blob }] of waiting) images.put(blob, id);
      t.objectStore('kv').put(body, 'state');
      // どこからも指されていない絵（すてた絵など）を消す。保存できる場所が、すぐ空く
      // 読めない絵があるときは消さない（どこかおかしいので、念のため。attachPictures と同じ）
      if (!missingPictures(s)) images.getAllKeys().onsuccess = e => { for (const key of e.target.result) if (!used.has(key)) images.delete(key); };
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error); // 容量が足りないときは abort になる
    });
    for (const [id] of waiting) pics.waiting.delete(id);
    return 'ok';
  } catch {
    if (blocked) return 'failed'; // 新しいゲームのデータベースがあるときは、localStorage に逃げない（セーブが2つに分かれる）
    // IndexedDB が使えないときは localStorage に。まだ images に入っていない絵は data: の文字のまま入れ、容量が許すかぎり遊べるようにする
    // images に入っている絵（読めなかった絵も）は img:<id> のまま。名前を消さないので、IndexedDB が使えるようになれば絵も戻る
    try { localStorage.setItem(LS_KEY, JSON.stringify(bodyOf(s, true))); return 'fallback'; } catch { return 'failed'; }
  }
}
// 保存しているものをすべて消す（最初からやり直す）
export async function wipe() {
  try {
    dbp = dbp || idb();
    const db = await dbp;
    await new Promise((res, rej) => {
      const t = db.transaction(['kv', 'images'], 'readwrite');
      t.objectStore('kv').clear(); t.objectStore('images').clear();
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
    });
  } catch {}
  try { localStorage.removeItem(LS_KEY); } catch {}
}
export const valid = s => !!s && s.v === 1 && typeof s.day === 'number' && s.cafe && Array.isArray(s.cafe.menu);
// 古いセーブに足りない項目を補い、古いフォーマットを直す
// 正式リリースまでの仮のマイグレーション。正式リリースのときに捨て、フォーマットのバージョンごとの
// マイグレーション { from, to, run } の一覧に置き換える（設計書 6章）。ここに足す処理も、そのとき整理する
export function upgrade(s) {
  s.phase ??= 0;
  // 以前のセーブは、はじめからある商品もセーブに写していた → 外す（はじめからある商品は SHOP_START から読む）
  s.shop = (s.shop ?? []).filter(x => !SHOP_START.some(b => b.id === x.id));
  // 以前のセーブは、飾っていたポスターの絵そのものを poster に持っていた → 一覧の1枚目に移して飾る（設計書 3.9）
  if (s.poster && typeof s.poster === 'object') {
    const old = { id: 'p-old', image: s.poster.image, self: !!s.poster.self, drawnDay: s.poster.drawnDay ?? null };
    s.posters = [old, ...(s.posters ?? [])]; s.poster = old.id;
  }
  // 以前のセーブは、ポスターだけを posters / poster に持っていた → 壁の飾りに移し、飾っていた1枚を壁の1つ目に置く（設計書 3.12）
  s.decor = { ...emptyDecor(), ...s.decor };
  s.placed ??= {};
  if (s.posters) {
    s.decor.wall.push(...s.posters);
    if (s.poster) s.placed.wall1 = s.poster;
  }
  delete s.posters; delete s.poster;
  if (s.cafe) s.cafe.fame ??= 0;
  // 以前のセーブは、お客さまと頼む種類を通し番号から決めていた（5人が決まった順で、頼む種類も人ごとに決まっていた）
  // → いま並んでいる分を、その決め方で cafe.queue に写す。選んでいた料理と注文が合ったままになる（設計書 3.19）
  if (s.cafe && !Array.isArray(s.cafe.queue)) {
    const order = ['hana', 'sora', 'kohaku', 'tora', 'mugi'], wants = { hana: 'sweet', sora: 'drink', kohaku: 'meal', tora: 'salty', mugi: 'sweet' };
    const no = s.cafe.guestNo ?? 0;
    s.cafe.queue = Array.from({ length: CAFE_LEVELS[s.cafe.level ?? 0].seats + 1 }, (_, i) => { const id = order[(no + i) % order.length]; return { no: no + i, guest: id, wants: wants[id] }; });
  }
  s.bag ??= {};
  s.stored ??= [];
  s.bgmVolume ??= 0.5; s.seVolume ??= s.volume ?? 0.7; // 以前は音量が1つだった
  delete s.food; delete s.volume;
  return s;
}

// ---- 上限（いっぱいのときは、描く前に止める。描き終わってから入らない、をなくす） ----
// いっぱいのときは「しまう」で空ける（しまった物はスケッチブックに残り、また使える。設計書 3.9）
export const MENU_MAX = 12, SHOP_MAX = 24;
export const menuFull = s => s.cafe.menu.length >= MENU_MAX;
export const shopFull = s => shopItems(s).length >= SHOP_MAX;

// ---- 倍率（ハラハラモード） ----
export const gainRate = s => (s.mode === 'harahara' ? HARAHARA.multiplier : 1);
function gain(s, key, n) { s.stats[key] = clamp(s.stats[key] + n * gainRate(s)); }
function earn(s, n) { const v = Math.round(n * gainRate(s)); s.coins += v; return v; }

export function canAct(s) {
  if (s.care.status === 'gone') return 'お別れした子とは、もう遊べません。';
  if (s.care.status === 'escaped') return 'いま、外へ出てしまっています。';
  return null;
}

// ---- 相棒の気持ち（設計書 3.8）----
// 気持ちは毎回いまの状態から決め、セーブには入れない。「うれしい」の時刻だけ、セーブの外に覚えておく
const joyAt = new WeakMap();
const cheer = s => joyAt.set(s, Date.now());
// しょんぼりの理由（NEEDS のキー）。ハラハラモードのさみしさは「すねる」に回すので入れない
export function needs(s) {
  const c = s.care, list = [];
  if (c.status === 'sick') list.push('sick');
  if (s.stats.hunger < FEELING.hungry) list.push('hunger');
  if (c.dirty >= FEELING.dirty) list.push('dirty');
  if (c.lonely >= FEELING.lonely && s.mode !== 'harahara') list.push('lonely');
  return list;
}
// いまの気持ち（FEELINGS のキー）。相棒がそこにいないとき（逃げた・お別れした）は null
// out：おでかけ中（カフェ・コンビニ・おさんぽ）。外ではしょんぼり・すねているを見せず「ふつう」にする（2026-12-07）
// 汚れやさみしさは裏でいつもどおり数えるので、おへやに帰ると本当の気持ちに戻る
const GLOOMY = ['down', 'sulky'];
export function feeling(s, now = Date.now(), { out = false } = {}) {
  const f = feelingAtHome(s, now);
  return out && GLOOMY.includes(f) ? 'normal' : f;
}
function feelingAtHome(s, now) {
  if (!s.started || !s.pet || s.care.status === 'gone' || s.care.status === 'escaped') return null;
  if (now - (joyAt.get(s) ?? -Infinity) < FEELING.happySec * 1000) return 'happy';
  if (s.mode === 'harahara' && s.care.lonely >= FEELING.lonely) return 'sulky';
  if (needs(s).length) return 'down';
  if (s.stats.mood >= FEELING.cheerful) return 'cheerful';
  return 'normal';
}

// 表情の差分（3.8）。いまの気持ちで見せる絵（still）と、話している間に交互に出す絵（talk。なければ null で、揺れで代わりにする）
// 魔法のペンの子は、一覧の行の faces から引く（セーブの絵の場所で探す。絵ファイルの名前は変えない決まり。6.1）
// 自分で描いた子の差分は、いずれ pet.faces に入る
export function petFaces(s, f) {
  const p = s.pet;
  if (!p) return { still: null, talk: null };
  const faces = p.faces || PEN.companion.find(c => c.src === p.image)?.faces || {};
  const find = slot => slot && (faces[slot] ? slot : FACE_SLOTS[slot].backup.find(b => faces[b])) || null;
  const used = find(FEELING_FACE[f]);
  const talkSlot = used === null ? find('talk') : used === 'smile' ? find('smileTalk') : null;
  return { still: used ? faces[used] : p.image, talk: talkSlot ? faces[talkSlot] : null };
}

// ---- お世話 ----
// ---- コンビニとバッグ ----
// お店に並ぶ商品：はじめからある商品（SHOP_START。data.js の PEN から作る）＋ 自分で足した商品（セーブ）
// はじめからある商品をセーブに写さないので、PEN に shop を足せば、いま遊んでいる人のお店にも並ぶ
export const shopItems = s => [...SHOP_START, ...s.shop];
export const priceOf = item => item.price;
export function buyItem(s, id) {
  const it = shopItems(s).find(x => x.id === id);
  if (!it) throw Error('商品が見つかりません');
  if (it.kind === 'toy' && s.bag[id]) throw Error('もう持っています');
  if (s.coins < it.price) throw Error(`コインが足りません（${it.price}コイン）`);
  s.coins -= it.price;
  s.bag[id] = (s.bag[id] || 0) + 1;
  return it;
}
export function addShopItem(s, { kind, toy, name, image, self }) {
  if (shopFull(s)) throw Error(`商品は${SHOP_MAX}個までです`);
  const base = NEW_ITEM_PRICE[kind];
  const it = { id: uid('s-'), kind, name, image, self, drawnDay: s.day, drawnAt: Date.now(), price: self ? Math.round(base * SELF_DISCOUNT) : base, ...(kind === 'toy' ? { toy } : {}) };
  s.shop.push(it);
  return it;
}
// バッグの中身は、しまった商品でも使える（お店に並ばなくなるだけ）
const bagItem = (s, id) => shopItems(s).find(x => x.id === id) ?? s.stored.find(x => x.list === 'shop' && x.item.id === id)?.item;
export const bagItems = (s, kind) => [...shopItems(s), ...s.stored.filter(x => x.list === 'shop').map(x => x.item)].filter(x => x.kind === kind && s.bag[x.id] > 0);
export function useFood(s, id) {
  const no = canAct(s); if (no) throw Error(no);
  const it = bagItem(s, id);
  if (!it || !(s.bag[id] > 0)) throw Error('バッグに入っていません');
  s.bag[id]--;
  gain(s, 'hunger', 30);
  gain(s, 'bond', it.self ? 8 : 3);
  cheer(s);
  return it;
}
export function toyFor(s, id) {
  const no = canAct(s); if (no) throw Error(no);
  const it = bagItem(s, id);
  if (!it || !(s.bag[id] > 0)) throw Error('バッグに入っていません');
  return it;
}
export function pet(s) {
  if (canAct(s)) return false;
  gain(s, 'bond', 2); gain(s, 'mood', 2);
  s.care.lonely = 0;
  cheer(s);
  return true;
}
// ミニゲームの結果を受け取る（3.4）
export function applyPlay(s, result, toy) {
  if (!result.done) return;
  gain(s, 'mood', result.quality === 'good' ? 25 : 18);
  gain(s, 'bond', toy?.self ? 9 : 5);
  s.stats.hunger = clamp(s.stats.hunger - 6);
  s.care.lonely = 0;
  cheer(s);
}
export function applyBath(s, result) {
  if (!result.done) return;
  s.care.dirty = 0;
  if (s.care.status === 'sick') { s.care.status = 'ok'; s.care.sick = 0; }
  gain(s, 'mood', result.quality === 'good' ? 10 : 5);
  gain(s, 'bond', result.quality === 'good' ? 6 : 4);
  cheer(s);
}

// ---- 1日の区切りとおでかけ（設計書 3.7） ----
export const phaseName = s => PHASES[s.phase];
// おでかけできるか（朝と昼だけ。夕方はできない）
export const canGoOut = s => s.phase < OUTINGS_PER_DAY;
// まだ一度もおでかけしていないか（おやすみのひとことを変える）
export const notOutYet = s => s.phase === 0;
// おでかけから帰る：時間帯が1つ進む
export function comeHome(s) { s.phase = Math.min(s.phase + 1, PHASES.length - 1); }

// ---- おさんぽ（設計書 3.13） ----
// rnd：0〜1 を返す関数（テストで決まった値を渡せるように）
const weighted = (weights, rnd) => {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rnd() * total;
  for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r < 0) return i; }
  return weights.length - 1;
};
export const walkById = id => WALKS.find(w => w.id === id);
// 分かれ道の2択：名前と、それぞれ別々に引いた段（見つかる確率）と、その段のヒントのことば
export function walkFork(walk, rnd = Math.random) {
  const names = walk.forks[Math.floor(rnd() * walk.forks.length)];
  const used = [];
  return names.map(name => {
    const tier = weighted(walk.tiers, rnd), hints = WALK_TIERS[tier].hints.filter(h => !used.includes(h)); // 2つが同じことばにならないように
    const hint = hints[Math.floor(rnd() * hints.length)];
    used.push(hint);
    return { name, tier, chance: WALK_TIERS[tier].chance, hint };
  });
}
// 選んだ道で、プレゼントが見つかるか試す。見つかれば中身（コンビニの商品）を決めてバッグに入れ、その商品を返す
// 中身は行き先の重み（find）で種類を選ぶ。おもちゃは持っていないものだけ。持っていないおもちゃがなければ、ごはんにする
export function walkTry(s, walk, choice, rnd = Math.random) {
  if (rnd() >= choice.chance) return null;
  const items = shopItems(s), toys = items.filter(x => x.kind === 'toy' && !s.bag[x.id]), foods = items.filter(x => x.kind === 'food');
  let kind = ['toy', 'food'][weighted([walk.find.toy, walk.find.food], rnd)];
  if (kind === 'toy' && !toys.length) kind = 'food';
  const list = kind === 'toy' ? toys : foods;
  if (!list.length) return null;
  const it = list[Math.floor(rnd() * list.length)];
  s.bag[it.id] = (s.bag[it.id] || 0) + 1;
  return it;
}
// おさんぽから帰ったとき：さみしさは 0、うれしい気持ちが上がり、行き先に応じて汚れがたまる
export function walkDone(s, walk) {
  s.care.lonely = 0;
  gain(s, 'mood', 15);
  gain(s, 'bond', 4);
  s.care.dirty += walk.dirt;
  cheer(s);
}

export function nextDay(s) {
  s.day++;
  s.phase = 0;
  s.stats.hunger = clamp(s.stats.hunger - 15);
  s.stats.mood = clamp(s.stats.mood - 8);
  s.mode = s.modeNext;
  if (s.care.status === 'escaped') s.care.status = 'ok';
  s.care.lonely = 0; // 一晩いっしょに過ごしたので、さみしさはなくなる（よごれはそのまま）
}

// 遊んでいる間だけ進む時計（3.5）。place はいまいる場所（さみしさの増え方が変わる：FEELING.lonelyRate）
export function tick(s, dt, place = 'room') {
  if (!s.started || s.care.status === 'gone') return null;
  const c = s.care;
  c.dirty += dt;
  c.lonely += dt * (FEELING.lonelyRate[place] ?? 1);
  // カフェにいて、まだ出せていない間だけ、お客さまの待ち時間を数える。CAFE_WAIT 秒をこえたとき1回だけ知らせる
  let waitEv = null; // ほかの出来事（病気など）がなければ、これを返す
  if (place === 'cafe' && s.cafe.step !== 'served') {
    const before = s.cafe.waited ?? 0;
    s.cafe.waited = before + dt;
    if (before < CAFE_WAIT && s.cafe.waited >= CAFE_WAIT) waitEv = 'cafe-wait';
  }
  s.stats.hunger = clamp(s.stats.hunger - dt * 0.05);
  if (s.mode !== 'harahara') return c.dirty > HARAHARA.dirtyToSick && Math.floor(c.dirty) % 60 === 0 ? 'dirty-hint' : waitEv;
  if (c.status === 'ok' && c.dirty >= HARAHARA.dirtyToSick) { c.status = 'sick'; c.sick = 0; return 'sick'; }
  if (c.status === 'sick') {
    c.sick += dt;
    if (c.sick >= HARAHARA.sickToGone) { farewell(s); return 'gone'; }
  }
  if (c.status === 'ok' && c.lonely >= HARAHARA.lonelyToEscape && (s.stats.bond < 40 || s.stats.mood < 30)) { c.status = 'escaped'; return 'escaped'; }
  return waitEv;
}
export function bringBack(s) { s.care.status = 'ok'; s.care.lonely = 0; gain(s, 'bond', 3); }

function farewell(s) {
  s.care.status = 'gone';
  s.memories.push({ kind: 'farewell', name: s.pet.name, image: s.pet.image, self: s.pet.self, day: s.day, drawnAt: s.pet.drawnAt ?? null });
}
// 新しい相棒を迎え直す。おうちと、その中の飾り（設計書 3.12）、お店、思い出などはそのまま残す
export function startOver(s) {
  const keep = { shop: s.shop, bag: s.bag, coins: s.coins, house: s.house, owned: s.owned, decor: s.decor, placed: s.placed, cafe: s.cafe, memories: s.memories, stored: s.stored, served: s.served, sound: s.sound, bgmVolume: s.bgmVolume, seVolume: s.seVolume, day: s.day, phase: s.phase };
  Object.assign(s, newState(), keep);
}

// ---- 相棒 ----
// layers：エディタで描いた子の、描く・塗るの2枚（手直しで分かれたまま開く。設計書 3.16）。魔法のペンの子にはない
export function createPet(s, { name, personality, image, self, layers = null }) {
  s.pet = { name, personality, image, self, createdDay: s.day, drawnDay: s.day, drawnAt: Date.now(), ...(layers ? { layers } : {}) };
  s.started = true;
}
// 名前と性格は固定。絵は手直しのみ。はじめの3日間だけ白紙から描き直せる（3.6）
export const canRedrawFresh = s => s.day - (s.pet?.createdDay ?? s.day) < 3;
// 相棒の絵を替える。手直し（自分で描いた子に描き足す）と、はじめの3日間の描き直し（自分で描く／魔法のペン）の両方
export function touchUpPet(s, image, self = true, layers = null) {
  s.memories.push({ kind: 'before', name: s.pet.name, image: s.pet.image, self: s.pet.self, day: s.day, drawnAt: s.pet.drawnAt ?? null }); // 描いた時刻は前の絵のまま引き継ぐ
  s.pet.image = image;
  s.pet.self = self;
  if (layers) s.pet.layers = layers; else delete s.pet.layers; // 2枚は、いまの絵の分だけ持つ
  s.pet.drawnDay = s.day;
  s.pet.drawnAt = Date.now();
}
// 手直し（描き足し）できるのは、自分で描いた子だけ（設計書 2.7）
export const canTouchUp = s => !!s.pet?.self;

// ---- カフェ ----
// ---- お客さまの並び（設計書 3.19） ----
// 来る人と頼む料理の種類は、別々に引いて組み合わせる。並んでいる分（いまの人 ＋ 奥の席の人）は cafe.queue に持ち、開き直しても変わらない
// 来る人：並んでいる人を除いた中から、同じ確率で引く（次のお客さまに進むときは、いま帰る人も候補に入る）
// 料理の種類：ORDER_WEIGHTS の重みで引く
const pickWeighted = weights => {
  let r = Math.random() * Object.values(weights).reduce((a, b) => a + b, 0);
  for (const [k, w] of Object.entries(weights)) if ((r -= w) < 0) return k;
  return Object.keys(weights)[0];
};
function fillQueue(s) {
  const q = (s.cafe.queue ??= []), need = CAFE_LEVELS[s.cafe.level].seats + 1;
  while (q.length < need) {
    const taken = new Set(q.map(x => x.guest)), pool = GUESTS.filter(g => !taken.has(g.id));
    const g = pool[Math.floor(Math.random() * pool.length)];
    q.push({ no: s.cafe.guestNo + q.length, guest: g.id, wants: pickWeighted(ORDER_WEIGHTS) });
  }
}
// 並びの1人を、画面で使う形にする（そのお客さまの、頼む種類に合わせたセリフ）
function visitor({ guest: id, wants }) {
  const g = GUESTS.find(x => x.id === id) || GUESTS[0], by = g.by[wants] || {};
  const line = k => by[k] ?? g[k] ?? '';
  return { id: g.id, name: g.name, pen: g.pen, wants, ask: line('ask'), wait: line('wait'), poor: line('poor'), thanks: line('thanks'), special: line('special') };
}
// お店にいるお客さまの並び：先頭がいま対応している人、そのあとが奥の席で待っている人（このあと順に来る）。待つ人数は店の大きさで決まる
// no はお客さまの通し番号（同じ人が2回目に来たときと見分ける。3D でひとりずつ動かすのに使う）
export const cafeQueue = s => { fillQueue(s); return s.cafe.queue.slice(0, CAFE_LEVELS[s.cafe.level].seats + 1).map(x => ({ no: x.no, guest: visitor(x) })); };
export const guest = s => cafeQueue(s)[0].guest;
export const waitingGuests = s => cafeQueue(s).slice(1).map(x => x.guest);
export const matches = s => s.cafe.menu.filter(m => m.cat === guest(s).wants);
export function pickDish(s, id) {
  const m = s.cafe.menu.find(x => x.id === id);
  if (!m) throw Error('メニューが見つかりません');
  if (m.cat !== guest(s).wants) throw Error('注文とちがう種類です');
  s.cafe.picked = id;
}
export function applyCook(s, result) {
  if (!result.done) return;
  s.cafe.step = 'made';
  s.cafe.quality = result.quality;
}
export function serveDish(s) {
  if (s.cafe.step !== 'made') throw Error('先に料理を作ってください');
  const m = s.cafe.menu.find(x => x.id === s.cafe.picked);
  const first = m.sold === 0 && m.self;
  const base = Math.round(m.price * CAFE_LEVELS[s.cafe.level].bonus);
  // 報酬の3段：完成でお代、出来ばえ「よい」で評判、自分で描いた料理を初めて出すと新作ボーナス（設計書 3.4・3.19）
  // 評判はやりこみ要素なので、コインには足さない（いままでのチップはやめた）
  const total = earn(s, base + (first ? 80 : 0));
  const was = fameLevel(s), fame = s.cafe.quality === 'good' ? FAME.gain[s.cafe.level] : 0;
  s.cafe.fame = (s.cafe.fame ?? 0) + fame;
  const fameUp = fameLevel(s) > was ? fameLevel(s) : 0; // 段階が上がったら、その段階（1〜）
  m.sold++;
  s.served++;
  s.care.lonely = 0; // いっしょにお客さまに出したので、さみしくない
  s.cafe.step = 'served';
  gain(s, 'bond', 1);
  return { total, first, fame, fameUp, self: m.self, dish: m, quality: s.cafe.quality || 'normal' };
}
// 評判の段階（0〜FAME.steps.length）。ごほうび（トロフィーなど）を出す目安に使う（設計書 3.19）
export const fameLevel = s => FAME.steps.filter(n => (s.cafe.fame ?? 0) >= n).length;
// 返すのは、相棒のひとこと（なければ null）
export function nextGuest(s) {
  fillQueue(s);
  s.cafe.queue.shift(); // いまの人が帰る。帰った人も、次に並ぶ人の候補に入る（fillQueue）
  s.cafe.guestNo++;
  fillQueue(s);
  s.cafe.step = 'order';
  s.cafe.waited = 0;
  s.cafe.picked = null;
  return petCafeTalk(s);
}
// カフェで相棒がときどき言うひとこと（設計書 3.19）。評判の段階が1つ上がるごとに、言えることが1つ増える
// 何人にひとり言うかは、言うたびに FAME.talkEvery の間で引き直す（cafe.talkIn：あと何人で言うか）
const talkInterval = () => { const [lo, hi] = FAME.talkEvery; return lo + Math.floor(Math.random() * (hi - lo + 1)); };
function petCafeTalk(s) {
  const lv = fameLevel(s);
  if (!lv) return null;
  s.cafe.talkIn ??= talkInterval();
  if (--s.cafe.talkIn > 0) return null;
  s.cafe.talkIn = talkInterval();
  return FAME.talk[Math.floor(Math.random() * lv)];
}
export function addDish(s, { name, cat, image, self, price }) {
  if (menuFull(s)) throw Error(`メニューは${MENU_MAX}品までです`);
  const m = { id: uid('m-'), name, cat, price, image, self, drawnDay: s.day, sold: 0 };
  s.cafe.menu.push(m);
  m.drawnAt = Date.now(); // 描いた時刻（スケッチブックの並べ替え用：設計書 2.6）
  return m;
}
// ---- 飾りと置き場所（設計書 3.12。ためておくのは 3.9 のポスターと同じ扱い：大きさごとに12まで、いっぱいなら足せない） ----
export const DECOR_MAX = 12;
function emptyDecor() { return Object.fromEntries(Object.keys(SLOT_SIZES).map(k => [k, []])); }
// おうちの置き場所の一覧（house を省くと、いま住んでいるおうち）
export const houseSlots = (s, house = HOUSES.find(h => h.id === s.house)) => house.slots;
export const slotById = (s, id) => houseSlots(s).find(x => x.id === id);
export const decorFull = (s, size) => s.decor[size].length >= DECOR_MAX;
// 置き場所に置いている物（なければ null）
export const placedItem = (s, slot) => s.decor[slot.size].find(x => x.id === s.placed[slot.id]) ?? null;
export const isPlaced = (s, id) => Object.values(s.placed).includes(id);
// おうちの置き場所と、そこに置いている絵（scene.js に渡す形）
export const roomDecor = (s, house) => houseSlots(s, house).map(slot => ({ slot, image: placedItem(s, slot)?.image ?? null }));
// カフェの置き場所（設計書 3.12）：いまの店の大きさで使えるものだけ。ためておく飾りは、おへやと同じ一覧から選ぶ
export const cafeSlots = s => CAFE.slots.filter(x => (x.level || 0) <= s.cafe.level);
export const cafeDecor = s => cafeSlots(s).map(slot => ({ slot, image: placedItem(s, slot)?.image ?? null }));
// 置き場所に置く。null ならはずす。同じ物を別の置き場所に置いていたら、そちらからはずす（1つの物は1か所だけ）
export function place(s, slot, id) {
  if (id != null && !s.decor[slot.size].some(x => x.id === id)) throw Error('飾りが見つかりません');
  for (const k of Object.keys(s.placed)) if (s.placed[k] === id) delete s.placed[k];
  if (id == null) delete s.placed[slot.id]; else s.placed[slot.id] = id;
}
// 描いた飾りを、置き場所の大きさの一覧に足して、そこに置く。魔法のペンの同じ絵を2回選んだときは、前の1つを置き直す
export function addDecor(s, slot, { image, self, pen = null }) {
  const list = s.decor[slot.size];
  const same = !self && pen && list.find(x => x.pen === pen);
  if (same) { place(s, slot, same.id); return same; }
  if (decorFull(s, slot.size)) throw Error(`${SLOT_SIZES[slot.size].label}は${DECOR_MAX}までです`);
  const it = { id: uid('d-'), image, self, drawnDay: s.day, drawnAt: Date.now(), ...(pen ? { pen } : {}) };
  list.push(it);
  place(s, slot, it.id);
  return it;
}

export function expandCafe(s) {
  const next = CAFE_LEVELS[s.cafe.level + 1];
  if (!next) throw Error('これ以上は広げられません');
  if (s.coins < next.price) throw Error(`コインが足りません（${next.price}コイン）`);
  s.coins -= next.price;
  s.cafe.level++;
  fillQueue(s); // 席が増えた分、並ぶ人を足す
}
// 開発用：お店を小さな店に戻し、広げるのに使ったコインを返す。返したコインの数を返す
export function resetCafe(s) {
  const back = CAFE_LEVELS.slice(1, s.cafe.level + 1).reduce((a, l) => a + l.price, 0);
  s.coins += back;
  s.cafe.level = 0;
  return back;
}

// ---- おうち ----
export function moveHouse(s, id) {
  const h = HOUSES.find(x => x.id === id);
  if (!s.owned.includes(id)) {
    if (s.coins < h.price) throw Error(`コインが足りません（あと${h.price - s.coins}コイン）`);
    s.coins -= h.price;
    s.owned.push(id);
  }
  s.house = id;
}

// ---- スケッチブック（設計書 2.6） ----
// これまでの絵を、セーブの中から集める（絵を二重に持たない）。
// 並べ方は「描いた時刻（drawnAt）の古い順」だけ。種類や、いまの相棒かどうかで並びを変えない。
// 描いた時刻の記録がない絵（記録を始める前の絵）は、いちばん古い側にまとめる（その中は描いた日の古い順）。
// 並ぶのは：いまの相棒・描き直す前の相棒・お別れした子・自分で足した料理と商品・ポスター
// はじめからある料理と商品は、遊ぶ人が描いたものではないので並べない（描いた日を持たないもので見分ける）
// 保存・共有できるのは自分で描いた絵だけ（self が true のもの。わからないものはできない：設計書 2.7）
// ---- しまう（設計書 3.18）：メニュー・コンビニの商品（自分で足したもの）・飾りを一覧から外す。スケッチブックに残り、また使える ----
// list：'menu'（カフェのメニュー）・'shop'（コンビニ）・飾りの大きさ（small など）
const LISTS = {
  menu: { items: s => s.cafe.menu, full: s => menuFull(s) },
  shop: { items: s => s.shop, full: s => shopFull(s) },
  ...Object.fromEntries(Object.keys(SLOT_SIZES).map(k => [k, { items: s => s.decor[k], full: s => decorFull(s, k) }])),
};
// しまえない理由（しまえるなら null）
export function cantPutAway(s, list, id) {
  if (list === 'menu' && id === s.cafe.picked && s.cafe.step !== 'order') return 'いま作っている料理はしまえません';
  return LISTS[list].items(s).some(x => x.id === id) ? null : '見つかりません';
}
export function putAway(s, list, id) {
  const no = cantPutAway(s, list, id); if (no) throw Error(no);
  const items = LISTS[list].items(s), i = items.findIndex(x => x.id === id), [item] = items.splice(i, 1);
  if (list === 'menu' && s.cafe.picked === id) s.cafe.picked = null;
  if (list in SLOT_SIZES) for (const k of Object.keys(s.placed)) if (s.placed[k] === id) delete s.placed[k];
  s.stored.push({ list, item });
  return item;
}
// しまった物を、もとの一覧に戻す。いっぱいなら戻せない
export const restoreFull = (s, id) => { const x = s.stored.find(x => x.item.id === id); return !!x && LISTS[x.list].full(s); };
export function restore(s, id) {
  const i = s.stored.findIndex(x => x.item.id === id);
  if (i < 0) throw Error('見つかりません');
  const { list, item } = s.stored[i];
  if (LISTS[list].full(s)) throw Error('いっぱいなので戻せません');
  s.stored.splice(i, 1);
  LISTS[list].items(s).push(item);
  return list;
}
// ---- すてる（設計書 3.18）：スケッチブックから本当に消す。一覧に並んでいる絵は、しまってからすてる。絵のファイルは次の保存で images から消える ----
// ref：sketchbook の ref。すてられない理由（すてられるなら null）
export function cantThrowAway(s, ref) {
  if (!ref) return 'いまの相棒はすてられません';
  if (ref.list && ref.list !== 'memories') return cantPutAway(s, ref.list, ref.id);
  return null;
}
export function throwAway(s, ref) {
  const no = cantThrowAway(s, ref); if (no) throw Error(no);
  if (ref.list === 'memories') { s.memories.splice(ref.i, 1); return; }
  if (!ref.stored) putAway(s, ref.list, ref.id);
  const i = s.stored.findIndex(x => x.item.id === ref.id);
  if (i < 0) throw Error('見つかりません');
  const [{ list }] = s.stored.splice(i, 1);
  if (list === 'shop') delete s.bag[ref.id]; // バッグの中の分もなくなる
}
export function sketchbook(s) {
  const list = [];
  // ref：すてるときに、どれかを指す（いまの相棒は持たない＝すてられない）。stored：しまってある（また使える）
  const add = (kind, it, day, note = '', ref = null, stored = false) => list.push({ kind, name: it.name || '', image: it.image, self: it.self === true, day: day ?? null, note, at: it.drawnAt ?? null, ref, ...(stored ? { id: it.id, stored: true } : {}) });
  if (s.pet) add('pet', s.pet, s.pet.drawnDay ?? s.pet.createdDay);
  s.memories.forEach((m, i) => add(m.kind === 'farewell' ? 'farewell' : 'before', m, m.day, '', { list: 'memories', i }));
  for (const m of s.cafe.menu) if (m.drawnDay != null || m.self) add('dish', m, m.drawnDay, '', { list: 'menu', id: m.id });
  for (const it of s.shop) if (it.drawnDay != null || it.self) add(it.kind === 'toy' ? 'toy' : 'food', it, it.drawnDay, '', { list: 'shop', id: it.id });
  for (const [size, list] of Object.entries(s.decor)) // 置いている物は種類の欄に添える
    for (const p of list) add('decor', { ...p, name: SLOT_SIZES[size].label }, p.drawnDay, isPlaced(s, p.id) ? 'かざっている' : '', { list: size, id: p.id });
  // しまった物（魔法のペンのはじめからある料理も、戻せるように並べる）
  for (const { list: l, item } of s.stored) {
    const kind = l === 'menu' ? 'dish' : l === 'shop' ? (item.kind === 'toy' ? 'toy' : 'food') : 'decor';
    add(kind, kind === 'decor' ? { ...item, name: SLOT_SIZES[l].label } : item, item.drawnDay, 'しまってある', { stored: true, id: item.id }, true);
  }
  const key = x => [x.at == null ? 0 : 1, x.at ?? x.day ?? -1]; // 時刻がないものが先（古い側）
  return list.map((x, i) => ({ ...x, i }))
    .sort((a, b) => { const [ka, va] = key(a), [kb, vb] = key(b); return ka - kb || va - vb || a.i - b.i; })
    .map(({ i, at, ...x }) => x);
}
export const SKETCH_KINDS = { pet: 'いまの相棒', before: '描き直す前の相棒', farewell: 'お別れした子', dish: '料理', food: 'ごはん', toy: 'おもちゃ', decor: '飾り' };
