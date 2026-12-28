import * as S from './store.js';
import { SKETCH_KINDS } from './store.js';
import { PERSONALITIES, PEN, penSrc, SHOP_CLERK, TOY_TYPES, NEW_ITEM_PRICE, SELF_DISCOUNT, CATEGORIES, HOUSES, SLOT_SIZES, CAFE_LEVELS, PHASES, WALKS, WALK_TIME, HARAHARA, LEGAL, legalSections, FEELINGS, NEEDS, FEELING, CAFE_WAIT, FAME } from './data.js';
import { World, CAFE_SPOTS } from './scene.js';
import { $, $$, esc, icon, markImage, modal, closeModal, modalOpen, toast, say, onSay, placeBubbles } from './ui.js';
import { drawFlow, openEditor } from './draw.js';
import { makeZip, readZip } from './zip.js';
import { runMinigame } from './minigames.js';
import { installInputGuards } from './input.js';
import { initAudio, setScene, applyVolume, play } from './audio.js';
import { splashReady } from './splash.js';
import { DEBUG } from './config.js';

let state, world, page = 'room', houseView = 0;
const personality = () => PERSONALITIES.find(p => p.id === state.pet?.personality) || PERSONALITIES[0];
const house = () => HOUSES.find(h => h.id === state.house) || HOUSES[0];
const isPhone = () => matchMedia('(max-width: 640px)').matches;
// セーブ：失敗したら、最初の1回だけ短く知らせ、失敗している間は設定ボタンに印を付ける（設計書 2.5）
let saveFailing = false, lowSpaceTest = false; // lowSpaceTest：開発用。保存できる場所が少ないふり
async function persist(notify = true) {
  const failed = (await S.save(state)) === 'failed';
  S.checkSpace(); // 保存できる場所の残りを測り直す（待たない。設計書 3.18）
  if (failed && !saveFailing && notify) toast('セーブできませんでした');
  if (failed !== saveFailing) { saveFailing = failed; $('#settings').classList.toggle('warn', failed); }
  return !failed;
}
// 起動したときに一度セーブしてみて、できなければ、できることを添えてしっかり知らせる
async function checkSave() {
  if (await persist(false)) return; // 知らせはこのあとのポップアップで出すので、短い知らせは出さない
  await new Promise(done => modal(`<h2>ゲームの進み具合を保存できません</h2>
    <p class="note">このままでも遊べますが、ページを閉じると、ここまでの続きは残りません。次のことを試してみてください。</p>
    <ul class="tips">
      <li>スマホやパソコンの空き容量を増やす（いらない写真やアプリを消す）</li>
      <li>プライベートブラウズ（シークレットモード）をやめて、ふつうの画面で開く</li>
      <li>ブラウザの設定で、このサイトのデータの保存を許可する</li>
      <li>ほかのブラウザで開く</li>
    </ul>
    <p class="note">大事なところまで遊んだら、設定の「セーブを書き出す」で手元に残せます。</p>
    ${state.started ? '<button class="btn wide" data-act="export">いまのセーブを書き出す</button>' : ''}
    <button class="btn primary wide" data-act="ok">このまま遊ぶ</button>`, {
    // 書き出しは、続きから遊ぶ人だけ（はじめての人は、まだ残すものがない）
    onAct: a => { if (a === 'export') exportSave(); else closeModal(); done(); },
  }));
}

// 新しいゲームがセーブを持っているときは、このページでは遊ばせず、読み込み直してもらう（設計書 3.18）
// 'newer'：起動したときに、もっと新しいゲームのセーブがあった　'replaced'：遊んでいる間に、ほかのタブで新しいゲームが開いた
function reloadNeeded(why) {
  modal(`<h2>新しいゲームがあります</h2><p class="note">${why === 'newer' ? 'このセーブは、新しいゲームで保存されています。' : 'ほかのタブで、新しいゲームが開かれました。'}ページを読み込み直すと、続きから遊べます。</p>
    <button class="btn primary wide" data-act="reload">読み込み直す</button>`, { closable: false, onAct: a => { if (a === 'reload') location.reload(); } });
}
S.whenStorageBlocked(why => {
  if (why === 'waiting') return toast('ほかのタブでこのゲームを閉じると、続きます');
  if (document.body.dataset.ready) reloadNeeded(why); // 起動の途中なら、起動画面のあとで出す（init）
});

// しばらく続けて遊んでくれた人（3日目から）に、一度だけ書き出しをすすめる（設計書 3.18）
async function suggestBackup() {
  if (!S.shouldSuggestBackup(state) || modalOpen()) return;
  state.backupSuggested = true; await persist();
  modal(`<h2>描いた絵を残しておこう</h2><p class="note">ここまでの暮らしと描いた絵は、このブラウザの中に保存しています。ブラウザのデータを消したり、スマホを替えたりすると、なくなってしまいます。</p><p class="note">セーブを書き出しておくと、あとから続きを読み込めます。設定の「セーブを書き出す」からも、いつでもできます。</p>
    <button class="btn primary wide" data-act="export">いまのセーブを書き出す</button><button class="btn wide" data-act="later">あとで</button>`, {
    onAct: a => { if (a === 'export') exportSave(); else closeModal(); },
  });
}

// ---- 相棒のセリフ（短く、くだけた話し言葉） ----
const LINES = {
  tap: { playful: ['なになに？', 'あそぼ！', 'えへへ'], curious: ['ん？', 'それなに？', 'ふーん'], sleepy: ['……ん', 'ねむい……', 'ふぁ'], clingy: ['いた！', 'そばにいて', 'すき'] },
  stroke: ['ふにゃ〜', 'もっと', 'きもちいい', 'ごろごろ'],
  feed: ['いただきます！', 'もぐもぐ', 'おいしい'],
  feedSelf: ['これ、きみが描いたの？ おいしい！', 'いつものより、ずっとおいしい', 'きみのごはん、だいすき'],
  play: ['もう一回！', 'たのしかった！', 'まてまて〜'],
  bath: ['さっぱり！', 'ぴかぴか'],
  morning: ['おはよ', 'あさだー', 'きょうもよろしく'],
  hungry: 'おなか、すいたかも', dirty: 'ちょっと、ベタベタする', sick: 'からだが、だるい……',
};
const pick = a => a[Math.floor(Math.random() * a.length)];

// ---- 起動 ----
async function init() {
  installInputGuards();
  state = S.upgrade(await S.load());
  if (state.started && !state.pet) state.started = false;
  initAudio({
    prefs: () => ({ sound: state.sound, bgmVolume: state.bgmVolume, seVolume: state.seVolume }),
    quiet: () => document.body.classList.contains('editing'), // ミニゲーム・お絵かきの間は BGM を小さく
  });
  world = new World($('#world'), { onPet: petTouched, onGift: () => { if (page === 'walk' && walk?.stage === 'gift' && !modalOpen()) act('gift'); }, onAnchor: placeBubbles });
  onSay((who, ms) => { if (who === 'pet') world.talk(ms); });
  $('#sleep-btn').innerHTML = icon('moon', 22);
  $('#sleep-btn').addEventListener('click', () => { play('tap'); sleep(); });
  $('#go-home').addEventListener('click', () => { play('tap'); goHome(); });
  $('#settings').addEventListener('click', settings);
  $('#next-guest').addEventListener('click', () => act('next').catch(err => toast(err.message)));
  $('#sketchbook-btn').addEventListener('click', () => { play('tap'); sketchbook(); });
  $('#status').addEventListener('click', e => { if (e.target.closest('#pet-card')) { play('tap'); petMenu(); } });
  $('#actions').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) act(b.dataset.a).catch(err => toast(err.message)); });
  $('#alert').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a).catch(err => toast(err.message)); });
  matchMedia('(max-width: 640px)').addEventListener('change', renderHUD);
  settingsInputs();
  go('room');
  await splashReady(state.started ? state.pet?.image : null);
  if (S.storageBlocked()) { reloadNeeded(S.storageBlocked()); document.body.dataset.ready = '1'; return; } // 起動が終わった印も付ける（テストが待つ）
  await checkSave();
  if (S.missingPictures(state)) toast('描いた絵の一部を読み込めませんでした'); // 名前は残っているので、読めるようになれば戻る（設計書 3.18）
  S.askToKeep(); // できるだけ長く残してもらう（設計書 3.18）
  suggestBackup();
  setInterval(loop, 1000); // 時間が進むのは、タップしてはじめてから
  if (!state.started) startFlow();
  document.body.dataset.ready = '1'; // 起動が終わった印（テストはこれを待ってから確かめる）
}

