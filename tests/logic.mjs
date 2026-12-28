// ゲームのルール（js/store.js）を、ブラウザなしで確かめる
globalThis.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
const S = await import('../public/js/store.js');
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'NG  '} ${name}${detail ? ' — ' + detail : ''}`); };

// ハラハラモード：次の日から反映、倍率、放っておくと出来事が起きる
const s = S.newState(); S.createPet(s, { name: 'a', personality: 'playful', image: 'x', self: true });
s.modeNext = 'harahara';
check('ハラハラは当日には反映しない', s.mode !== 'harahara');
S.nextDay(s);
check('ハラハラは次の日から', s.mode === 'harahara', `倍率 ${S.gainRate(s)}`);
let events = []; for (let i = 0; i < 1200; i++) { const e = S.tick(s, 1); if (e) events.push(e); }
check('放っておくと出来事が起きる', events.length > 0, events.join(' → '));

// 1日の区切りとおでかけ（設計書 3.7）：朝・昼はおでかけでき、帰るたびに時間帯が進む。夕方はできない。おやすみで朝に戻る
{ const d = S.newState();
  check('はじめは朝で、まだおでかけしていない', S.phaseName(d) === '朝' && S.canGoOut(d) && S.notOutYet(d));
  S.comeHome(d); check('おでかけから帰ると昼。まだおでかけできる', S.phaseName(d) === '昼' && S.canGoOut(d) && !S.notOutYet(d));
  S.comeHome(d); check('2回帰ると夕方。もうおでかけできない', S.phaseName(d) === '夕方' && !S.canGoOut(d));
  S.comeHome(d); check('夕方より先には進まない', S.phaseName(d) === '夕方');
  const day = d.day; S.nextDay(d); check('おやすみで次の日の朝', d.day === day + 1 && S.phaseName(d) === '朝');
  check('古いセーブには時間帯がない → 朝にする', S.upgrade({ ...S.newState(), phase: undefined }).phase === 0); }

// おさんぽ（設計書 3.13）：分かれ道の2択は別々に段を引く。選んだ道の確率で見つかり、中身はコンビニの商品
{ const d = S.newState(); S.createPet(d, { name: 'w', personality: 'playful', image: 'x', self: true });
  const park = S.walkById('park'), seq = v => () => v; // いつも同じ値を返す乱数
  const fork = S.walkFork(park, seq(0));
  check('分かれ道は2択で、どちらにも見つかる確率とヒントがある', fork.length === 2 && fork.every(c => c.chance > 0 && c.hint), fork.map(c => `${c.name}:${c.chance}`).join(' '));
  check('同じ段でも、2つのヒントは同じことばにならない', fork[0].hint !== fork[1].hint);
  check('確率より大きい値が出たら、見つからない', S.walkTry(d, park, { chance: 0.5 }, seq(0.6)) === null);
  const before = JSON.stringify(d.bag);
  const it = S.walkTry(d, park, { chance: 0.9 }, seq(0));
  check('見つかったら、コンビニの商品がバッグに入る', it && S.shopItems(d).some(x => x.id === it.id) && d.bag[it.id] >= 1 && JSON.stringify(d.bag) !== before, it?.name);
  for (const x of S.shopItems(d).filter(x => x.kind === 'toy')) d.bag[x.id] = 1;
  const it2 = S.walkTry(d, park, { chance: 0.9 }, seq(0));
  check('おもちゃを全部持っていたら、ごはんが見つかる', it2?.kind === 'food');
  d.care.lonely = 100; const dirt = d.care.dirty;
  S.walkDone(d, S.walkById('river'));
  check('おさんぽから帰ると、さみしさは 0、汚れはたまる（川べりは多め）', d.care.lonely === 0 && d.care.dirty - dirt === S.walkById('river').dirt && S.walkById('river').dirt > S.walkById('street').dirt); }

// 描く・塗るの2枚（設計書 3.16）：エディタで描いた相棒は2枚も持ち、魔法のペンに描き直したら持たない
{ const d = S.newState(); S.createPet(d, { name: 'l', personality: 'playful', image: 'flat', self: true, layers: { line: 'L', color: 'C' } });
  check('自分で描いた相棒は、描く・塗るの2枚も持つ', d.pet.layers?.line === 'L' && d.pet.layers?.color === 'C');
  S.touchUpPet(d, 'flat2', true, { line: 'L2', color: 'C2' });
  check('手直しすると、2枚もいまの絵の分になる', d.pet.layers.line === 'L2');
  S.touchUpPet(d, 'assets/pen/cat1.png', false);
  check('魔法のペンの絵に描き直すと、2枚は持たない', !('layers' in d.pet));
  const m = S.newState(); S.createPet(m, { name: 'm', personality: 'playful', image: 'x', self: false });
  check('魔法のペンの子は、2枚を持たない', !('layers' in m.pet)); }

// 逃げた子を連れ戻す
const t = S.newState(); S.createPet(t, { name: 'b', personality: 'playful', image: 'x', self: false });
t.care.status = 'escaped'; S.bringBack(t);
check('迎えに行くと戻る', t.care.status === 'ok');

// 描き直せる期間
t.day = 2; check('2日目は白紙から描き直せる', S.canRedrawFresh(t));
t.day = 5; check('5日目は描き直せない', !S.canRedrawFresh(t));

// 魔法のペンの絵には手を入れない（設計書 2.7）
const pp = S.newState(); S.createPet(pp, { name: 'p', personality: 'playful', image: 'assets/pen/cat3.png', self: false });
check('魔法のペンの子は手直しできない', !S.canTouchUp(pp));
S.touchUpPet(pp, 'assets/pen/cat5.png', false);
check('ペンで描き直しても、ペンの子のまま', pp.pet.self === false && !S.canTouchUp(pp));
S.touchUpPet(pp, 'data:image/png;base64,xx', true);
check('自分で描き直すと、手直しできるようになる', S.canTouchUp(pp));
check('描き直し前の絵は、ペンの絵かどうかを覚えている', pp.memories.at(-1).self === false && pp.memories.at(-2).self === false);

// スケッチブック：自分で描いた絵だけ保存・共有できる。はじめからある料理・商品は並ばない（設計書 2.6・2.7）
// 描いた時刻がぶつからないように、時計を1秒ずつ進める
const realNow = Date.now; let clock = 1.7e12; Date.now = () => (clock += 1000);
const sb = S.newState(); S.createPet(sb, { name: 'しろ', personality: 'playful', image: 'data:image/png;base64,me', self: true });
sb.day = 2; S.addDish(sb, { name: 'くまパン', cat: 'sweet', image: 'data:image/png;base64,dish', self: true, price: 200 });
sb.day = 3; S.addShopItem(sb, { kind: 'toy', toy: 'ball', name: 'ペンのボール', image: 'assets/pen/toy-ball.svg', self: false });
S.touchUpPet(sb, 'assets/pen/cat3.png', false);
const book = S.sketchbook(sb);
check('スケッチブックに描いた絵が並ぶ（はじめからの料理・商品は並ばない）', book.length === 4, book.map(x => `${x.kind}:${x.day}`).join(' '));
// 描いた時刻の古い順（設計書 2.6）。描き直す前の相棒は、最初に描いた時刻の位置。いまの相棒は描き直した時刻の位置
check('スケッチブックは描いた時刻の古い順（いまの相棒も先頭に固定しない）', book.map(x => x.kind).join(' ') === 'before dish toy pet', book.map(x => x.kind).join(' '));
const legacy = S.sketchbook({ ...sb, memories: [...sb.memories, { kind: 'farewell', name: '昔の子', image: 'data:old', self: true, day: 1 }] });
check('描いた時刻の記録がない絵は、いちばん古い側にまとめる', legacy[0].name === '昔の子');
Date.now = realNow;
check('魔法のペンの絵は保存・共有できない', book.filter(x => !x.self).every(x => x.image.startsWith('assets/pen/')) && book.some(x => x.self));

// ポスター：描いたものはためておき、どれを飾るか選ぶ。カフェのメニューと同じく12枚まで（設計書 3.9）
const ps = S.newState();
const wall = S.slotById(ps, 'wall1'), small = S.slotById(ps, 'small1');
const p1 = S.addDecor(ps, wall, { image: 'data:image/png;base64,a', self: true });
const p2 = S.addDecor(ps, wall, { image: 'assets/pen/poster-sun.svg', self: false, pen: 'assets/pen/poster-sun.svg' });
check('描いた飾りは大きさごとにためておかれ、最後に描いたものを置く', ps.decor.wall.length === 2 && S.placedItem(ps, wall).id === p2.id);
S.addDecor(ps, wall, { image: 'assets/pen/poster-sun.svg', self: false, pen: 'assets/pen/poster-sun.svg' });
check('魔法のペンの同じ絵は1つにまとめる', ps.decor.wall.length === 2);
S.place(ps, wall, p1.id); check('前の飾りに置き替えられる', S.placedItem(ps, wall).id === p1.id);
S.place(ps, wall, null); check('はずせる', S.placedItem(ps, wall) === null && ps.decor.wall.length === 2);
let threw = false; try { S.place(ps, small, p1.id); } catch { threw = true; }
check('大きさの違う置き場所には置けない', threw);
check('和室の置き場所は3つ（壁・小・中）', S.houseSlots(ps).map(x => x.size).sort().join() === 'medium,small,wall');
{
  // アトリエ（設計書 3.12）：置き場所は5つ。名前はおうちをまたいで同じなので、引っ越しても置いた物が付いてくる
  const { HOUSES, PEN } = await import('../public/js/data.js');
  const atelier = HOUSES.find(h => h.id === 'atelier');
  check('アトリエの置き場所は5つ（壁・小2・中・大）', S.houseSlots(ps, atelier).map(x => x.size).sort().join() === 'large,medium,small,small,wall');
  const loft = HOUSES.find(h => h.id === 'loft');
  check('屋根裏のロフトの置き場所は6つ（壁・小2・中2・大）', S.houseSlots(ps, loft).map(x => x.size).sort().join() === 'large,medium,medium,small,small,wall');
  const garden = HOUSES.find(h => h.id === 'garden');
  check('ひろい家の置き場所は8つ（壁2・小3・中2・大）', S.houseSlots(ps, garden).map(x => x.size).sort().join() === 'large,medium,medium,small,small,small,wall,wall');
  {
    // 立体の家具（設計書 3.17）：モデルは約束した取り付け点・部分をぜんぶ持つ。置き場所の at は、その部屋にある家具の取り付け点を指す
    const { MODELS, buildModel } = await import('../public/js/furniture.js');
    const bad = Object.entries(MODELS).flatMap(([id, m]) => {
      const { object, anchor } = buildModel(id);
      return [...(m.anchors || []).filter(a => !anchor(a)).map(a => `${id} の取り付け点 ${a}`), ...(m.parts || []).filter(n => !object.getObjectByName(n)).map(n => `${id} の部分 ${n}`)];
    });
    check('どの家具のモデルも、約束した取り付け点と部分を持っている', !bad.length, bad.join('、'));
    const { existsSync } = await import('node:fs');
    const noFile = Object.entries(MODELS).filter(([, m]) => m.src && !existsSync(new URL('../public/' + m.src, import.meta.url))).map(([id, m]) => `${id}：${m.src}`);
    check('外のファイルの家具は、そのファイルがある', !noFile.length, noFile.join('、'));
    const { CAFE } = await import('../public/js/data.js');
    const wrong = [...HOUSES, { id: 'カフェ', ...CAFE }].flatMap(h => {
      const ids = (h.furniture || []).map(f => f.id || f.model), byId = new Map((h.furniture || []).map(f => [f.id || f.model, f]));
      return [
        ...(h.furniture || []).filter(f => !MODELS[f.model]).map(f => `${h.id}：モデル ${f.model} がない`),
        ...(new Set(ids).size !== ids.length ? [`${h.id}：家具の id がかぶっている`] : []),
        ...h.slots.filter(sl => !!sl.at === !!sl.pos).map(sl => `${h.id}：${sl.id} は at か pos のどちらか1つ`),
        ...h.slots.filter(sl => sl.at && !(MODELS[byId.get(sl.at.furniture)?.model]?.anchors || []).includes(sl.at.anchor)).map(sl => `${h.id}：${sl.id} の at が指す取り付け点がない`),
      ];
    });
    check('どのおうちもカフェも、置き場所が指す家具と取り付け点がある', !wrong.length, wrong.join('、'));
    // カフェの置き場所（設計書 3.12）：おうちの置き場所と名前がかぶらない（かぶると、引っ越したときに同じ物が置かれる）
    const houseIds = new Set(HOUSES.flatMap(h => h.slots.map(x => x.id)));
    check('カフェの置き場所は、おうちの置き場所と名前がかぶらない', CAFE.slots.every(x => !houseIds.has(x.id)), CAFE.slots.map(x => x.id).join());
    check('カフェの置き場所は、どの店の大きさでも壁と小の1つずつ', [0, 1, 2].every(level => S.cafeSlots({ cafe: { level } }).map(x => x.size).sort().join() === 'small,wall'));
    // 開発用：お店を小さな店に戻すと、広げるのに使ったコインが戻る
    const cs = { coins: 5000, cafe: { level: 0 } };
    S.expandCafe(cs); S.expandCafe(cs);
    const back = S.resetCafe(cs);
    check('お店を小さな店に戻すと、広げたコインが戻る', cs.cafe.level === 0 && cs.coins === 5000 && back === 3300, `${cs.coins}・${back}`);
    const { SHOP } = await import('../public/js/data.js');
    check('コンビニの内装の家具は、どれもモデルがある', SHOP.furniture.every(f => MODELS[f.model]), SHOP.furniture.map(f => f.model).join());
  }
  check('どのおうちも、置き場所の名前がかぶらない', HOUSES.every(h => new Set(h.slots.map(x => x.id)).size === h.slots.length));
  const sizes = new Set(HOUSES.flatMap(h => h.slots.map(x => x.size)).filter(x => x !== 'wall'));
  check('おうちにある床や台の置き場所の大きさには、どれも魔法のペンの絵がある', [...sizes].every(z => PEN.decor.some(d => d.size === z)), [...sizes].join());
  S.place(ps, wall, p1.id); ps.coins = atelier.price;
  S.moveHouse(ps, 'atelier');
  check('アトリエに引っ越しても、壁に置いた物は壁に付いてくる', S.placedItem(ps, S.slotById(ps, 'wall1'))?.id === p1.id && S.placedItem(ps, S.slotById(ps, 'large1')) === null);
  S.moveHouse(ps, 'washitsu'); S.place(ps, wall, null);
}
for (let i = 0; ps.decor.wall.length < S.DECOR_MAX; i++) S.addDecor(ps, wall, { image: 'data:x' + i, self: true });
threw = false; try { S.addDecor(ps, wall, { image: 'data:over', self: true }); } catch { threw = true; }
check(`飾りは大きさごとに${S.DECOR_MAX}まで`, S.decorFull(ps, 'wall') && threw && !S.decorFull(ps, 'small'));
const old = S.upgrade({ ...S.newState(), decor: undefined, placed: undefined, posters: undefined, poster: { image: 'data:old', self: true, drawnDay: 2 } });
check('いちばん古いセーブのポスターは、壁の飾りに移して壁の1つ目に置いたまま', old.decor.wall.length === 1 && S.placedItem(old, S.slotById(old, 'wall1'))?.image === 'data:old' && !('posters' in old));
const mid = S.upgrade({ ...S.newState(), decor: undefined, placed: undefined, posters: [{ id: 'p-a', image: 'data:a' }, { id: 'p-b', image: 'data:b' }], poster: 'p-b' });
check('ポスターの一覧を持つセーブは、全部を壁の飾りに移し、飾っていた1枚を壁の1つ目に置く', mid.decor.wall.length === 2 && S.placedItem(mid, S.slotById(mid, 'wall1'))?.id === 'p-b');
check('スケッチブックに、ためた飾りが全部並ぶ', S.sketchbook(ps).filter(x => x.kind === 'decor').length === S.DECOR_MAX);
{ const kept = JSON.parse(JSON.stringify(ps)); S.place(kept, wall, p2.id); S.startOver(kept);
  check('相棒を迎え直しても、飾りと置き場所はそのまま', kept.decor.wall.length === S.DECOR_MAX && S.placedItem(kept, wall)?.id === p2.id); }

// カフェ：出来ばえ「よい」で評判が上がる。コインはお代だけ（チップはない。設計書 3.19）
const c = S.newState(); S.createPet(c, { name: 'c', personality: 'playful', image: 'x', self: false });
c.cafe.queue = [{ no: 0, guest: 'sora', wants: 'drink' }]; // 飲みものを頼むお客さま（はじめから持っている料理で出せる）
const dish = S.matches(c)[0];
check('注文に合う料理がある', !!dish);
S.pickDish(c, dish.id); S.applyCook(c, { done: true, quality: 'good' });
const sale = S.serveDish(c);
check('「よい」で評判が上がり、コインはお代だけ', sale.fame === 1 && c.cafe.fame === 1 && sale.total === dish.price && !('tip' in sale), `売上 ${sale.total}・評判 ${c.cafe.fame}`);
{
  const D = await import('../public/js/data.js');
  const serve = (st, quality) => { S.nextGuest(st); st.cafe.queue[0] = { ...st.cafe.queue[0], guest: 'sora', wants: 'drink' }; /* 飲みものを頼むお客さま */ S.pickDish(st, S.matches(st)[0].id); S.applyCook(st, { done: true, quality }); return S.serveDish(st); };
  const n = serve(c, 'normal');
  check('「ふつう」では評判は上がらない', n.fame === 0 && c.cafe.fame === 1);
  c.cafe.level = 2;
  const t = serve(c, 'good');
  check('お店を広げると、「よい」で上がる評判が多い（テラスのある店）', t.fame === D.FAME.gain[2] && c.cafe.fame === 1 + D.FAME.gain[2]);
  c.cafe.fame = D.FAME.steps[0] - 1;
  const up = serve(c, 'good');
  check('評判が目安を超えると、段階が上がったことを返す（1回だけ）', up.fameUp === 1 && S.fameLevel(c) === 1 && serve(c, 'good').fameUp === 0);
  check('段階が上がったときの知らせが、段階の数だけある', D.FAME.news.length === D.FAME.steps.length);
  // 相棒のひとこと：評判の段階が上がるほど言えることが増える。何人にひとりかは FAME.talkEvery の間
  check('相棒のひとことが、段階の数だけある', D.FAME.talk.length === D.FAME.steps.length);
  const quiet = S.newState(); let said = 0;
  for (let i = 0; i < 40; i++) if (S.nextGuest(quiet)) said++;
  check('評判の段階が 0 のうちは、相棒はひとことを言わない', said === 0);
  const chat = S.newState(); chat.cafe.fame = D.FAME.steps[2]; // 段階 3
  const [lo, hi] = D.FAME.talkEvery, at = [], lines = new Set();
  for (let i = 1; i <= 600; i++) { const t = S.nextGuest(chat); if (t) { at.push(i); lines.add(t); } }
  const gaps = at.map((x, i) => x - (at[i - 1] ?? 0));
  check(`相棒のひとことは、${lo}〜${hi}人にひとり`, at.length && gaps.every(g => g >= lo && g <= hi), `${at.length}回・間 ${Math.min(...gaps)}〜${Math.max(...gaps)}人`);
  check('段階 3 のときは、はじめの3本から選ぶ（3本とも出る）', lines.size === 3 && [...lines].every(t => D.FAME.talk.slice(0, 3).includes(t)));
  const old = S.newState(); delete old.cafe.fame;
  check('以前のセーブの評判は 0 から', S.upgrade(old).cafe.fame === 0);
}

// 上限：いっぱいのときは描く前に止められるよう、いっぱいかどうかを先に知れる
const mf = S.newState(); S.createPet(mf, { name: 'm', personality: 'playful', image: 'x', self: false });
while (!S.menuFull(mf)) S.addDish(mf, { name: 'd' + mf.cafe.menu.length, cat: 'sweet', image: 'x', self: true, price: 100 });
check(`メニューは${S.MENU_MAX}品でいっぱい`, mf.cafe.menu.length === S.MENU_MAX);
while (!S.shopFull(mf)) S.addShopItem(mf, { kind: 'food', name: 'f', image: 'x', self: true });
check(`商品は${S.SHOP_MAX}個でいっぱい`, S.shopItems(mf).length === S.SHOP_MAX);

// 法的表示：コラボの相棒と、credit を持つ魔法のペンの相棒がキャラクターに並ぶ
{
  const D = await import('../public/js/data.js');
  const kinds = D.legalSections().map(x => x.kind);
  check('法的表示は LEGAL_KINDS の順に並ぶ', kinds.join() === Object.keys(D.LEGAL_KINDS).filter(k => kinds.includes(k)).join());
  check('法的表示のキャラクターにコラボの相棒が出る', D.PEN.companion.filter(c => c.collab).every(c => D.legalSections()[0].items.some(x => x.name === c.name)));
  D.PEN.companion.push({ src: 'x', name: 'ためし', credit: '© ためしの人' });
  check('credit を持つ相棒は、表記つきで出る', D.legalSections()[0].items.some(x => x.name === 'ためし' && x.by === '© ためしの人'));
  D.PEN.companion.pop();
}

// 相棒の気持ち（設計書 3.8）：うれしい ＞ すねる ＞ しょんぼり ＞ ごきげん ＞ ふつう
{
  const D = await import('../public/js/data.js');
  const f = S.newState(); S.createPet(f, { name: 'f', personality: 'playful', image: 'x', self: true }); f.started = true;
  f.stats.mood = 50;
  check('はじめは「ふつう」', S.feeling(f) === 'normal');
  f.stats.mood = D.FEELING.cheerful;
  check('ごきげんが高いと「ごきげん」', S.feeling(f) === 'cheerful');
  f.stats.hunger = D.FEELING.hungry - 1;
  check('おなかがすくと「しょんぼり」で、理由はおなか', S.feeling(f) === 'down' && S.needs(f).join() === 'hunger');
  f.care.dirty = D.FEELING.dirty; f.care.lonely = D.FEELING.lonely;
  check('ふつうモードでは、よごれ・さみしさもしょんぼりの理由', S.needs(f).join() === 'hunger,dirty,lonely');
  f.mode = 'harahara';
  check('ハラハラモードのさみしさは「すねる」', S.feeling(f) === 'sulky' && !S.needs(f).includes('lonely'));
  check('おでかけ中は、すねている・しょんぼりを見せず「ふつう」', S.feeling(f, Date.now(), { out: true }) === 'normal' && S.feeling(f) === 'sulky');
  S.pet(f);
  check('なでると「うれしい」', S.feeling(f) === 'happy');
  check(`「うれしい」は${D.FEELING.happySec}秒で終わる`, S.feeling(f, Date.now() + D.FEELING.happySec * 1000 + 1) === 'down');
  f.care.status = 'escaped';
  check('逃げている間は気持ちを出さない', S.feeling(f) === null);
}

// 表情の差分（設計書 3.8）：ない枠は代わりで埋まる。差分がない子は基本の絵と揺れ
{
  const D = await import('../public/js/data.js');
  const f = S.newState(); S.createPet(f, { name: 'f', personality: 'playful', image: 'base.png', self: false });
  check('差分がない子は、どの気持ちでも基本の絵で、口パクの絵はない', ['normal', 'cheerful', 'down'].every(k => { const r = S.petFaces(f, k); return r.still === 'base.png' && r.talk === null; }));
  D.PEN.companion.push({ src: 'base.png', name: 'ためし', faces: { talk: 'talk.png', smile: 'smile.png', sad: 'sad.png' } });
  const fc = k => S.petFaces(f, k);
  check('ふつうは基本の絵、話すときは基本・口あけ', fc('normal').still === 'base.png' && fc('normal').talk === 'talk.png');
  check('ごきげんはにこにこ。にこにこ・口あけがなければ基本・口あけ', fc('cheerful').still === 'smile.png' && fc('cheerful').talk === 'talk.png');
  check('うれしいの絵がなければ、にこにこ', fc('happy').still === 'smile.png');
  check('すねるのおこりの絵がなければ、かなしい', fc('sulky').still === 'sad.png' && fc('sulky').talk === null);
  D.PEN.companion.pop();
}

// 音量：以前の1つの音量は、効果音の音量に引き継ぐ。BGM はふつうの大きさから
{
  const old = S.newState(); delete old.bgmVolume; delete old.seVolume; old.volume = 0.3;
  S.upgrade(old);
  check('以前の音量は効果音に引き継ぎ、BGM はふつうの大きさ', old.seVolume === 0.3 && old.bgmVolume === 0.5 && !('volume' in old));
}

// セーブの結果：わざと失敗させると 'failed' を返す
{
  S.setSaveFailForTest(true);
  check('セーブできなかったら failed を返す', (await S.save(S.newState())) === 'failed');
  S.setSaveFailForTest(false);
}

// 魔法のペンの一覧（設計書 6.1）：絵ファイルがある・id がかぶらない・いままでに使ったファイルが消えていない
// 記録 tests/pen-history.txt は tests/pen-history.mjs が足していく（npm test のはじめに動く）
{
  const D = await import('../public/js/data.js');
  const fs = await import('node:fs');
  const exists = src => fs.existsSync(new URL(`../public/${src}`, import.meta.url));
  const used = fs.readFileSync(new URL('./pen-history.txt', import.meta.url), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const srcs = Object.values(D.PEN).flat().flatMap(x => [x.src, ...Object.values(x.faces || {})]);
  const missing = srcs.filter(x => !exists(x));
  check('魔法のペンの絵ファイルが全部ある', !missing.length, missing.join(' '));
  const dup = Object.entries(D.PEN).flatMap(([k, list]) => list.map(x => x.id).filter((id, i, a) => !id || a.indexOf(id) !== i).map(id => `${k}:${id}`));
  check('魔法のペンの id が、種類の中でかぶっていない', !dup.length, dup.join(' '));
  const refs = [...D.GUESTS.map(g => g.pen), D.SHOP_CLERK];
  check('お客さま・店員さんの見た目が、魔法のペンの相棒から取り出せる', refs.every(id => D.penSrc('companion', id)), refs.filter(id => !D.penSrc('companion', id)).join(' '));
  const gone = used.filter(f => !exists(`assets/pen/${f}`));
  check('いままでに使った絵ファイルが消えていない（tests/pen-history.txt）', !gone.length, gone.join(' '));
}

// コンビニ：はじめからある商品はセーブに写さない（設計書 6.1）。PEN に足した商品は、いまのセーブにも並ぶ
{
  const D = await import('../public/js/data.js');
  const sh = S.newState();
  check('はじめからある商品は、セーブに入っていない', sh.shop.length === 0 && S.shopItems(sh).length === D.SHOP_START.length);
  D.SHOP_START.push({ id: 's-test', kind: 'food', name: 'ためし', image: 'x', price: 10, self: false });
  check('はじめからある商品を足すと、いまのセーブのお店にも並ぶ', S.shopItems(sh).some(x => x.id === 's-test'));
  D.SHOP_START.pop();
  sh.coins = 999; const had = sh.bag['s-omelette'] || 0; S.buyItem(sh, 's-omelette');
  check('はじめからある商品も買えて、バッグに入る', sh.bag['s-omelette'] === had + 1 && S.bagItems(sh, 'food').some(x => x.id === 's-omelette'));
  const old = S.newState(); old.shop = [...D.SHOP_START, { id: 's-mine', kind: 'food', name: 'わたしの', image: 'x', self: true, price: 28 }];
  S.upgrade(old);
  check('以前のセーブに写っていた、はじめからの商品は外し、自分で足した商品は残す', old.shop.length === 1 && old.shop[0].id === 's-mine');
}

// カフェの奥の席：待っているお客さまは、このあと順に来る人。数は店の大きさで決まる（設計書 3.19）
{
  const D = await import('../public/js/data.js');
  const cf = S.newState();
  const w = S.waitingGuests(cf);
  check('小さな店では1人が待っている', w.length === 1);
  const q = S.cafeQueue(cf);
  check('お客さまの並びは、いまの人から通し番号の順', q.length === 2 && q[0].no === cf.cafe.guestNo && q[1].no === cf.cafe.guestNo + 1);
  check('並んでいる人は、みんな別の人', new Set(q.map(x => x.guest.id)).size === q.length);
  const waiting = q[1].guest;
  S.nextGuest(cf);
  check('次に来るのは、奥の席で待っていた人（頼む種類もそのまま）', S.guest(cf).id === waiting.id && S.guest(cf).wants === waiting.wants);
  cf.cafe.level = 2;
  check('テラスのある店では3人が待っている', S.waitingGuests(cf).length === 3);
  check('開き直しても、並びは変わらない', JSON.stringify(S.cafeQueue(JSON.parse(JSON.stringify(cf)))) === JSON.stringify(S.cafeQueue(cf)));
  // 次に並ぶ人：奥の席で待っている人は引かず、いま帰る人は引ける。テラスのある店（待つ人3人）でも、候補は2人残る
  const seen = new Set(), wantsSeen = {};
  for (let i = 0; i < 400; i++) {
    const before = S.cafeQueue(cf).map(x => x.guest.id), leaving = before[0], waitingIds = before.slice(1);
    S.nextGuest(cf);
    const added = S.cafeQueue(cf).at(-1).guest;
    if (waitingIds.includes(added.id)) { check('次に並ぶ人は、奥の席で待っている人ではない', false, added.id); break; }
    if (added.id === leaving) seen.add('leaving');
    seen.add(added.id);
    wantsSeen[added.wants] = (wantsSeen[added.wants] || 0) + 1;
  }
  check('テラスのある店でも、次に並ぶ人は決まってしまわない（いま帰った人も、また並べる）', seen.has('leaving') && seen.size >= 4, [...seen].join());
  check('甘いものの注文は、ほかより少なめ', wantsSeen.sweet < wantsSeen.drink && wantsSeen.sweet < wantsSeen.meal && wantsSeen.sweet < wantsSeen.salty, JSON.stringify(wantsSeen));
  // お客さま全員が、どの料理の種類でも注文できる。失敗のある種類（注ぐ・焼く・切る）には、失敗したときのセリフもある
  const lacks = [];
  for (const g of D.GUESTS) for (const cat of Object.keys(D.CATEGORIES)) {
    const t = S.cafeQueue({ ...S.newState(), cafe: { ...S.newState().cafe, queue: [{ no: 0, guest: g.id, wants: cat }] } })[0].guest;
    for (const k of ['ask', 'wait', 'thanks', 'special', ...(cat === 'sweet' ? [] : ['poor'])]) if (!t[k]) lacks.push(`${g.id}.${cat}.${k}`);
    if (!g.by[cat]?.ask) lacks.push(`${g.id}.${cat}.ask（種類ごとに書く）`);
  }
  check('お客さま全員に、料理の種類ごとのセリフがそろっている', !lacks.length, lacks.join(' '));
  // 以前のセーブ（通し番号から決めていた）は、いま並んでいる分を同じ人・同じ種類で写す（仮のマイグレーション。設計書 6章）
  const old = S.newState(); delete old.cafe.queue; old.cafe.guestNo = 1;
  const up = S.upgrade(old);
  check('以前のセーブのお客さまの並びは、同じ人・同じ種類のまま写す', up.cafe.queue[0].guest === 'sora' && up.cafe.queue[0].wants === 'drink' && up.cafe.queue[1].guest === 'kohaku');
}

// さみしさのたまり方：カフェ・コンビニでは半分。次の日になると 0 に戻る（設計書 3.5）
{
  const l = S.newState(); S.createPet(l, { name: 'l', personality: 'playful', image: 'x', self: true });
  S.tick(l, 10, 'room'); S.tick(l, 10, 'cafe');
  check('さみしさは、おへやで1秒に1、カフェで半分たまる', l.care.lonely === 15);
  S.nextDay(l);
  check('次の日になると、さみしさは 0 に戻り、よごれは残る', l.care.lonely === 0 && l.care.dirty === 20);
}

// カフェの待たせすぎ：カフェにいて、まだ出せていない間だけ数え、CAFE_WAIT 秒で1回だけ知らせる
{
  const D = await import('../public/js/data.js');
  const w = S.newState(); S.createPet(w, { name: 'w', personality: 'playful', image: 'x', self: true });
  const evs = []; for (let i = 0; i < D.CAFE_WAIT + 5; i++) evs.push(S.tick(w, 1, i < 5 ? 'room' : 'cafe'));
  check('おへやにいる間は数えない', w.cafe.waited === D.CAFE_WAIT);
  check('待たせすぎの知らせは1回だけ', evs.filter(e => e === 'cafe-wait').length === 1);
  S.nextGuest(w);
  check('次のお客さまになると、数え直す', w.cafe.waited === 0);
  check('お客さま全員に、待ちすぎのひとことがある', D.GUESTS.every(g => g.wait));
}

// しまう・また使う・すてる（設計書 3.18）
{
  const k = S.newState(); S.createPet(k, { name: 'k', personality: 'playful', image: 'x', self: true });
  const wall = { id: 'wall1', size: 'wall' };
  const p = S.addDecor(k, wall, { image: 'data:p', self: true });
  const it = S.addShopItem(k, { kind: 'food', name: 'f', image: 'data:f', self: true }); k.bag[it.id] = 2;
  const dish = k.cafe.menu[0];
  S.putAway(k, 'wall', p.id); S.putAway(k, 'shop', it.id); S.putAway(k, 'menu', dish.id);
  check('しまうと一覧から外れ、置き場所からもはずれる', !k.decor.wall.length && !k.placed.wall1 && !k.shop.length && !k.cafe.menu.some(m => m.id === dish.id) && k.stored.length === 3);
  check('しまった商品も、バッグの中の分は使える', S.bagItems(k, 'food').some(x => x.id === it.id) && (S.useFood(k, it.id), k.bag[it.id] === 1));
  const sk = S.sketchbook(k);
  check('しまった物はスケッチブックに「しまってある」と並ぶ（はじめからある料理も）', ['data:p', 'data:f', dish.image].every(img => sk.some(x => x.image === img && x.stored && x.note === 'しまってある')));
  S.restore(k, dish.id);
  check('また使うと、もとの一覧に戻る', k.cafe.menu.some(m => m.id === dish.id) && k.stored.length === 2);
  k.cafe.picked = dish.id; k.cafe.step = 'made';
  check('いま作っている料理はしまえない', !!S.cantPutAway(k, 'menu', dish.id));
  check('いまの相棒はすてられない', !!S.cantThrowAway(k, S.sketchbook(k).find(x => x.kind === 'pet').ref));
  S.throwAway(k, S.sketchbook(k).find(x => x.image === 'data:f').ref);
  check('しまった商品をすてると、バッグの中の分もなくなる', !k.stored.some(x => x.item.id === it.id) && !(it.id in k.bag));
  const p2 = S.addDecor(k, wall, { image: 'data:p2', self: true });
  S.throwAway(k, S.sketchbook(k).find(x => x.image === 'data:p2').ref);
  check('一覧に並んでいる飾りをすてると、置き場所からも一覧からも消え、しまった物にも残らない', !k.decor.wall.some(x => x.id === p2.id) && !k.placed.wall1 && !k.stored.some(x => x.item.id === p2.id));
}

const ng = results.filter(r => !r).length;
console.log(ng ? `\n${ng} 件 NG` : '\nすべて ok');
process.exitCode = ng ? 1 : 0;
