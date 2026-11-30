// 通しプレイ：起動 → 相棒を迎える → おへや → カフェで1人に出す → コンビニ → 設定（セーブ）→ ハラハラの出来事
import { open, passSplash, check, finish, OUT } from './helpers.mjs';

const { page, errors, close } = await open({ query: '?debug' });
const r = [];
const wait = ms => page.waitForTimeout(ms);
try {
  await passSplash(page);
  check(r, '起動画面をタップで抜けると、まず絵を用意する画面が出る', await page.locator('[data-act="pen"]').count() && !(await page.locator('#pet-name').count()));
  check(r, '最初の画面から続きを読み込める', await page.locator('[data-act="import"]').count());
  // 1. 絵 → 2. 名前と性格 → 3. 確認 の一本道を、行き来しながら進む
  const h2 = async () => (await page.locator('#modal-root:not([hidden]) .sheet h2').allTextContents()).join();
  const pen = async i => { await page.click('[data-act="pen"]'); await page.click(`[data-act="pick"][data-i="${i}"]`); await page.waitForSelector('[data-act="ok"]', { timeout: 5000 }); await page.click('[data-act="ok"]'); };
  await pen(3);
  check(r, '絵を選ぶと名前の画面。用意した絵が出ている', (await h2()).includes('どんな子') && await page.locator('.sheet .paper img').count());
  await page.click('[data-act="back"]');
  check(r, '名前を入れる前にもどっても、絵の画面に戻る（近道の「確認にもどる」はない）', (await h2()).includes('相棒をむかえよう') && !(await page.locator('[data-act="back"]').count()));
  check(r, 'はじめかたの途中では閉じるボタンが出ない', !(await page.locator('.sheet-close').count()));
  await page.click('[data-act="pen"]');
  check(r, '魔法のペンの絵を選ぶ画面にも閉じるボタンが出ない', !(await page.locator('.sheet-close').count()));
  await page.click('[data-act="back"]');
  await pen(3);
  await page.fill('#pet-name', 'しろ'); await page.click('[data-id="curious"]'); await page.click('[data-act="next"]');
  check(r, '確認画面が出る', (await h2()).includes('この子でいい'));
  await page.click('[data-act="back"]');
  check(r, '確認からもどると名前の画面。名前は残っている', (await h2()).includes('どんな子') && await page.inputValue('#pet-name') === 'しろ');
  await page.click('[data-act="back"]'); await pen(5);
  check(r, '絵を選びなおしても、名前と性格は残っている', await page.inputValue('#pet-name') === 'しろ' && await page.locator('[data-id="curious"][aria-pressed="true"]').count());
  await page.click('[data-act="next"]');
  check(r, 'もう一度つぎへで確認画面', (await h2()).includes('この子でいい') && (await page.textContent('.sheet')).includes('しろ'));
  await page.click('[data-act="go"]'); await page.waitForSelector('#pet-card');
  check(r, '相棒を迎えると、ステータス欄が出る', await page.locator('#pet-card').count());
  check(r, '相棒が話している間は、3Dの相棒が口パク（揺れ）する', (await page.getAttribute('#world', 'data-talking')) === '1');
  check(r, 'タップのあと、おへやの BGM を読み込む', await page.evaluate(() => performance.getEntriesByType('resource').some(e => e.name.includes('hinatabokko.mp3'))));
  check(r, 'ステータス欄は数値のバーではなく、気持ちのことば', !(await page.locator('#pet-card .bar').count()) && ['ごきげん', 'ふつう'].includes(await page.textContent('#pet-card .feel')));
  await page.screenshot({ path: OUT + 'smoke-room.png' });

  // おへや：バッグのおもちゃ → 遊びのミニゲームが開いて、やめると戻る
  await page.click('[data-a="bag"]');
  await page.locator('[data-act="toy"]').first().click();
  await page.waitForSelector('#editor:not([hidden]) .mg-canvas');
  check(r, 'バッグのおもちゃで遊びが始まる', (await page.textContent('.ed-title')).includes('投げる'));
  await page.click('[data-mg="quit"]');
  check(r, 'やめると部屋に戻る', await page.locator('#editor[hidden]').count());

  // お風呂
  await page.click('[data-a="bath"]');
  await page.waitForSelector('#editor:not([hidden]) .mg-canvas');
  check(r, 'お風呂が始まる', true);
  await page.click('[data-mg="quit"]');

  // カフェ：最初のお客さまは甘いもの。魔法のペンで新しく描いて、作って（飾る）、出す
  await page.click('[data-page="cafe"]'); await wait(500);
  check(r, 'カフェの奥の席に、待っているお客さまと頼みたい種類の吹き出し（小さな店は1人）', (await page.getAttribute('#world', 'data-waiting')) === '1');
  await page.click('[data-a="menu"]'); await wait(200);
  await page.click('[data-act="new"]'); await wait(200);
  await page.click('[data-act="pen"]'); await wait(200);
  await page.locator('[data-act="pick"]').first().click();
  await page.waitForSelector('[data-act="ok"]'); await page.click('[data-act="ok"]'); await wait(200);
  await page.click('[data-act="ok"]'); await wait(300);
  await page.click('[data-a="cook"]');
  await page.waitForSelector('#editor:not([hidden]) .mg-canvas');
  const title = await page.textContent('.ed-title');
  check(r, '甘いものは「飾る」', title.endsWith('飾る'), title);
  const b = await page.locator('.mg-canvas').boundingBox();
  for (const [x, y] of [[200, 150], [260, 120], [320, 160], [220, 240], [290, 250], [256, 190]]) { await page.mouse.click(b.x + x / 512 * b.width, b.y + y / 512 * b.height); await wait(120); }
  await page.waitForSelector('.mg-ok', { timeout: 5000 });
  await page.click('.mg-ok'); await wait(300);
  const before = Number(await page.textContent('#coins'));
  await page.click('[data-a="serve"]'); await wait(1200);
  const after = Number(await page.textContent('#coins'));
  check(r, '出すとコインが増える', after > before, `${before} → ${after}`);
  check(r, '出したあとは「つぎのお客さま」が出る', await page.locator('#next-guest:not([hidden])').count());
  await page.click('#next-guest', { force: true }); await wait(100);
  check(r, '次のお客さまは、歩いている間は話さない', !(await page.locator('#bubble-guest:not([hidden])').count()));
  await wait(1500);
  check(r, '次のお客さまは、席に着いたら話し始める', await page.locator('#bubble-guest:not([hidden])').count());

  // コンビニ
  await page.click('[data-page="shop"]'); await wait(400);
  await page.click('[data-a="buy"]'); await wait(200);
  check(r, 'コンビニで商品が並ぶ', await page.locator('[data-act="buy"]').count() > 0);
  await page.click('.sheet-close');

  // 設定：セーブの書き出しと読み込み
  await page.click('#settings'); await wait(200);
  await page.click('[data-act="export"]'); await wait(200);
  const save = await page.inputValue('#save-text');
  check(r, 'セーブを文字で書き出せる', save.length > 100, `${save.length} 文字`);
  await page.click('.sheet-close');

  // 設定 → 法的表示：コラボの相棒と、ライブラリ・フォントなどが並び、もどれる
  await page.click('#settings'); await wait(200);
  await page.screenshot({ path: OUT + 'smoke-settings.png' });
  check(r, '設定に BGM と効果音の音量がある', (await page.locator('#vol-bgm').count()) && (await page.locator('#vol-se').count()));
  await page.fill('#vol-bgm', '0.2'); await wait(100);
  await page.click('[data-act="legal"]'); await wait(200);
  const legal = await page.textContent('.legal');
  check(r, '法的表示にコラボの相棒・three.js・フォントが出る', ['龍惺ろたん', 'three.js', 'Yusei Magic', 'あなたのもの'].every(t => legal.includes(t)));
  await page.screenshot({ path: OUT + 'smoke-legal.png' });
  await page.evaluate(() => { const s = document.querySelector('.sheet'); s.scrollTop = s.scrollHeight; });
  await page.screenshot({ path: OUT + 'smoke-legal-end.png' });
  await page.click('[data-act="back"]'); await wait(200);
  check(r, '法的表示から設定にもどれる', !!(await page.locator('[data-act="legal"]').count()));
  await page.click('.sheet-close');

  // 見本を見せる：ポスターを、紙に描いた絵の写真から描いてもらう（設計書 2.5）
  await page.click('[data-page="room"]'); await wait(300);
  await page.click('[data-a="remodel"]'); await wait(200);
  await page.click('[data-act="poster"]'); await wait(200);
  await page.click('[data-act="new"]'); await wait(200);
  await page.click('[data-act="pen"]'); await wait(200);
  check(r, '魔法のペンの一覧の先頭に「見本を見せる」がある', (await page.locator('.pen-grid > :first-child').getAttribute('data-act')) === 'sample');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act="sample"]')]);
  await chooser.setFiles(new URL('./fixtures/sample-paper.jpg', import.meta.url).pathname);
  await page.waitForSelector('[data-act="white"]', { timeout: 6000 });
  const src0 = await page.getAttribute('.sheet .paper img', 'src');
  await page.click('[data-act="white"]'); await wait(200);
  const src1 = await page.getAttribute('.sheet .paper img', 'src');
  check(r, '見本の描き上がりで「白いところを消す」を切り替えられる', src0 !== src1 && (await page.getAttribute('[data-act="white"]', 'aria-pressed')) === 'true');
  check(r, '見本の描き上がりにも「自分で描き直す」はない', !(await page.locator('[data-act="redraw"]').count()));
  await page.screenshot({ path: OUT + 'smoke-sample.png' });
  await page.click('[data-act="ok"]'); await wait(400);
  // 自分で描いたポスターなら相棒が「きみの絵だ！」と言う。見本はペンの絵なので言わない
  check(r, '見本から描いた絵は、魔法のペンの絵として扱う', !(await page.textContent('#bubble-pet')).includes('きみの絵'));

  // スケッチブック：自分で描いたポスターは保存できる。魔法のペンの相棒は保存できない（設計書 2.6・2.7）
  await page.click('[data-page="room"]'); await wait(300);
  await page.click('[data-a="remodel"]'); await wait(200);
  await page.click('[data-act="poster"]'); await wait(200);
  await page.click('[data-act="new"]'); await wait(200);
  await page.click('[data-act="self"]'); await page.waitForSelector('#editor:not([hidden]) .ed-canvas');
  { const b = await page.locator('.ed-canvas').boundingBox();
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3); await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(b.x + b.width * (0.3 + k * 0.04), b.y + b.height * (0.3 + k * 0.03));
    await page.mouse.up(); }
  await page.click('[data-ed="ok"]'); await wait(500);
  await page.click('#sketchbook-btn'); await wait(300);
  const items = await page.locator('.sketch-grid .pen-item').count();
  check(r, 'スケッチブックに、これまでの絵が並ぶ', items >= 2, `${items} 枚`);
  // 描いた時刻の古い順（設計書 2.6）：最初に迎えた相棒が先頭、最後に自分で描いたポスターが最後
  check(r, 'スケッチブックは古い順（先頭はいまの相棒、魔法のペンの子なので印はない）', (await page.textContent('.sketch-grid .pen-item:first-child')).includes('いまの相棒') && !(await page.locator('.sketch-grid .pen-item:first-child .self-mark').count()));
  check(r, 'スケッチブックの最後は、最後に描いたポスター（自分で描いた印つき）', (await page.textContent('.sketch-grid .pen-item:last-child')).includes('かざっている') && await page.locator('.sketch-grid .pen-item:last-child .self-mark').count());
  await page.click('.sketch-grid .pen-item:first-child'); await wait(200);
  check(r, '魔法のペンの絵は保存・共有できない', !(await page.locator('[data-act="save"], [data-act="share"]').count()) && (await page.textContent('.sheet')).includes('保存・共有できません'));
  await page.click('[data-act="back"]'); await wait(200);
  check(r, '自分で描いた絵には、ペンの印がつく', await page.locator('.sketch-grid .pen-item', { hasText: 'ポスター' }).locator('.self-mark').count());
  await page.locator('.sketch-grid .pen-item', { hasText: 'ポスター' }).filter({ has: page.locator('.self-mark') }).first().click(); await wait(200);
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('[data-act="save"]')]);
  check(r, '自分で描いた絵は、背景が透明な画像として保存できる', /\.png$/.test(download.suggestedFilename()), download.suggestedFilename());
  await page.screenshot({ path: OUT + 'smoke-sketch.png' });
  await page.click('[data-act="back"]'); await wait(200);
  await page.screenshot({ path: OUT + 'smoke-sketchbook.png' });
  await page.click('.sheet-close'); await wait(200);

  // ポスター：描いたものはためておき、どれを飾るか選ぶ（設計書 3.9）。いまは見本のポスターと自分で描いたポスターの2枚
  await page.click('[data-a="remodel"]'); await wait(200);
  await page.click('[data-act="poster"]'); await wait(200);
  check(r, '描いたポスターが2枚とも残っている', await page.locator('.pen-grid [data-act="hang"]').count() === 2);
  check(r, '最後に描いたポスターを飾っている（先頭・自分で描いた印つき）', await page.locator('.pen-grid [data-act="hang"]:first-child.on .self-mark').count());
  await page.click('.pen-grid [data-act="hang"]:nth-child(2)'); await wait(300);
  await page.click('[data-a="remodel"]'); await wait(200); await page.click('[data-act="poster"]'); await wait(200);
  check(r, '前のポスターに飾り替えられる', await page.locator('.pen-grid [data-act="hang"]:nth-child(2).on').count());
  await page.click('[data-act="off"]'); await wait(300);
  await page.click('[data-a="remodel"]'); await wait(200); await page.click('[data-act="poster"]'); await wait(200);
  check(r, 'はずすと何も飾らず、2枚とも残る', !(await page.locator('.pen-grid .on').count()) && await page.locator('.pen-grid [data-act="hang"]').count() === 2);
  await page.screenshot({ path: OUT + 'smoke-posters.png' });
  await page.click('.sheet-close'); await wait(200);

  // 魔法のペンの子：はじめの3日間は描き直せる。描き上がりに「自分で描き直す」はない。4日目からは手直しも出ない（設計書 2.7）
  await page.click('[data-page="room"]'); await wait(300);
  await page.click('#pet-card'); await wait(200);
  check(r, 'はじめの3日間は「描き直す」が出る', await page.locator('[data-act="redraw"]').count());
  await page.click('[data-act="redraw"]'); await wait(200);
  await page.click('[data-act="pen"]'); await page.click('[data-act="pick"][data-i="5"]');
  await page.waitForSelector('[data-act="ok"]', { timeout: 5000 });
  check(r, '魔法のペンの描き上がりに「自分で描き直す」がない', !(await page.locator('[data-act="redraw"]').count()) && await page.locator('[data-act="back"]').count());
  await page.click('[data-act="ok"]'); await wait(400);
  for (let i = 0; i < 3; i++) { await page.click('#settings'); await wait(150); await page.click('details.debug summary'); await page.click('[data-act="dbg-day"]'); await wait(250); }
  await page.click('#pet-card'); await wait(200);
  check(r, '4日目からは、魔法のペンの子に手直しも描き直しも出ない', !(await page.locator('[data-act="touchup"], [data-act="redraw"]').count()) && (await page.textContent('.sheet')).includes('手直しできません'));
  await page.click('.sheet-close'); await wait(200);

  // 気持ち：よごれるとしょんぼり、理由のアイコンが出る（設計書 3.8）
  await page.click('#settings'); await wait(200);
  await page.click('details.debug summary'); await page.click('[data-act="dbg-dirty"]'); await wait(1300);
  check(r, 'よごれると「しょんぼり」と理由が出る', (await page.textContent('#pet-card .feel')) === 'しょんぼり' && (await page.textContent('#pet-card .needs')).includes('よごれている'));
  check(r, '3Dの相棒も「しょんぼり」になる', (await page.getAttribute('#world', 'data-feeling')) === 'down');
  await page.screenshot({ path: OUT + 'smoke-feeling.png' });

  // セーブできないとき：起動時と同じ知らせ（できることの一覧）と、設定ボタンの印。戻すと印が消える（設計書 2.5）
  await page.click('#settings'); await wait(200);
  await page.click('details.debug summary'); await page.click('[data-act="dbg-savefail"]'); await wait(400);
  check(r, 'セーブできないと、できることを添えて知らせる', (await page.textContent('.sheet')).includes('保存できません') && (await page.locator('.sheet .tips li').count()) >= 3);
  await page.screenshot({ path: OUT + 'smoke-savefail.png' });
  await page.click('[data-act="ok"]'); await wait(200);
  check(r, 'セーブできない間は、設定ボタンに印', await page.locator('#settings.warn').count());
  await page.click('#settings'); await wait(200);
  check(r, '設定に「セーブできていません」と出る', await page.locator('.save-warn').count());
  await page.click('details.debug summary'); await page.click('[data-act="dbg-savefail"]'); await wait(400);
  check(r, 'セーブできるようになると印が消える', !(await page.locator('#settings.warn').count()));
  await page.click('.sheet-close');

  // 開発用：お別れの直前にする（知らせの残り秒数が数秒になる）
  await page.click('#settings'); await wait(200);
  await page.click('details.debug summary'); await page.click('[data-act="dbg-gone"]'); await wait(400);
  const left = +((await page.textContent('#alert')).match(/あと(\d+)秒/) || [])[1];
  check(r, '「お別れの直前にする」で、残りが数秒になる', left > 0 && left <= 5, `あと${left}秒`);

  // 開発用：逃げた状態 → 迎えに行く → やめる
  await page.click('[data-page="room"]'); await wait(300);
  await page.click('#settings'); await wait(200);
  await page.click('details.debug summary'); await page.click('[data-act="dbg-escape"]'); await wait(400);
  check(r, '逃げると知らせが出る', await page.locator('#alert:not([hidden])').count());
  check(r, '逃げている間は、気持ちではなく「外に出ている」', (await page.textContent('#pet-card .feel')) === '外に出ている');
  await page.click('#alert [data-a="chase"]');
  await page.waitForSelector('#editor:not([hidden]) .mg-canvas');
  check(r, '迎えに行くが始まる', (await page.textContent('.ed-title')).includes('迎えに行く'));
  await page.click('[data-mg="quit"]');
  await page.screenshot({ path: OUT + 'smoke-end.png' });
} catch (e) {
  check(r, '途中で止まらない', false, e.message.split('\n')[0]);
  await page.screenshot({ path: OUT + 'smoke-error.png' });
}
await close();
finish(r, errors);