// おでかけ先（設計書 3.7）
const OUTINGS = { cafe: 'カフェ', shop: 'コンビニ', walk: 'おさんぽ' };
// おさんぽの進み具合（設計書 3.13）。stage：front（家の前）→ go（歩く）→ fork（分かれ道）→ back（歩く）→ gift（箱がある）／done（おしまい）
let walk = null, walkTimer = 0;
const GIFT = 'assets/pen/gift.svg';
function go(p) {
  page = p;
  world.setTimeOfDay(state.phase);
  if (p === 'room') { world.showRoom(house(), S.roomDecor(state, house())); setScene('room'); }
  if (p === 'cafe') { world.showCafe(state.cafe.level, S.cafeDecor(state)); setScene('cafe'); syncCafe(); say('guest', esc(S.guest(state).ask), 0); }
  if (p === 'walk') { world.showOutdoor(walk.stage === 'front' ? 'front' : walk.w.look); setScene('walk'); }
  if (p === 'shop') { world.showShop(); world.setGuest(penSrc('companion', SHOP_CLERK)); setScene('shop'); say('guest', 'いらっしゃいませ〜', 2500); }
  if (p === 'house') { houseView = HOUSES.findIndex(h => h.id === state.house); world.showRoom(HOUSES[houseView], S.roomDecor(state, HOUSES[houseView])); }
  if (p !== 'cafe' && p !== 'shop') say('guest', '');
  say('pet', '');
  syncPet();
  renderHUD();
}

// 3Dの相棒に、いまの気持ち（記号・動き・表情の差分）を伝える（3.8）
function showFeeling() {
  const f = state.started ? feelNow() : null;
  world.setFeeling(f);
  const { still, talk } = S.petFaces(state, f);
  world.setFaces(still, talk);
}
function syncPet() {
  const gone = state.care.status === 'gone' || state.care.status === 'escaped';
  world.setPet(state.pet?.image || null, personality());
  world.hidePet(gone || !state.started);
  showFeeling();
}
// カフェのお客さまの並び：いまの席の人と、奥の席で待っている人（頼みたい種類の吹き出しつき）
// 吹き出しは 3D の中に置くので、手前のお客さまに隠れる（お客さまと吹き出しが、並び順どおりに重なる）
// 次のお客さまに進むと、ひとりずつ歩いて入れ替わる（scene.js の setQueue）
function syncQueue() {
  if (page !== 'cafe') return;
  world.setQueue(S.cafeQueue(state).map(({ no, guest: g }, i) => ({ no, image: penSrc('companion', g.pen), mark: i ? markImage(CATEGORIES[g.wants].icon) : null })));
}
// 待たせすぎ：お客さまがひとこと言って、少ししたら注文のセリフに戻る（設計書 4.4）
function waitTooLong() {
  const no = state.cafe.guestNo, g = S.guest(state);
  say('guest', esc(g.wait), 0);
  setTimeout(() => { if (page === 'cafe' && state.cafe.guestNo === no && state.cafe.step !== 'served') say('guest', esc(g.ask), 0); }, 4000);
}
function syncCafe() {
  syncQueue();
  const c = state.cafe, dish = c.menu.find(m => m.id === c.picked);
  if (c.step === 'order') { world.setDish(null); }
  if (c.step === 'made') world.setDish(dish.image, 'pet');
  if (c.step === 'served') world.setDish(dish.image, 'table');
}

// ---- HUD ----
// ステータス欄の相棒：数値のバーではなく、気持ちのことばで見せる。しょんぼりのときだけ理由のアイコン（設計書 3.8）
const AWAY = { escaped: '外に出ている', gone: 'お別れした' };
// いまの気持ち。おでかけ中は、しょんぼり・すねているを見せない（store.js の feeling）
const feelNow = () => S.feeling(state, Date.now(), { out: !!OUTINGS[page] });
const feelingKey = () => `${feelNow()}|${S.needs(state).join()}|${state.care.status}`;
function petCard() {
  const f = feelNow(), why = f === 'down' ? S.needs(state) : [];
  const word = f ? FEELINGS[f].name : AWAY[state.care.status] || '';
  const chips = why.map(k => `<span class="need" title="${NEEDS[k].name}">${icon(NEEDS[k].icon, 16)}<small>${NEEDS[k].name}</small></span>`).join('');
  return `<button class="card pet-card" id="pet-card" data-feeling="${f || 'away'}" aria-label="${esc(state.pet.name)}のメニュー"><img src="${state.pet.image}" alt="" draggable="false"><div><b>${esc(state.pet.name)}</b><span class="feel">${word}</span>${chips ? `<div class="needs">${chips}</div>` : ''}</div></button>`;
}
let shownFeeling = '';
function renderHUD() {
  $('#coins').textContent = state.coins.toLocaleString();
  $('#day').textContent = `${state.day}日目・${S.phaseName(state)}`;
  $('#mode-chip').hidden = state.mode !== 'harahara';
  // おやすみは、おへやにいるときだけ。おでかけ中は、いまいる場所と「おうちに帰る」（設計書 3.7）
  $('#sleep-btn').hidden = !state.started || page !== 'room';
  // 夕方（もうおでかけできない）は、おやすみのボタンを月の色でふんわり光らせて、次はこれを押すと伝える
  $('#sleep-btn').classList.toggle('bedtime', state.started && !S.canGoOut(state));
  $('#place-bar').hidden = !OUTINGS[page];
  $('#place-name').textContent = page === 'walk' && walk.w ? `おさんぽ・${walk.w.name}` : OUTINGS[page] || '';
  // おさんぽ：家の前では「おへやにもどる」（回数を使わない）。歩いている間と分かれ道では出さない
  const walking = page === 'walk' && ['go', 'fork', 'back'].includes(walk.stage);
  $('#go-home').hidden = walking;
  $('#go-home').textContent = page === 'walk' && walk.stage === 'front' ? 'おへやにもどる' : 'おうちに帰る';
  const st = $('#status');
  if (!state.started) { st.innerHTML = ''; }
  else if (page === 'room' || page === 'walk') {
    st.innerHTML = petCard();
    shownFeeling = feelingKey();
  } else if (page === 'cafe') {
    const g = S.guest(state), d = state.cafe.menu.find(m => m.id === state.cafe.picked);
    st.innerHTML = `<div class="card ticket"><small>ご注文 · ${CAFE_LEVELS[state.cafe.level].name}</small><b>${esc(g.name)} ／ ${CATEGORIES[g.wants].name}</b><small>${d ? '選んだ料理：' + esc(d.name) : 'メニューから選んでね'}</small></div>`;
  } else if (page === 'shop') {
    const f = S.bagItems(state, 'food').reduce((n, x) => n + state.bag[x.id], 0), t = S.bagItems(state, 'toy').length;
    st.innerHTML = `<div class="card ticket"><small>コンビニ</small><b>バッグ：ごはん ${f}こ・おもちゃ ${t}こ</b><small>自分で描いた商品は${Math.round((1 - SELF_DISCOUNT) * 100)}%引き</small></div>`;
  } else if (page === 'house') {
    const h = HOUSES[houseView], own = state.owned.includes(h.id);
    st.innerHTML = `<div class="card ticket"><small>引っ越し先を見る（${houseView + 1}/${HOUSES.length}）</small><b>${esc(h.name)}</b><small>${state.house === h.id ? 'いま住んでいる家' : own ? '購入ずみ' : h.price.toLocaleString() + 'コイン'}</small></div>`;
  }
  if (state.started) showFeeling();
  renderAlert();
  renderActions();
}

function renderAlert() {
  const a = $('#alert'), c = state.care;
  let html = '';
  if (!state.started) html = '';
  else if (c.status === 'sick') html = `<span>${esc(state.pet.name)}の具合が悪い。お風呂できれいにしよう（あと${Math.max(0, Math.ceil(HARAHARA.sickToGone - c.sick))}秒）</span><button class="btn" data-a="bath">お風呂</button>`;
  else if (c.status === 'escaped') html = `<span>${esc(state.pet.name)}が外へ出てしまった</span><button class="btn" data-a="chase">迎えに行く</button>`;
  else if (c.status === 'gone') html = `<span>${esc(state.pet.name)}とお別れしました</span><button class="btn" data-a="restart">新しい子を迎える</button>`;
  a.innerHTML = html;
  a.hidden = !html;
}

