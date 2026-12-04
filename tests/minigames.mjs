// ミニゲームをひとつずつ開いて、描画されること・やめると { done:false } が返ることを確かめる。
// 迎えに行く（かくれんぼ）とぬいぐるみは、最後まで遊んで { done:true } が返ることも確かめる。
import { open, passSplash, check, finish, OUT } from './helpers.mjs';

const { page, errors, close } = await open();
const r = [];
const PET = 'assets/pen/cat3.png';
const GAMES = [
  ['料理', 'mg-cook.js', 'cookGame', `{ dish: { name: 'コーヒー', cat: 'drink', image: 'assets/pen/food-coffee.svg' } }`],
  ['お風呂', 'mg-bath.js', 'bathGame', `{ petName: 'しろ', petImage: '${PET}' }`],
  ['ボール', 'mg-play.js', 'playGame', `'ball', { petName: 'しろ', petImage: '${PET}', toy: { name: 'ボール', image: 'assets/pen/toy-ball.svg' } }`],
  ['猫じゃらし', 'mg-play.js', 'playGame', `'wand', { petName: 'しろ', petImage: '${PET}', toy: { name: '猫じゃらし', image: 'assets/pen/toy-wand.svg' } }`],
  ['ぬいぐるみ', 'mg-play.js', 'playGame', `'plush', { petName: 'しろ', petImage: '${PET}', toy: { name: 'ぬいぐるみ', image: 'assets/pen/toy-plush.svg' } }`],
  ['迎えに行く', 'mg-chase.js', 'chaseGame', `{ petName: 'しろ', petImage: '${PET}' }`],
];
const start = (file, fn, args) => page.evaluate(`window._r = undefined; import('./js/${file}').then(m => m.${fn}(${args})).then(v => window._r = v); null`);
const P = async (x, y) => { const b = await page.locator('.mg-canvas').boundingBox(); return [b.x + x / 512 * b.width, b.y + y / 512 * b.height]; };
// 起動画面の上で遊ぶと隠れるので、先に消しておく。起動が終わってから（はじめかたのポップアップが出てから）、それを隠す
await passSplash(page);
await page.evaluate(() => document.getElementById('modal-root').hidden = true);