// アイコンの丸の色（ボタンごとに色を分ける）
const A = {
  bag: ['bag', 'バッグ', '#f1c45a'], bath: ['bath', 'お風呂', '#8fc6dd'], remodel: ['sofa', 'お部屋', '#a6d08f'], outing: ['out', 'おでかけ', '#f0a07e'], store: ['shop', 'お店', '#e9c58a'],
  buy: ['cart', '買う', '#f0a07e'], newitem: ['pen', '新しく描く', '#f2b3c8'],
  feed: ['bowl', 'ごはん'], play: ['ball', 'あそぶ'], draw: ['pen', '描く'],
  menu: ['book', 'メニュー', '#f0a07e'], cook: ['pot', '作る', '#e8826a'], serve: ['tray', '運ぶ', '#f1c45a'], next: ['next', 'つぎの人', '#a6d08f'],
  prev: ['back', 'まえ', '#d9d0c0'], fwd: ['next', 'つぎ', '#d9d0c0'], live: ['house', 'ここに住む', '#a6d08f'], leave: ['close', 'もどる', '#d9d0c0'], more: ['more', 'その他', '#e6dfd2'],
};
function actionList() {
  if (page === 'room') return ['bag', 'bath', 'remodel', 'outing'];
  if (page === 'shop') return ['buy', 'newitem'];
  if (page === 'cafe') {
    const c = state.cafe;
    return ['menu', 'cook', 'serve', 'store'];
  }
  return ['prev', 'fwd', 'live', 'leave'];
}
function renderActions() {
  if (!state.started) { $('#actions').innerHTML = ''; return; }
  if (page === 'walk') { $('#next-guest').hidden = true; $('#actions').innerHTML = walkActions(); return; }
  // 「その他」ボタンは作らない。どの場面もボタンは4つまで（5.1）
  const shown = actionList();
  const blocked = !!S.canAct(state);
  const c = state.cafe;
  const served = page === 'cafe' && c.step === 'served';
  const off = a => (blocked && ['bag', 'menu', 'cook', 'serve'].includes(a)) || (served && ['menu', 'cook', 'serve'].includes(a)) || (a === 'cook' && (!c.picked || c.step !== 'order')) || (a === 'serve' && c.step !== 'made');
  const primary = a => (a === 'newitem') || (a === 'cook' && c.picked && c.step === 'order') || (a === 'serve' && c.step === 'made') || a === 'next' || (a === 'live');
  // 提供が終わったら、下のボタンとは別に「つぎのお客さま」を出す
  $('#next-guest').hidden = !served;
  $('#actions').innerHTML = shown.map(a => `<button class="act ${primary(a) ? 'primary' : ''}" data-a="${a}" ${off(a) ? 'disabled' : ''}><span class="ic" style="--c:${A[a][2] || '#e6dfd2'}">${icon(A[a][0], 24)}</span><span>${A[a][1]}</span></button>`).join('');
}

// 評判が上がった印（設計書 3.19）：お客さまの吹き出しのそばに、小さな星がふわっと上がって消える。数字は出さない
function fameStar() {
  const b = $('#bubble-guest'), f = document.createElement('div');
  f.className = 'fame-star';
  f.innerHTML = icon('star', 26);
  const r = !b.hidden && b.getBoundingClientRect();
  if (r && r.width) { f.style.left = `${Math.min(innerWidth - 24, r.right - 6)}px`; f.style.top = `${r.top - 6}px`; }
  $('#hud').appendChild(f);
  setTimeout(() => f.remove(), 1600);
}
function floatCoins(n) {
  const f = document.createElement('div');
  f.className = 'float';
  f.textContent = `+${n}`;
  $('#hud').appendChild(f);
  setTimeout(() => f.remove(), 1400);
}

// ---- 操作 ----
let petCool = 0;
function petTouched(kind) {
  if (!state.started || S.canAct(state) || modalOpen()) return;
  const now = performance.now();
  if (now < petCool) return;
  petCool = now + 500;
  if (kind === 'stroke') { S.pet(state); world.happy(); play('pet'); say('pet', pick(LINES.stroke)); }
  else { play('pet'); say('pet', pick(LINES.tap[personality().id] || LINES.tap.playful)); }
  renderHUD();
}

async function act(a) {
  play('tap');
  if (a === 'store') return cafeRemodelMenu();
  if (a === 'bag') return bagMenu();
  if (a === 'remodel') return remodelMenu();
  if (a === 'buy') return shopMenu();
  if (a === 'newitem') return newItem();
  if (a === 'touchup') return touchUp();
  if (a === 'bath') { const r = await runMinigame('bath', { petName: state.pet.name, petImage: state.pet.image }); S.applyBath(state, r); if (r.done) { world.happy(); say('pet', r.quality === 'good' ? 'ふわっふわ！ 気持ちよかった〜' : pick(LINES.bath)); } syncPet(); }
  if (a === 'outing') return outingMenu();
  if (a.startsWith('walk-')) return walkPick(a.slice(5));
  if (a === 'fork0' || a === 'fork1') return walkChoose(+a.slice(4));
  if (a === 'gift') return walkOpen();
  if (a === 'chase') return chase();
  if (a === 'restart') { S.startOver(state); await persist(); go('room'); return startFlow(); }
  if (a === 'menu') return cafeMenu();
  if (a === 'cook') {
    const dish = state.cafe.menu.find(m => m.id === state.cafe.picked);
    const r = await runMinigame('cook', { dish });
    S.applyCook(state, r);
    if (r.done) { syncCafe(); say('pet', '運ぶね！'); }
  }
  if (a === 'serve') {
    const r = S.serveDish(state);
    world.walkPetTo(...CAFE_SPOTS.serve);
    setTimeout(() => {
      world.setDish(r.dish.image, 'table');
      const g = S.guest(state);
      say('guest', esc(r.self ? g.special : r.quality === 'poor' ? g.poor : g.thanks), 0);
      floatCoins(r.total);
      play('done');
      if (r.first) toast('自分で描いた新作！ ボーナス +80');
      if (r.fame) setTimeout(fameStar, 300); // 吹き出しが出てから
      if (r.fameUp) setTimeout(() => toast('お店の評判が上がった！', { praise: true, sub: FAME.news[r.fameUp - 1] }), r.first ? 2400 : 900); // 段階が上がった知らせは1回だけ、短く（新作ボーナスの知らせのあと）
      world.walkPetTo(...CAFE_SPOTS.pet);
    }, 900);
  }
  if (a === 'next') {
    // 次のお客さまは、席に着いてから話し始める（歩いている間は吹き出しを出さない）
    const talk = S.nextGuest(state); say('guest', ''); syncCafe();
    const no = state.cafe.guestNo;
    if (talk) setTimeout(() => { if (page === 'cafe') say('pet', talk); }, 600); // 相棒のひとことは、お客さまが入れ替わっている間に（3.19）
    world.whenSeated().then(() => { if (page === 'cafe' && state.cafe.guestNo === no) say('guest', esc(S.guest(state).ask), 0); });
  }
  if (a === 'prev' || a === 'fwd') {
    houseView = (houseView + (a === 'fwd' ? 1 : -1) + HOUSES.length) % HOUSES.length;
    world.showRoom(HOUSES[houseView], S.roomDecor(state, HOUSES[houseView])); syncPet();
  }
  if (a === 'leave') return go('room');
  if (a === 'live') {
    const h = HOUSES[houseView];
    S.moveHouse(state, h.id);
    toast(`${h.name}に住むことにしました`);
    await persist();
    return go('room');
  }
  await persist();
  renderHUD();
}

// ---- ステータス欄を押したときのメニュー ----
function petMenu() {
  if (!state.started || state.care.status === 'gone') return;
  const s = state.stats, p = personality();
  modal(`<h2>${esc(state.pet.name)}</h2>
    <div class="paper small"><img src="${state.pet.image}" alt="" draggable="false"></div>
    <dl class="confirm"><dt>性格</dt><dd>${esc(p.name)}</dd><dt>おなか</dt><dd>${s.hunger}</dd><dt>ごきげん</dt><dd>${s.mood}</dd><dt>なかよし</dt><dd>${s.bond}</dd></dl>
    ${S.canRedrawFresh(state) ? `<button class="btn wide" data-act="redraw">${icon('pen', 20)} ${esc(state.pet.name)}を描き直す</button>`
      : S.canTouchUp(state) ? `<button class="btn wide" data-act="touchup">${icon('pen', 20)} ${esc(state.pet.name)}を手直し</button>`
      : '<p class="note">魔法のペンが描いた絵は、手直しできません。</p>'}`, {
    onAct: a => { if (a === 'touchup' || a === 'redraw') { closeModal(); touchUp(); } },
  });
}

// ---- 相棒の絵を替える ----
// はじめの3日間：自分で描く／魔法のペンで描き直せる。自分で描いた子なら、いまの絵に描き足すところから始める
// それ以降：自分で描いた子だけ、いまの絵に描き足す手直し。魔法のペンの絵には手を入れない（設計書 2.7）
async function touchUp() {
  // 読めなかった絵には描き足せない（代わりの絵の上に描くと、もとの絵が戻らなくなる。設計書 3.18）
  if ([state.pet.image, state.pet.layers?.line, state.pet.layers?.color].some(S.isMissing)) return toast('いま読み込めないので、手直しできません');
  let r;
  if (S.canRedrawFresh(state)) {
    r = await drawFlow({ title: `${state.pet.name}を描き直す`, gallery: PEN.companion, base: S.canTouchUp(state) ? state.pet.image : null, layers: S.canTouchUp(state) ? state.pet.layers : null, note: 'はじめの3日間は、別の絵に描き直せます。' });
  } else if (S.canTouchUp(state)) {
    const e = await openEditor({ title: `${state.pet.name}を手直し`, base: state.pet.image, layers: state.pet.layers });
    r = e && { ...e, self: true };
  }
  if (r) { S.touchUpPet(state, r.image, r.self, r.layers); syncPet(); world.happy(); say('pet', 'どう？ にあう？'); await persist(); renderHUD(); }
}

// ---- 模様替え（置き場所と引っ越しをまとめる。設計書 3.12） ----
function remodelMenu() {
  const slots = S.houseSlots(state);
  modal(`<h2>模様替え</h2><div class="list">
    ${slots.map(slotButton).join('')}
    <button class="btn wide" data-act="move">${icon('house', 20)} 引っ越し先を見る</button>
  </div>`, {
    onAct: async (a, el) => {
      if (a === 'close') return;
      closeModal();
      if (a === 'move') return go('house');
      if (a === 'slot') decorMenu(S.slotById(state, el.dataset.id));
    },
  });
}
// 置き場所のボタン（おへやとお店の模様替えで同じ形）
const slotButton = sl => {
  const it = S.placedItem(state, sl);
  return `<button class="btn wide slot-btn" data-act="slot" data-id="${sl.id}">${it ? `<img src="${it.image}" alt="" draggable="false">` : icon('frame', 20)} ${esc(sl.name)}<small>${SLOT_SIZES[sl.size].name}</small></button>`;
};
// いまの場所（おへや・カフェ）の置き場所の絵を、置き直す
const refreshDecor = () => world.setDecor(page === 'cafe' ? S.cafeDecor(state) : S.roomDecor(state, house()));
// ---- 置き場所（設計書 3.12。ためておくのは 3.9 のポスターと同じ）：描いたものはためておき、どれを置くか選ぶ ----
function decorMenu(slot) {
  const size = SLOT_SIZES[slot.size], label = size.label;
  const full = S.decorFull(state, slot.size), list = [...state.decor[slot.size]].reverse(); // 新しい順
  const here = S.placedItem(state, slot)?.id;
  const where = it => it.id === here ? 'ここにある' : S.isPlaced(state, it.id) ? 'ほかに置いている' : 'ここに置く';
  modal(`<h2>${esc(slot.name)}</h2>
    ${list.length ? `<div class="pen-grid">${list.map(p => `<button class="pen-item ${p.id === here ? 'on' : ''}" data-act="put" data-id="${p.id}"><img src="${p.image}" alt="" draggable="false">
      <span>${where(p)}${p.drawnDay != null ? `<small>${p.drawnDay}日め</small>` : ''}</span>
      ${p.self ? `<i class="self-mark" title="自分で描いた絵">${icon('pen', 16)}</i>` : ''}</button>`).join('')}</div>` : `<p class="note">描いた${label}が、ここに並びます。</p>`}
    <button class="btn wide" data-act="new" ${full ? 'disabled' : ''}>${icon('pen', 20)} 新しい${label}を描く</button>
    ${full ? `<p class="note">${label}は${S.DECOR_MAX}までです。しまうと、また描けます。</p>` : ''}
    ${here ? '<button class="btn wide" data-act="off">はずす</button>' : ''}
    ${list.length ? '<button class="btn wide" data-act="away">しまう</button>' : ''}`, {
    wide: true,
    onAct: async (a, el) => {
      // ほかの置き場所からはずれることもあるので、置き場所は全部置き直す
      if (a === 'put') { S.place(state, slot, el.dataset.id); refreshDecor(); closeModal(); await persist(); }
      if (a === 'off') { S.place(state, slot, null); refreshDecor(); closeModal(); await persist(); }
      if (a === 'away') putAwayMenu(slot.size, [...state.decor[slot.size]].reverse(), it => where(it) === 'ここに置く' ? '' : 'かざっている', () => { refreshDecor(); decorMenu(slot); });
      if (a === 'new') {
        closeModal();
        const gallery = slot.size === 'wall' ? PEN.poster : PEN.decor.filter(d => d.size === slot.size);
        const r = await drawFlow({ title: `${slot.name}の${label}`, gallery });
        if (!r) return decorMenu(slot);
        S.addDecor(state, slot, { image: r.image, self: r.self, pen: r.pen?.src || null });
        refreshDecor();
        if (r.self) say('pet', 'きみの絵だ！ かざってくれたんだ');
        await persist();
      }
    },
  });
}
// ---- バッグ ----
const itemCard = (it, extra, act) => `<button class="pen-item" data-act="${act}" data-id="${it.id}"><img src="${it.image}" alt="" draggable="false"><span>${esc(it.name)}${it.self ? ' ✎' : ''}<br><small>${extra}</small></span></button>`;
function bagMenu() {
  const foods = S.bagItems(state, 'food'), toys = S.bagItems(state, 'toy');
  modal(`<h2>バッグ</h2>
    <h3 class="sub">ごはん</h3>${foods.length ? `<div class="pen-grid">${foods.map(it => itemCard(it, `${state.bag[it.id]}こ`, 'food')).join('')}</div>` : '<p class="note">ごはんがありません。コンビニで買えます。</p>'}
    <h3 class="sub">おもちゃ</h3>${toys.length ? `<div class="pen-grid">${toys.map(it => itemCard(it, TOY_TYPES[it.toy].name, 'toy')).join('')}</div>` : '<p class="note">おもちゃがありません。コンビニで買えます。</p>'}
    ${!foods.length || !toys.length ? '<button class="btn wide" data-act="shop">コンビニへ行く</button>' : ''}`, {
    wide: true,
    onAct: async (a, el) => {
      if (a === 'close') return;
      if (a === 'shop') { closeModal(); return outingMenu(); }
      if (a === 'food') {
        const it = S.useFood(state, el.dataset.id);
        closeModal();
        world.setFood(it.image); world.happy(); play('happy');
        say('pet', pick(it.self ? LINES.feedSelf : LINES.feed));
      }
      if (a === 'toy') {
        const it = S.toyFor(state, el.dataset.id);
        closeModal();
        const r = await runMinigame(it.toy, { petName: state.pet.name, petImage: state.pet.image, toy: it });
        S.applyPlay(state, r, it);
        if (r.done) { world.happy(); say('pet', it.self ? 'きみが作ったおもちゃ、いちばん好き！' : r.quality === 'good' ? 'たのしかった〜！ またあそぼ！' : pick(LINES.play)); }
      }
      await persist(); renderHUD();
    },
  });
}

// ---- コンビニ ----
function shopMenu() {
  const sec = kind => S.shopItems(state).filter(x => x.kind === kind).map(it => {
    const owned = kind === 'toy' && state.bag[it.id] > 0;
    return itemCard(it, owned ? '持っている' : `${it.price}コイン${kind === 'food' && state.bag[it.id] ? `（${state.bag[it.id]}こ）` : ''}`, owned ? 'owned' : 'buy');
  }).join('');
  modal(`<h2>コンビニ</h2><p class="note">おさいふ：${state.coins.toLocaleString()}コイン</p>
    <h3 class="sub">ごはん</h3><div class="pen-grid">${sec('food')}</div>
    <h3 class="sub">おもちゃ</h3><div class="pen-grid">${sec('toy')}</div>
    ${state.shop.length ? '<button class="btn wide" data-act="away">描いた商品をしまう</button>' : ''}`, {
    wide: true,
    onAct: async (a, el) => {
      if (a === 'away') return putAwayMenu('shop', [...state.shop].reverse(), it => state.bag[it.id] ? 'バッグにある' : '', shopMenu);
      if (a === 'owned') return toast('もう持っています。バッグから遊べます');
      if (a !== 'buy') return;
      const it = S.buyItem(state, el.dataset.id);
      play('done'); toast(`${it.name}を買いました`);
      say('guest', 'ありがとうございます〜', 2000);
      await persist(); renderHUD(); shopMenu();
    },
  });
}
function newItem() {
  if (S.shopFull(state)) return modal(`<h2>新しい商品を描く</h2><p class="note">商品は${S.SHOP_MAX}個までです。お店の一覧の「描いた商品をしまう」で空けると、また描けます。</p>`);
  const disc = Math.round((1 - SELF_DISCOUNT) * 100);
  modal(`<h2>新しい商品を描く</h2><p class="note">描いた商品はお店に並びます。自分で描くと${disc}%引きで買えます。</p>
    <div class="list">
      <button class="btn wide pers" data-act="food"><b>ごはん</b><small>${NEW_ITEM_PRICE.food}コイン（自分で描くと${Math.round(NEW_ITEM_PRICE.food * SELF_DISCOUNT)}コイン）</small></button>
      ${Object.entries(TOY_TYPES).map(([k, t]) => `<button class="btn wide pers" data-act="toy" data-id="${k}"><b>おもちゃ：${t.name}</b><small>${t.note}あそび。${NEW_ITEM_PRICE.toy}コイン（自分で描くと${Math.round(NEW_ITEM_PRICE.toy * SELF_DISCOUNT)}コイン）</small></button>`).join('')}
    </div>`, {
    onAct: async (a, el) => {
      if (a !== 'food' && a !== 'toy') return;
      closeModal();
      const kind = a, toy = el.dataset.id;
      const label = kind === 'food' ? 'ごはん' : TOY_TYPES[toy].name;
      const r = await drawFlow({ title: `新しい${label}`, gallery: kind === 'food' ? PEN.food : PEN.toy.filter(t => t.toy === toy) });
      if (!r) return;
      modal(`<h2>商品の名前</h2><div class="paper small"><img src="${r.image}" alt="" draggable="false"></div>
        <label class="field">名前<input id="item-name" maxlength="14" value="${esc(r.self ? '' : r.name || '')}" placeholder="例：にくきゅうクッキー"></label>
        <button class="btn primary wide" data-act="ok">お店に並べる</button>`, {
        closable: false,
        onAct: async b => {
          if (b !== 'ok') return;
          const it = S.addShopItem(state, { kind, toy, name: $('#item-name').value.trim() || `手描きの${label}`, image: r.image, self: r.self });
          closeModal();
          toast(`${it.name}がお店に並びました（${it.price}コイン）`);
          say('guest', r.self ? 'すてきな絵！ さっそく並べますね' : '並べておきますね', 2500);
          await persist(); renderHUD();
        },
      });
    },
  });
}