for (const [name, file, fn, args] of GAMES) {
  try {
    await start(file, fn, args);
    await page.waitForSelector('#editor:not([hidden]) .mg-canvas'); await page.waitForTimeout(600); // 待つ：ミニゲームの最初の描画（絵の読み込みと、最初の数コマ）（暫定：秒数）
    const painted = await page.evaluate(() => { const c = document.querySelector('.mg-canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4 * 97) if (d[i]) n++; return n; });
    check(r, `${name}：描画される`, painted > 50);
    if (name === 'お風呂') { // シャワーに指を当てている間、シャワーの音（長い音）を鳴らす
      await page.evaluate(() => { window._long = 0; const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer?.duration > 10 && this.buffer.duration < 30) window._long++; return o.apply(this, a); }; });
      await page.mouse.move(...await P(256, 300)); await page.mouse.down();
      for (let k = 1; k <= 6; k++) await page.mouse.move(...await P(256 + k * 10, 300));
      await page.waitForTimeout(500); await page.mouse.up(); // 待つ：シャワーの音が鳴り始める（音のファイルの読み込みと、鳴らす予約）（暫定：秒数）
      check(r, 'お風呂：シャワーを当てている間、シャワーの音が鳴る', await page.evaluate(() => window._long) >= 1);
    }
    if (name === 'ぬいぐるみ') { // わたす → 4回ぎゅっ
      await page.mouse.move(...await P(110, 380)); await page.mouse.down();
      for (let k = 1; k <= 10; k++) await page.mouse.move(...await P(110 + k * 19, 380));
      await page.mouse.up(); await page.waitForTimeout(300); // 待つ：ぬいぐるみを渡し終え、「ぎゅっ」の工程に移る（暫定：秒数）
      for (let i = 0; i < 4; i++) { await page.waitForTimeout(500); await page.mouse.click(...await P(300, 350)); } // 待つ：「ぎゅっ」の合間（1回ずつ受け付けられるまで）（暫定：秒数）
    }
    if (name === '迎えに行く') { // 当たるまで順にタップ ×3
      const spots = [[110, 290], [256, 290], [404, 290], [170, 420], [360, 420]];
      for (let round = 0; round < 3; round++) {
        const before = await page.textContent('#mg-count');
        for (const s of spots) { await page.mouse.click(...await P(...s)); await page.waitForTimeout(150); if (await page.textContent('#mg-count') !== before) break; } // 待つ：タップの当たり判定が、数に反映される（暫定：秒数）
        await page.waitForTimeout(1300); // 待つ：当たったあとの演出が終わり、相棒が次の場所へ移る（暫定：秒数）
      }
      await page.waitForTimeout(1500); // 待つ：最後の演出が終わり、「できた」のボタンが出る（暫定：秒数）
    }
    if (await page.locator('.mg-ok').count()) await page.click('.mg-ok'); else await page.click('[data-mg="quit"]');
    await page.waitForFunction(() => window._r !== undefined, null, { timeout: 3000 });
    const res = await page.evaluate(() => window._r);
    const expectDone = name === 'ぬいぐるみ' || name === '迎えに行く';
    check(r, `${name}：${expectDone ? '最後まで遊ぶと done:true' : 'やめると done:false'}`, res.done === expectDone, JSON.stringify(res));
  } catch (e) {
    check(r, `${name}：途中で止まらない`, false, e.message.split('\n')[0]);
    await page.screenshot({ path: OUT + `mg-error-${name}.png` });
    if (await page.locator('[data-mg="quit"]').count()) await page.click('[data-mg="quit"]');
  }
}
// 鳴らし続ける音：ドライヤーは止めるとアウトロ（区間のおわりから先）を鳴らす。泡は clip の長さで一定の間隔
{
  const res = await page.evaluate(async () => {
    const A = await import('./js/audio.js');
    const log = []; const o = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (t = 0, off = 0, len) { log.push({ dur: this.buffer?.duration, loop: this.loop, t, off, len }); return o.call(this, t, off, len); };
    const stop = A.loopSe('dryer'); await new Promise(r => setTimeout(r, 400)); stop(); await new Promise(r => setTimeout(r, 100)); // 待つではなく、鳴らしている時間（イントロの途中で止める）と、止めたあとアウトロの予約が入るまで（暫定：秒数）
    A.play('pencil'); await new Promise(r => setTimeout(r, 300)); // 待つではなく、音の読み込みと鳴らす予約が入るまで（暫定：秒数）
    const b = A.loopSe('bubble'); await new Promise(r => setTimeout(r, 1100)); b(); // 待つではなく、鳴らしている時間（0.5秒ごとの泡が2回以上鳴るまで）
    AudioBufferSourceNode.prototype.start = o;
    const dry = log.filter(x => x.dur > 7 && x.dur < 8), bub = log.filter(x => x.dur > 1 && x.dur < 1.3);
    const pen = log.filter(x => x.dur > 2.8 && x.dur < 3.1);
    return { pencil: pen.length === 1 && Math.abs(pen[0].len - 1.25) < 0.01, loopThenOutro: dry.length === 2 && dry[0].loop && !dry[1].loop && Math.abs(dry[1].off - 4.8) < 0.01 && dry[1].t - dry[0].t >= 1.19, bubble: bub.length >= 2 && bub.every(x => Math.abs(x.len - 0.15) < 0.01) && Math.abs(bub[1].t - bub[0].t - 0.5) < 0.01 };
  });
  check(r, '魔法のペンの音は、頭の 1.25 秒だけ鳴らす（clip）', res.pencil);
  check(r, '鳴らし続ける音：ドライヤーはイントロのあと、止めるとアウトロ', res.loopThenOutro);
  check(r, '鳴らし続ける音：泡は短く切って0.5秒ごと', res.bubble);
}

await close();
finish(r, errors);