// ---- おでかけ（設計書 3.7）：おへやの「おでかけ」から選ぶ。1日2回（朝・昼）まで。帰ると時間帯が進む ----
function outingMenu() {
  if (!S.canGoOut(state)) { say('pet', '今日はもう遅いから、また明日ね'); return; }
  const item = (id, ic, c, name, note) => `<button class="btn wide outing-btn" data-act="${id}"><span class="ic" style="--c:${c}">${icon(ic, 22)}</span><span><b>${name}</b><small>${note}</small></span></button>`;
  modal(`<h2>おでかけ</h2><p class="note">帰ってくると時間が進むよ</p><div class="list">
    ${item('walk', 'tree', '#a6d08f', 'おさんぽ', '相棒と外を歩く')}
    ${item('cafe', 'pot', '#e8826a', 'カフェ', 'おしごと。お客さまに料理を出す')}
    ${item('shop', 'cart', '#f1c45a', 'コンビニ', 'おかいもの。ごはんとおもちゃ')}
  </div>`, {
    onAct: a => {
      if (!OUTINGS[a]) return;
      closeModal();
      if (a === 'walk') return startWalk();
      go(a);
    },
  });
}
async function goHome() {
  if (page === 'walk' && walk.stage === 'front') { walk = null; go('room'); return; } // 家の前から戻るだけなら、おでかけの回数は使わない
  if (page === 'walk') S.walkDone(state, walk.w);
  clearTimeout(walkTimer); world.setStrolling(false); walk = null;
  S.comeHome(state);
  go('room');
  say('pet', S.canGoOut(state) ? 'ただいま' : 'ただいま。今日はたくさんおでかけしたね', 2500);
  await persist();
}

// ---- おさんぽ（設計書 3.13） ----
// 家の前で立ち止まって、行き先を選ぶ
function startWalk() {
  walk = { stage: 'front' };
  go('walk');
  say('pet', '今日はどこに行こうか', 0);
}
// 下のボタン：家の前は行き先の3つ、分かれ道は2択（ヒントつき）、歩いている間は進み具合、箱があれば「あけてみる」
function walkActions() {
  const w = walk;
  if (w.stage === 'front') return `<div class="walk-pick">${WALKS.map(x => `<button class="act walk-btn" data-a="walk-${x.id}"><span class="ic" style="--c:${WALK_LOOK[x.id][1]}">${icon(WALK_LOOK[x.id][0], 22)}</span><b>${x.name}</b></button>`).join('')}</div>`;
  if (w.stage === 'fork') return `<div class="walk-fork">${w.fork.map((c, i) => `<button class="act walk-btn" data-a="fork${i}"><b>${esc(c.name)}</b><small>${esc(c.hint)}</small></button>`).join('')}</div>`;
  if (w.stage === 'go' || w.stage === 'back') {
    const [from, to, sec] = w.stage === 'go' ? [0, 60, WALK_TIME.toFork] : [60, 100, WALK_TIME.afterFork];
    return `<div class="walk-bar card"><span>おさんぽ中</span><i><b style="--from:${from}%;--to:${to}%;--sec:${sec}s"></b></i></div>`;
  }
  // 箱は 3D の中でタップしてあける（下のボタンでもあけられる）
  if (w.stage === 'gift') return `<button class="walk-bar card walk-gift" data-a="gift">箱をタップして、あけてみよう</button>`;
  return '';
}
const WALK_LOOK = { park: ['tree', '#a6d08f'], river: ['wave', '#8fc6dd'], street: ['street', '#f1c45a'] };
const walkAfter = (sec, fn) => { clearTimeout(walkTimer); walkTimer = setTimeout(() => { if (page === 'walk' && walk) fn(); }, sec * 1000); };
function walkPick(id) {
  walk = { stage: 'go', w: S.walkById(id) };
  go('walk');
  world.setStrolling(true);
  say('pet', pick(['いってきまーす', 'いい天気だね', 'たのしみ！']), 2500);
  walkAfter(WALK_TIME.toFork, () => {
    walk.stage = 'fork'; walk.fork = S.walkFork(walk.w);
    world.setStrolling(false);
    say('pet', 'どっちに行く？', 0);
    renderHUD();
  });
}
// 選んだ道で、見つかるか試す（見つかった物は、ここでバッグに入る）
async function walkChoose(i) {
  walk.found = S.walkTry(state, walk.w, walk.fork[i]);
  walk.stage = 'back';
  say('pet', '');
  world.setStrolling(true);
  renderHUD();
  await persist();
  walkAfter(WALK_TIME.afterFork, () => {
    world.setStrolling(false);
    if (walk.found) { walk.stage = 'gift'; world.setGift(GIFT); say('pet', 'なにか落ちてる！', 0); }
    else { walk.stage = 'done'; say('pet', 'たのしかったね', 0); }
    renderHUD();
  });
}
function walkOpen() {
  const it = walk.found;
  world.setGift(null); world.happy(); play('happy');
  walk.stage = 'done';
  say('pet', '');
  renderHUD();
  modal(`<h2>${esc(it.name)}を見つけた</h2><div class="found"><img src="${it.image}" alt="" draggable="false"></div><p class="note">バッグに入れたよ。${it.kind === 'toy' ? 'おうちで遊べる' : 'おうちで食べられる'}</p><button class="btn primary wide" data-act="home">おうちに帰る</button>`, {
    onAct: a => { closeModal(); if (a === 'home') goHome(); },
  });
}

function sleep() {
  // 朝・昼は、おでかけのことでひとこと確かめる（設計書 3.7）
  const title = !S.canGoOut(state) ? '今日はおやすみする？' : S.notOutYet(state) ? '今日はまだおでかけしてないけど、もうやすむ？' : 'まだおでかけできるけど、もうやすむ？';
  modal(`<h2>${title}</h2><p class="note">次の日の朝になります。${state.modeNext !== state.mode ? `明日から${state.modeNext === 'harahara' ? 'ハラハラモード' : 'ふつうのモード'}になります。` : ''}</p><button class="btn primary wide" data-act="ok">おやすみ</button>`, {
    onAct: async a => {
      if (a !== 'ok') return;
      closeModal();
      document.body.classList.add('night');
      setTimeout(async () => {
        S.nextDay(state); await persist();
        document.body.classList.remove('night');
        go('room'); // 朝の光に変える
        if (state.care.status !== 'gone') say('pet', pick(LINES.morning));
        suggestBackup();
      }, 900);
    },
  });
}

async function chase() {
  const r = await runMinigame('chase', { petName: state.pet.name, petImage: state.pet.image });
  if (!r.done) return;
  S.bringBack(state); syncPet(); world.happy();
  say('pet', r.quality === 'good' ? '見つけてくれた！ ただいま' : 'ごめんね、さみしかった');
  await persist(); renderHUD();
}

// ---- しまう（設計書 3.9）：一覧から外して、スケッチブックにしまう。スケッチブックから「また使う」で戻せる ----
// list：S.putAway の list　items：並べる物　note(item)：添えることば　back：しまったあと（やめたとき）に戻る画面
function putAwayMenu(list, items, note, back) {
  modal(`<h2>しまう</h2><p class="note">しまった絵はスケッチブックに残ります。「また使う」で戻せます。</p>
    <div class="pen-grid">${items.map(it => {
      const no = S.cantPutAway(state, list, it.id);
      return `<button class="pen-item" data-act="put" data-id="${it.id}" ${no ? 'disabled' : ''}><img src="${it.image}" alt="" draggable="false"><span>${esc(it.name || '')}${note(it) ? `<small>${note(it)}</small>` : ''}</span>${it.self ? `<i class="self-mark" title="自分で描いた絵">${icon('pen', 16)}</i>` : ''}</button>`;
    }).join('')}</div>
    <button class="btn wide" data-act="back">もどる</button>`, {
    wide: true,
    onAct: async (a, el) => {
      if (a === 'close') return;
      closeModal();
      if (a === 'put') { S.putAway(state, list, el.dataset.id); toast('スケッチブックにしまいました'); await persist(); renderHUD(); }
      back();
    },
  });
}
// ---- スケッチブック（設計書 2.6）：これまでの絵を見返す。自分で描いた絵は保存・共有できる ----
function sketchbook() {
  const list = S.sketchbook(state);
  const dayNote = x => x.day == null ? '' : x.kind === 'before' ? `${x.day}日めまで` : x.kind === 'farewell' ? `${x.day}日めにお別れ` : `${x.day}日め`;
  modal(`<h2>スケッチブック</h2>${list.length ? `<div class="pen-grid sketch-grid">${list.map((x, i) => `
      <button class="pen-item" data-act="open" data-i="${i}"><img src="${x.image}" alt="" draggable="false">
        <span>${esc(x.name || SKETCH_KINDS[x.kind])}<small>${x.note || SKETCH_KINDS[x.kind]}</small>${dayNote(x) ? `<small>${dayNote(x)}</small>` : ''}</span>
        ${x.self ? `<i class="self-mark" title="自分で描いた絵">${icon('pen', 16)}</i>` : ''}</button>`).join('')}</div>`
    : '<p class="note">描いた絵が、ここに並びます。</p>'}`, {
    wide: true,
    onAct: (a, el) => { if (a === 'open') sketch(list[+el.dataset.i]); },
  });
}
function sketch(x) {
  const canShare = x.self && navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] });
  modal(`<h2>${esc(x.name || SKETCH_KINDS[x.kind])}</h2>
    <div class="paper"><img src="${x.image}" alt="" draggable="false"></div>
    <p class="note">${SKETCH_KINDS[x.kind]}${x.note ? `（${x.note}）` : ''}${x.day == null ? '' : ` · ${x.day}日め`}${x.self ? ' · 自分で描いた絵' : ' · 魔法のペンが描いた絵'}</p>
    ${x.stored ? `<button class="btn wide primary" data-act="restore" ${S.restoreFull(state, x.id) ? 'disabled' : ''}>また使う</button>${S.restoreFull(state, x.id) ? '<p class="note">いっぱいなので戻せません。ほかの絵をしまうと戻せます。</p>' : ''}` : ''}
    ${x.self ? `${canShare ? '<button class="btn primary wide" data-act="share">共有する</button>' : ''}
      <button class="btn wide${canShare ? '' : ' primary'}" data-act="save">保存する</button>`
      : '<p class="note">魔法のペンが描いた絵は、保存・共有できません。</p>'}
    ${x.ref ? `<button class="btn wide" data-act="throw" ${S.cantThrowAway(state, x.ref) ? 'disabled' : ''}>すてる</button>` : ''}
    <button class="btn wide" data-act="back">もどる</button>`, {
    onAct: async a => {
      if (a === 'back') return sketchbook();
      if (a === 'throw') return throwAwayMenu(x);
      if (a === 'restore') {
        const list = S.restore(state, x.id);
        toast(list === 'menu' ? 'メニューに戻しました' : list === 'shop' ? 'お店に戻しました' : '飾りの一覧に戻しました。模様替えから置けます');
        await persist(); renderHUD(); return sketchbook();
      }
      if (!x.self) return; // 魔法のペンの絵は外に出さない（設計書 2.7）
      if (S.isMissing(x.image)) return toast('この絵はいま読み込めません'); // 代わりの絵を外に出さない（設計書 3.18）
      const file = await sketchFile(x);
      if (a === 'save') { await downloadSketch(x, file); toast('画像を保存しました'); }
      if (a === 'share') {
        try { await navigator.share({ files: [file], text: `おえかき暮らしで描いた${x.name || SKETCH_KINDS[x.kind]}`, url: location.origin + location.pathname }); }
        catch (e) { if (e?.name !== 'AbortError') toast('共有できませんでした'); }
      }
    },
  });
}
// すてる（設計書 3.18）：もとに戻せないので確かめる。自分で描いた絵は、ダウンロードしてからすてられる
function throwAwayMenu(x) {
  const inList = x.ref.list && x.ref.list !== 'memories';
  const where = { menu: 'メニュー', shop: 'お店' }[x.ref.list] || (inList ? '飾りの一覧' : '');
  const canSave = x.self && !S.isMissing(x.image); // 読めない絵は、代わりの絵を外に出さないので、ダウンロードできない
  modal(`<h2>この絵をすてる？</h2><div class="paper small"><img src="${x.image}" alt="" draggable="false"></div>
    <p class="note">すてた絵は、もとに戻せません。${inList ? `${where}からも外れます。` : ''}${(x.kind === 'food' || x.kind === 'toy') ? 'バッグの中の分もなくなります。' : ''}</p>
    ${canSave ? '<button class="btn primary wide" data-act="save-throw">ダウンロードしてからすてる</button>' : ''}
    <button class="btn wide${canSave ? '' : ' primary'}" data-act="throw">すてる</button>
    <button class="btn wide" data-act="back">もどる</button>`, {
    onAct: async a => {
      if (a === 'back') return sketch(x);
      if (a !== 'throw' && a !== 'save-throw') return;
      if (a === 'save-throw') { await downloadSketch(x); }
      S.throwAway(state, x.ref);
      if (page === 'room' || page === 'cafe') refreshDecor(); // 置いていた飾りなら、その場からも外す
      toast('すてました'); await persist(); renderHUD(); sketchbook();
    },
  });
}
// 絵を PNG のファイルとしてダウンロードする（自分で描いた絵だけ。設計書 2.6・2.7）
async function downloadSketch(x, file) {
  if (!x.self) return;
  file ??= await sketchFile(x);
  const url = URL.createObjectURL(file), link = document.createElement('a');
  link.href = url; link.download = file.name; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
// 保存・共有用の画像ファイル（背景は透明のまま。受け取った人は「見本を見せる」で持ち込める）
// 絵は WebP で持っていることがあるので、受け取る側で開けるよう PNG にして出す（設計書 3.18）
async function sketchFile(x) {
  let blob = await (await fetch(x.image)).blob();
  if (blob.type !== 'image/png') {
    const bmp = await createImageBitmap(blob), cv = document.createElement('canvas');
    cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d').drawImage(bmp, 0, 0);
    blob = await new Promise(res => cv.toBlob(res, 'image/png'));
  }
  // ファイル名は英数字だけにする（日本語だと名前が付かない端末がある）。例：oekaki-poster-20261116-1042.png
  const t = new Date(), p2 = n => String(n).padStart(2, '0');
  const stamp = `${t.getFullYear()}${p2(t.getMonth() + 1)}${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}`;
  return new File([blob], `oekaki-${x.kind}-${stamp}.png`, { type: 'image/png' });
}

// ---- カフェ ----
function cafeMenu() {
  const g = S.guest(state), list = S.matches(state);
  modal(`<h2>メニュー（${CATEGORIES[g.wants].name}）</h2>
    ${list.length ? `<div class="pen-grid">${list.map(m => `<button class="pen-item ${m.id === state.cafe.picked ? 'on' : ''}" data-act="pick" data-id="${m.id}" ${state.cafe.step !== 'order' ? 'disabled' : ''}><img src="${m.image}" alt="" draggable="false"><span>${esc(m.name)}${m.self ? ' ✎' : ''}<br><small>${m.price}コイン</small></span></button>`).join('')}</div>` : '<p class="note">この種類の料理がまだありません。</p>'}
    <button class="btn wide" data-act="new" ${state.cafe.step !== 'order' || S.menuFull(state) ? 'disabled' : ''}>${icon('pen', 20)} 新しい料理を描く</button>
    ${S.menuFull(state) ? `<p class="note">メニューは${S.MENU_MAX}品までです。しまうと、また描けます。</p>` : ''}
    <button class="btn wide" data-act="away">メニューをしまう</button>`, {
    wide: true,
    onAct: async (a, el) => {
      if (a === 'away') return putAwayMenu('menu', state.cafe.menu, m => S.cantPutAway(state, 'menu', m.id) ? '作っている' : '', cafeMenu);
      if (a === 'pick') { S.pickDish(state, el.dataset.id); closeModal(); say('pet', 'それにするね'); await persist(); renderHUD(); }
      if (a === 'new') { closeModal(); await newDish(); }
    },
  });
}
async function newDish() {
  const g = S.guest(state), have = new Set(state.cafe.menu.map(m => m.name));
  const gallery = PEN.dish.filter(d => d.cat === g.wants && !have.has(d.name)).map(d => ({ src: d.src, name: d.name, dish: d }));
  const r = await drawFlow({ title: `新しい${CATEGORIES[g.wants].name}`, gallery });
  if (!r) return;
  const base = { sweet: 220, drink: 160, meal: 280, salty: 190 }[g.wants];
  modal(`<h2>料理の名前</h2><div class="paper small"><img src="${r.image}" alt="" draggable="false"></div>
    <label class="field">名前<input id="dish-name" maxlength="14" value="${esc(r.pen?.dish.name || '')}" placeholder="例：くまのパンケーキ"></label>
    <button class="btn primary wide" data-act="ok">メニューに入れる</button>`, {
    closable: false,
    onAct: async a => {
      if (a !== 'ok') return;
      const name = $('#dish-name').value.trim() || '名前のない料理';
      const m = S.addDish(state, { name, cat: g.wants, image: r.image, self: r.self, price: r.pen?.dish.price || base });
      S.pickDish(state, m.id);
      closeModal();
      if (r.self) toast('自分で描いた料理は、はじめて出すとボーナスがつきます');
      await persist(); renderHUD();
    },
  });
}
// ---- お店の模様替え（設計書 3.12）：カフェの置き場所と、お店を広げる ----
function cafeRemodelMenu() {
  modal(`<h2>お店の模様替え</h2><div class="list">
    ${S.cafeSlots(state).map(slotButton).join('')}
    <button class="btn wide" data-act="expand">${icon('shop', 20)} お店を広げる</button>
  </div>`, {
    onAct: (a, el) => {
      if (a === 'close') return;
      closeModal();
      if (a === 'expand') expandMenu();
      if (a === 'slot') decorMenu(S.cafeSlots(state).find(x => x.id === el.dataset.id));
    },
  });
}
function expandMenu() {
  const lv = state.cafe.level, next = CAFE_LEVELS[lv + 1];
  modal(`<h2>お店を広げる</h2><p class="note">いま：${CAFE_LEVELS[lv].name}${next ? `<br>つぎ：${next.name}（${next.price.toLocaleString()}コイン・売上が少し上がる）` : '<br>これ以上は広げられません'}</p>${next ? `<button class="btn primary wide" data-act="ok" ${state.coins < next.price ? 'disabled' : ''}>広げる</button>` : ''}`, {
    onAct: async a => {
      if (a !== 'ok') return;
      S.expandCafe(state); closeModal(); world.showCafe(state.cafe.level, S.cafeDecor(state)); syncCafe(); syncPet(); toast(`${CAFE_LEVELS[state.cafe.level].name}になりました`); await persist(); renderHUD();
    },
  });
}

// ---- はじめかた ----
// 1. 絵 → 2. 名前と性格 → 3. 確認 の一本道。移動は「つぎへ」と「もどる」だけで、近道はつくらない
// （どの画面も前と次しか知らない。入れかけの名前・性格・絵は、行き来しても残る）
function startFlow() {
  let name = '', pers = null, pic = null;

  // 1. 絵を用意する。続きから遊ぶ人の入口もここ。お絵かきや魔法のペンをやめたら、この画面に戻る
  const step1 = async () => {
    const r = await drawFlow({
      title: '相棒をむかえよう', gallery: PEN.companion, closable: false,
      note: 'まずは相棒の絵を用意しよう。描いた絵が、そのままおへやで暮らします。',
      extra: '<button class="btn wide" data-act="import">セーブを読み込んで続きから</button>',
      onExtra: a => { if (a === 'import') importSave(() => step1()); },
    });
    if (r === undefined) return; // セーブの読み込みへ
    if (!r) return step1();
    pic = r;
    step2();
  };

  // 2. 絵を見ながら、名前と性格を決める
  const step2 = () => modal(`<h2>どんな子？</h2>
    <div class="paper small"><img src="${pic.image}" alt="" draggable="false"></div>
    <p class="note">名前と性格は、あとから変えられません。</p>
    <label class="field">名前<input id="pet-name" maxlength="10" value="${esc(name)}" placeholder="例：しろ"></label>
    <div class="list" role="radiogroup" aria-label="性格">${PERSONALITIES.map(p => `<button class="btn wide pers" role="radio" data-act="p" data-id="${p.id}" aria-pressed="${p.id === pers}" aria-checked="${p.id === pers}"><b>${p.name}</b><small>${p.note}</small></button>`).join('')}</div>
    <button class="btn primary wide" data-act="next">つぎへ</button>
    <button class="btn wide" data-act="back">もどる（絵をえらびなおす）</button>`, {
    closable: false,
    onAct: async (a, el) => {
      if (a === 'p') {
        pers = el.dataset.id;
        $$('.pers').forEach(b => { const on = b === el; b.setAttribute('aria-pressed', on); b.setAttribute('aria-checked', on); });
        return;
      }
      name = $('#pet-name').value.trim(); // もどるときも、入れかけの名前は残す
      if (a === 'back') return step1();
      if (a !== 'next') return;
      if (!name) { toast('名前をつけてね'); $('#pet-name').focus(); return; }
      if (!pers) { toast('性格を選んでね'); return; }
      step3();
    },
  });

  // 3. 確認。ここに来るのは 2 の「つぎへ」からだけなので、絵・名前・性格はそろっている
  const step3 = () => {
    const p = PERSONALITIES.find(x => x.id === pers);
    modal(`<h2>この子でいい？</h2>
      <div class="paper"><img src="${pic.image}" alt="" draggable="false"></div>
      <dl class="confirm"><dt>名前</dt><dd>${esc(name)}</dd><dt>性格</dt><dd>${esc(p.name)}（${esc(p.note)}）</dd><dt>絵</dt><dd>${pic.self ? '自分で描いた' : '魔法のペンが描いた'}</dd></dl>
      <p class="note">名前と性格は、はじめたあとは変えられません。絵は3日目まで描き直せて、それ以降は手直しだけできます。</p>
      <button class="btn primary wide" data-act="go">この子とはじめる</button>
      <button class="btn wide" data-act="back">もどる</button>`, {
      closable: false,
      onAct: async a => {
        if (a === 'back') return step2();
        if (a !== 'go') return;
        closeModal();
        S.createPet(state, { name, personality: pers, image: pic.image, self: pic.self, layers: pic.layers });
        await persist();
        go('room');
        say('pet', 'はじめまして！');
      },
    });
  };

  step1();
}

// ---- セーブを読み込む（設計書 3.18）：書き出した zip のファイルを選ぶ。前の文字のセーブも、貼りつけて読める ----
function importSave(onCancel) {
  const use = async next => {
    await S.attachPictures(next); // 名前（img:<id>）のまま入っている絵を、この端末の images から読む（読めなければ代わりの絵。設計書 3.18）
    state = S.upgrade(next);
    await persist(); closeModal(); go('room'); toast('読み込みました');
    if (!state.started) startFlow();
  };
  modal(`<h2>セーブを読み込む</h2><p class="note">「セーブを書き出す」で保存した zip のファイルを選んでください。いまの暮らしは上書きされます。</p>
    <input type="file" id="load-file" accept=".zip,application/zip" hidden>
    <button class="btn primary wide" data-act="file">ファイルを選ぶ</button>
    <details class="old-save"><summary>前の形（文字）のセーブを貼りつける</summary>
      <textarea id="load-text" class="save-text" placeholder="ここに貼りつける"></textarea><button class="btn wide" data-act="load">読み込む</button></details>`, {
    onAct: async b => {
      if (b === 'close') return onCancel?.();
      if (b === 'file') {
        const input = $('#load-file');
        input.onchange = async () => {
          const f = input.files[0]; if (!f) return;
          try { await use(S.stateFromFiles(await readZip(f))); } catch (err) { toast(err.message); }
        };
        return input.click();
      }
      if (b !== 'load') return;
      try {
        const raw = $('#load-text').value.trim();
        if (!raw) throw Error('セーブの文字が空です');
        let x;
        try { x = JSON.parse(raw); } catch { throw Error('セーブの文字が途中で切れているか、形がちがいます'); }
        if (x.format !== 'oekaki-kurashi' || !S.valid(x.state)) throw Error('このゲームのセーブではありません');
        await use(x.state);
      } catch (err) { toast(err.message); }
    },
  });
}

// ---- 設定 ----
function settings() {
  const view = () => modal(`<h2>設定</h2>
    <div class="set-row"><span>音</span><button class="btn" data-act="sound">${state.sound ? 'オン' : 'オフ'}</button></div>
    <div class="set-row"><span>BGM の音量</span><input type="range" id="vol-bgm" min="0" max="1" step="0.1" value="${state.bgmVolume}" aria-label="BGM の音量"></div>
    <div class="set-row"><span>効果音の音量</span><input type="range" id="vol-se" min="0" max="1" step="0.1" value="${state.seVolume}" aria-label="効果音の音量"></div>
    <div class="set-row"><span>ハラハラモード<small>放っておくと病気やお別れが起きるかわりに、コインと仲よし度が${HARAHARA.multiplier}倍。切り替えは次の日から。</small></span><button class="btn" data-act="mode">${state.modeNext === 'harahara' ? 'オン' : 'オフ'}</button></div>
    ${saveFailing ? '<p class="save-warn">いま、セーブできていません。「セーブを書き出す」で手元に残せます。</p>' : ''}
    <div class="list">
      <button class="btn wide" data-act="export">セーブを書き出す</button>
      <button class="btn wide" data-act="import">セーブを読み込む</button>
      <button class="btn wide danger" data-act="reset">最初からやり直す</button>
    </div>
    <button class="btn wide" data-act="legal">法的表示</button>
    ${DEBUG ? `<details class="debug"><summary>開発用</summary><div class="list">
      <button class="btn wide" data-act="dbg-escape">逃げた状態にする</button>
      <button class="btn wide" data-act="dbg-sick">具合が悪い状態にする</button>
      <button class="btn wide" data-act="dbg-gone">お別れの直前にする（ハラハラモードのとき）</button>
      <button class="btn wide" data-act="dbg-dirty">よごれた状態にする（もうすぐ具合が悪くなる）</button>
      <button class="btn wide" data-act="dbg-lonely">さみしい状態にする（ハラハラモードではすねる）</button>
      <button class="btn wide" data-act="dbg-wait">お客さまを待たせすぎにする（カフェで、もうすぐ）</button>
      <button class="btn wide" data-act="dbg-coins">コイン ＋1000</button>
      <button class="btn wide" data-act="dbg-cafe">お店を小さな店に戻す（広げたコインは戻る）</button>
      <button class="btn wide" data-act="dbg-day">次の日にする</button>
      <button class="btn wide" data-act="dbg-lowspace">${lowSpaceTest ? '保存できる場所が少ないふりをやめる' : '保存できる場所が少ないふりをする（自分で描けなくなる）'}</button>
      <button class="btn wide" data-act="dbg-savefail">${saveFailing ? 'セーブの失敗をやめる' : 'セーブの失敗をためす'}</button>
    </div></details>` : ''}`, {
    onAct: async a => {
      if (a === 'sound') { state.sound = !state.sound; applyVolume(); await persist(); view(); }
      if (a === 'mode') { state.modeNext = state.modeNext === 'harahara' ? 'normal' : 'harahara'; await persist(); toast('次の日から切り替わります'); view(); }
      if (a === 'export') exportSave();
      if (a === 'import') importSave();
      if (a === 'legal') legal(view);
      // 開発用：ハラハラモードの出来事などを、待たずに試す
      if (a === 'dbg-lowspace') { lowSpaceTest = !lowSpaceTest; S.setLowSpaceForTest(lowSpaceTest); toast(lowSpaceTest ? '保存できる場所が少ないふりをします' : 'ふりをやめました'); return view(); }
      if (a === 'dbg-savefail') {
        const on = !$('#settings').classList.contains('warn');
        S.setSaveFailForTest(on);
        if (on) { closeModal(); return checkSave(); }
        await persist(); toast('セーブできるように戻しました'); return view();
      }
      if (a.startsWith('dbg-')) {
        if (!state.started || !state.pet) return toast('相棒を迎えてから使えます');
        const c = state.care;
        if (a === 'dbg-escape') { c.status = 'escaped'; toast('逃げた状態にしました'); }
        if (a === 'dbg-sick') { c.status = 'sick'; c.sick = 0; toast('具合が悪い状態にしました'); }
        if (a === 'dbg-gone') { c.status = 'sick'; c.sick = HARAHARA.sickToGone - 5; toast('5秒ほどでお別れします（ハラハラモードのとき）'); }
        if (a === 'dbg-dirty') { c.status = 'ok'; c.dirty = HARAHARA.dirtyToSick - 5; toast('5秒ほどで具合が悪くなります（ハラハラモードのとき）'); }
        if (a === 'dbg-wait') { state.cafe.waited = CAFE_WAIT - 2; toast('2秒ほどで、お客さまがひとこと言います（カフェにいるとき）'); }
        if (a === 'dbg-lonely') { c.lonely = Math.max(c.lonely, FEELING.lonely); toast('さみしい状態にしました。なでると戻ります'); }
        if (a === 'dbg-coins') { state.coins += 1000; toast('コインを1000ふやしました'); }
        if (a === 'dbg-cafe') {
          const back = S.resetCafe(state);
          toast(back ? `小さな店に戻しました（${back.toLocaleString()}コイン戻りました）` : 'もう小さな店です');
          if (page === 'cafe') { world.showCafe(state.cafe.level, S.cafeDecor(state)); syncCafe(); }
        }
        if (a === 'dbg-day') { S.nextDay(state); toast(`${state.day}日目にしました`); if (page === 'room') go('room'); }
        closeModal(); syncPet(); await persist(); renderHUD();
        if (a === 'dbg-day') suggestBackup();
      }
      if (a === 'reset') {
        modal(`<h2>最初からやり直す？</h2><p class="note">相棒、コイン、バッグの中身、買ったおうち、作ったメニューや商品、スケッチブック、設定まで、すべて消えて、はじめて開いたときと同じ状態に戻ります。先にセーブを書き出しておくと安心です。</p><div class="row-end"><button class="btn" data-act="close">やめる</button><button class="btn danger" data-act="yes">すべて消してやり直す</button></div>`, {
          onAct: async b => {
            if (b !== 'yes') return;
            await S.wipe();
            state = S.newState();
            page = 'room'; houseView = 0;
            say('pet', ''); say('guest', '');
            closeModal(); go('room'); startFlow();
          },
        });
      }
    },
  });
  view();
}
// 法的表示：中身は data.js の LEGAL・LEGAL_CREDITS と、魔法のペンの相棒の credit から作る
function legal(back) {
  const link = (url, text) => url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text);
  const item = x => `<li><b>${link(x.url, x.name)}</b>${x.by ? `<span>${esc(x.by)}</span>` : ''}${x.license ? `<span>${link(x.licenseUrl, x.license)}</span>` : ''}</li>`;
  modal(`<h2>法的表示</h2>
    <div class="legal">
      <p><b>${esc(LEGAL.title)}</b><br>${esc(LEGAL.copyright)}</p>
      <p class="note">あなたがゲームの中で描いた絵は、あなたのものです。下に書いたものを除いて、このゲームの絵・文章・プログラムは制作者のものです。</p>
      ${legalSections().map(sec => `<section><h3>${esc(sec.title)}</h3><ul>${sec.items.map(item).join('')}</ul></section>`).join('')}
    </div>
    <button class="btn wide" data-act="back">もどる</button>`, { onAct: a => { if (a === 'back') back(); } });
}

// セーブを文字で書き出す（artifacts ではダウンロードができないので、テキストをコピーして保存してもらう）
// ---- セーブを書き出す（設計書 3.18）：セーブ本体と絵と README.txt を1つの zip にして、ダウンロードする ----
async function exportSave() {
  const { json, images } = await S.saveFiles(state);
  const t = new Date(), p2 = n => String(n).padStart(2, '0');
  const stamp = `${t.getFullYear()}${p2(t.getMonth() + 1)}${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}`;
  const zip = makeZip([{ name: 'README.txt', data: saveReadme(t) }, { name: 'save.json', data: json }, ...images]);
  const url = URL.createObjectURL(zip), link = document.createElement('a');
  link.href = url; link.download = `oekaki-kurashi-save-${stamp}.zip`; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  modal(`<h2>セーブを書き出しました</h2><p class="note">zip のファイルをダウンロードしました。なくさないところに置いておいてください。続きから遊ぶときは「セーブを読み込む」で、このファイルを選びます。</p><button class="btn primary wide" data-act="ok">とじる</button>`, { onAct: () => closeModal() });
}
// zip に入れる、人が読む説明（読み込みでは使わない）
function saveReadme(t) {
  const where = location.origin + location.pathname;
  return [
    'おえかき暮らし　セーブデータ',
    '',
    'このファイルは、ブラウザで遊ぶゲーム「おえかき暮らし」のセーブデータです。',
    '続きから遊ぶときは、下の場所を開いて、設定の「セーブを読み込む」で、この zip のファイルを選んでください。',
    '（はじめての画面では「セーブを読み込んで続きから」から選べます）',
    '',
    `遊んでいた場所：${where}`,
    `書き出した日時：${t.getFullYear()}年${t.getMonth() + 1}月${t.getDate()}日 ${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`,
    `暮らした日数：${state.day}日目`,
    state.pet ? `相棒：${state.pet.name}` : '',
    '',
    '中に入っているもの',
    '- save.json：ゲームの進み具合',
    '- images/：ゲームの中の絵（自分で描いた絵と、魔法のペンが描いた絵が混ざっています）',
    '- README.txt：このファイル',
    '',
    '魔法のペンが描いた絵は、このゲームの中で使うためのものです。ゲームの外では使わないでください。',
    '',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\r\n');
}

function settingsInputs() {
  const root = $('#modal-root');
  root.addEventListener('input', e => {
    const key = { 'vol-bgm': 'bgmVolume', 'vol-se': 'seVolume' }[e.target.id];
    if (!key) return;
    state[key] = +e.target.value; applyVolume(); persist();
  });
  root.addEventListener('change', e => { if (e.target.id === 'vol-se') play('tap'); }); // 効果音の大きさを、離したときに聞かせる
}

// ---- 遊んでいる間だけ進む時計 ----
let saveTick = 0;
function loop() {
  if (document.hidden || modalOpen() || document.body.classList.contains('editing') || !state?.started) return;
  const ev = S.tick(state, 1, page);
  if (ev === 'sick') { say('pet', LINES.sick); syncPet(); }
  if (ev === 'escaped') { syncPet(); toast(`${state.pet.name}が外へ出てしまった`); }
  if (ev === 'gone') { syncPet(); }
  if (ev === 'dirty-hint') say('pet', LINES.dirty);
  if (ev === 'cafe-wait' && page === 'cafe') waitTooLong();
  if (!ev && Math.random() < 0.04 && page === 'room' && state.stats.hunger < 30) say('pet', LINES.hungry);
  if (ev || state.care.status === 'sick') renderHUD();
  else if ((page === 'room' || page === 'walk') && feelingKey() !== shownFeeling) renderHUD();
  else showFeeling();
  if (++saveTick % 10 === 0) persist();
}

init();
