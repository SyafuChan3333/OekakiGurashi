// 通しプレイ：起動 → 相棒を迎える → おへや → カフェで1人に出す → コンビニ → 設定（セーブ）→ ハラハラの出来事
import { fileURLToPath } from 'node:url';
import { open, passSplash, check, finish, selfContained, waitForPage, OUT } from './helpers.mjs';

const { page, errors, close } = await open({ query: '?debug' });
const r = [];
const modelWarnings = []; page.on('console', m => { if (m.text().includes('家具のモデルが読めない')) modelWarnings.push(m.text()); }); // scene.js が外のファイルの家具を読めなかったときの知らせ
// 待ち方（CLAUDE.md「テスト」）：各行の終わりに、本当は何を待っているかを書いている
// waitForModalSelector(sel)：ポップアップが開いて、中に sel がある（ポップアップの中身は開くたびに入れ替わるので、その画面にしかないものを選ぶ）
// waitForModalClosed()：ポップアップが閉じる
// wait(ミリ秒)：秒数で待つ暫定の待ち方。場所の切り替え（3D の作り直し）とミニゲームの中だけに残している
// 起動の完了は passSplash（helpers.mjs）が body[data-ready] で待つ
const wait = ms => page.waitForTimeout(ms);
const waitForModalSelector = sel => page.waitForSelector(`#modal-root:not([hidden]) ${sel}`);
const waitForModalClosed = () => page.waitForSelector('#modal-root', { state: 'hidden' });
// おでかけ（設計書 3.7）：おへやの「おでかけ」→ 行き先を選ぶ。おうちに帰ると時間帯が進む
const goOut = async place => {
  await page.click('[data-a="outing"]'); await waitForModalSelector(`[data-act="${place}"]`); // 待つ：おでかけのポップアップが開く
  await page.click(`[data-act="${place}"]`); await page.waitForSelector('#place-bar:not([hidden])'); // 待つ：おでかけ先に移り、「おうちに帰る」が出る
};
const goHome = async () => {
  if (await page.locator('#place-bar:not([hidden])').count()) await page.click('#go-home');
  await page.waitForSelector('#place-bar', { state: 'hidden' }); // 待つ：おへやに戻り、「おうちに帰る」が消える
};
// コインの残高：表示は 1,234 のようにカンマ区切りなので、数として読むときは必ずこれを通す
const parseCoinAmount = selfContained(coinStr => Number(coinStr.replace(/,/g, '')));
const readCoins = async () => parseCoinAmount(await page.textContent('#coins'));
// 待つ：コインの残高が n より増える（ページの中でも parseCoinAmount で読む）
const coinsAbove = selfContained((parse, n) => parse(document.querySelector('#coins').textContent) > n);
const waitForCoinsAbove = n => waitForPage(page, coinsAbove, parseCoinAmount, n);
// 絵の src が、前の値から変わった
// その名前のファイルを読み込み始めたか（BGM など）
const loaded = selfContained(name => performance.getEntriesByType('resource').some(e => e.name.includes(name)));
const srcChanged = selfContained((sel, before) => document.querySelector(sel)?.getAttribute('src') !== before);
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
  // 外のファイル（glTF）の家具（試し。設計書 3.17）：ピンクのイス（アトリエにある）を、ゲームと同じ部品（同梱の GLTFLoader と import map）で読める
  const chairMeshes = await page.evaluate(async () => {
    const { GLTFLoader } = await import('/vendor/addons/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync('assets/models/pink-chair.glb'); // 待つ：イスのファイルを読み終わる
    let n = 0; gltf.scene.traverse(o => { if (o.isMesh) n++; }); return n;
  });
  check(r, '外のファイルの家具（ピンクのイス）が読め、元のファイルの部品（7つ）がそろっている', chairMeshes === 7 && !modelWarnings.length, `部品 ${chairMeshes}`); // 書き出しで部品が抜けたことがある（art/models/README.md）
  { // 短い知らせは、画面に余裕があれば1行で出る（幅が画面の半分に縮んで、折り返さない）
    const [one, short] = await page.evaluate(async () => {
      const { toast } = await import('/js/ui.js'), t = document.getElementById('toast');
      toast('あ'); const one = t.offsetHeight;
      toast('自分で描いた新作！ ボーナス +80'); return [one, t.offsetHeight];
    });
    check(r, '短い知らせは1行で出る', short === one, `高さ ${one} → ${short}`);
  }
  check(r, '相棒が話している間は、3Dの相棒が口パク（揺れ）する', (await page.getAttribute('#world', 'data-talking')) === '1');
  check(r, 'タップのあと、おへやの BGM を読み込む', await page.evaluate(() => performance.getEntriesByType('resource').some(e => e.name.includes('nohohonkissa.mp3'))));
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
  // お客さまと頼む種類はランダムなので（設計書 3.19）、並びをセーブに書いてから開き直し、はな（甘いもの）→ そら（飲みもの）にそろえる
  await page.evaluate(async () => {
    const S = await import('/js/store.js');
    const s = await S.load();
    s.cafe.queue = [{ no: s.cafe.guestNo, guest: 'hana', wants: 'sweet' }, { no: s.cafe.guestNo + 1, guest: 'sora', wants: 'drink' }];
    s.cafe.fame = 9; s.cafe.talkIn = 1; // あと1つで評判の段階 1。「よい」で出すと段階が上がり、次のお客さまに進むと相棒がひとこと言う（設計書 3.19）
    await S.save(s);
  });
  await page.reload(); await passSplash(page); await page.waitForSelector('#pet-card'); // 待つ：開き直して、おへやが開く
  check(r, '朝は、日数の横に「朝」と出て、おやすみのボタンがある', (await page.textContent('#day')).endsWith('・朝') && await page.locator('#sleep-btn:not([hidden])').count());
  check(r, '朝は、おやすみのボタンは光らない', !(await page.locator('#sleep-btn.bedtime').count()));
  check(r, 'おへやに場所の切り替えのタブはない（おでかけから行く）', !(await page.locator('[data-page]').count()) && await page.locator('[data-a="outing"]').count());
  await goOut('cafe'); await wait(500); // 待つ：カフェの3Dを作り直し、お客さまが並ぶ（暫定：秒数）
  await waitForPage(page, loaded, 'hinatabokko.mp3'); // 待つ：おでかけの BGM の読み込みが始まる
  check(r, 'おでかけ先（カフェ）では、おでかけの BGM（日向ぼっこ）を読み込む', true);
  check(r, 'おでかけ中は、おやすみのボタンが出ない', !(await page.locator('#sleep-btn:not([hidden])').count()));
  check(r, 'カフェの奥の席に、待っているお客さまと頼みたい種類の吹き出し（小さな店は1人）', (await page.getAttribute('#world', 'data-waiting')) === '1');
  await page.click('[data-a="store"]'); await waitForModalSelector('[data-act="expand"]'); // 待つ：お店の模様替えのポップアップが開く
  check(r, 'お店の模様替えに、カフェの置き場所（壁と小）が並ぶ', await page.locator('[data-act="slot"][data-id="cafe_wall1"]').count() && await page.locator('[data-act="slot"][data-id="cafe_small1"]').count());
  await page.click('[data-act="expand"]'); await page.locator('.sheet h2', { hasText: 'お店を広げる' }).waitFor(); // 待つ：お店を広げるポップアップに切り替わる
  check(r, '「お店」は、お店の模様替えから広げる画面へ進める', true);
  await page.click('.sheet-close'); await waitForModalClosed(); // 待つ：ポップアップが閉じる
  await page.click('[data-a="menu"]'); await waitForModalSelector('[data-act="new"]'); // 待つ：メニューのポップアップが開く
  await page.click('[data-act="new"]'); await waitForModalSelector('[data-act="pen"]'); // 待つ：描き方を選ぶポップアップが開く
  await page.click('[data-act="pen"]'); await waitForModalSelector('[data-act="pick"]'); // 待つ：魔法のペンの絵の一覧が開く
  await page.locator('[data-act="pick"]').first().click();
  await page.waitForSelector('[data-act="ok"]'); await page.click('[data-act="ok"]'); await waitForModalSelector('#dish-name'); // 待つ：描き上がり → 料理の名前と種類の画面が開く
  await page.click('[data-act="ok"]'); await waitForModalClosed(); // 待つ：料理がメニューに入り、ポップアップが閉じる
  await page.click('[data-a="cook"]');
  await page.waitForSelector('#editor:not([hidden]) .mg-canvas');
  const title = await page.textContent('.ed-title');
  check(r, '甘いものは「飾る」', title.endsWith('飾る'), title);
  const b = await page.locator('.mg-canvas').boundingBox();
  for (const [x, y] of [[200, 150], [260, 120], [320, 160], [220, 240], [290, 250], [256, 190]]) { await page.mouse.click(b.x + x / 512 * b.width, b.y + y / 512 * b.height); await wait(120); } // 待つ：タップが反映され、飾りが置かれる（暫定：秒数）
  await page.waitForSelector('.mg-ok', { timeout: 5000 });
  await page.click('.mg-ok'); await page.waitForSelector('#editor', { state: 'hidden' }); // 待つ：ミニゲームが閉じ、できた料理が相棒の手に渡る
  const before = await readCoins();
  await page.click('[data-a="serve"]'); await waitForCoinsAbove(before); // 待つ：出したあとの処理（コインが増える）
  const after = await readCoins();
  check(r, '出すとコインが増える', after > before, `${before} → ${after}`);
  await page.waitForSelector('.fame-star', { state: 'attached', timeout: 3000 }); // 待つ：飾るはいつも「よい」なので、評判が上がった印（星）が出る（設計書 3.19）
  check(r, '出来ばえ「よい」で出すと、評判が上がった印（星）が出る', true);
  await page.waitForSelector('#toast.praise.show svg', { timeout: 3000 }); // 待つ：評判の段階が上がった知らせ（黄色に星）が出る
  check(r, '評判の段階が上がると、ほめる知らせが出る', (await page.textContent('#toast')).startsWith('お店の評判が上がった！'));
  await page.screenshot({ path: OUT + 'smoke-fame-up.png' });
  await page.screenshot({ path: OUT + 'smoke-fame.png' });
  check(r, '出したあとは「つぎのお客さま」が出る', await page.locator('#next-guest:not([hidden])').count());
  await page.click('#next-guest', { force: true }); // 押すとすぐ、前のお客さまの吹き出しが消える（次のお客さまは歩き始めていて、まだ席に着いていない）
  check(r, '次のお客さまは、歩いている間は話さない', !(await page.locator('#bubble-guest:not([hidden])').count()));
  await page.locator('#bubble-pet:not([hidden])', { hasText: '最近お客さん多くない' }).waitFor({ timeout: 3000 }); // 待つ：お客さまが入れ替わる間に、相棒がひとこと言う（評判の段階 1 のひとこと）
  check(r, '評判が上がると、次のお客さまに進むときに相棒がひとこと言う', true);
  await page.screenshot({ path: OUT + 'smoke-pet-talk.png' });
  await page.waitForSelector('#bubble-guest:not([hidden])', { timeout: 5000 }); // 待つ：次のお客さまが席に着いて話し始める（scene.js の GUEST_MOVE で約0.75秒）
  check(r, '次のお客さまは、席に着いたら話し始める', await page.locator('#bubble-guest:not([hidden])').count());

  // 待たせすぎ：お客さまがひとこと言って、少ししたら注文のセリフに戻る（設計書 4.4）
  await page.click('#settings'); await waitForModalSelector('details.debug'); // 待つ：設定のポップアップが開く
  await page.click('details.debug summary'); await page.click('[data-act="dbg-wait"]'); await waitForModalClosed(); // 待つ：ポップアップが閉じる
  await page.locator('#bubble-guest', { hasText: 'のど、ひりひり' }).waitFor({ timeout: 5000 }); // 待つ：1秒ごとの時計が進み、待ちすぎのひとことが出る
  check(r, '待たせすぎると、お客さまがひとこと言う', true);
  await page.locator('#bubble-guest', { hasText: 'のど、からから' }).waitFor({ timeout: 6000 }); // 待つ：少ししたら注文のセリフに戻る（4秒）
  check(r, '少ししたら、注文のセリフに戻る', true);

  // コンビニ
  await goHome();
  check(r, 'カフェから帰ると、昼になる', (await page.textContent('#day')).endsWith('・昼'));
  await page.click('#sleep-btn'); await waitForModalSelector('[data-act="ok"]'); // 待つ：おやすみの確かめが開く
  check(r, '昼におやすみを押すと、まだおでかけできることを言う', (await page.textContent('.sheet h2')).includes('まだおでかけできる'));
  await page.click('.sheet-close'); await waitForModalClosed(); // 待つ：ポップアップが閉じる
  await goOut('shop'); await wait(400); // 待つ：コンビニの3Dを作り直す（暫定：秒数）
  await page.click('[data-a="buy"]'); await waitForModalSelector('[data-act="buy"]'); // 待つ：買うポップアップが開く
  check(r, 'コンビニで商品が並ぶ', await page.locator('[data-act="buy"]').count() > 0);
  await page.click('.sheet-close');

  // 設定：セーブの書き出しと読み込み
  await page.click('#settings'); await waitForModalSelector('[data-act="export"]'); // 待つ：設定のポップアップが開く
  { const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('[data-act="export"]')]); // 待つ：zip のダウンロードが始まる
    check(r, 'セーブを zip のファイルで書き出せる（設計書 3.18。中身は tests/save.mjs で確かめる）', /^oekaki-kurashi-save-\d{8}-\d{4}\.zip$/.test(download.suggestedFilename()), download.suggestedFilename()); }
  await waitForModalSelector('[data-act="ok"]'); await page.click('[data-act="ok"]'); await waitForModalClosed(); // 待つ：書き出したことの知らせが開く → 閉じる

  // 設定 → 法的表示：コラボの相棒と、ライブラリ・フォントなどが並び、もどれる
  await page.click('#settings'); await waitForModalSelector('[data-act="legal"]'); // 待つ：設定のポップアップが開く
  await page.screenshot({ path: OUT + 'smoke-settings.png' });
  check(r, '設定に BGM と効果音の音量がある', (await page.locator('#vol-bgm').count()) && (await page.locator('#vol-se').count()));
  await page.fill('#vol-bgm', '0.2'); // 音量は入力したその場で反映される（待つものはない）
  await page.click('[data-act="legal"]'); await waitForModalSelector('.legal'); // 待つ：法的表示が開く
  const legal = await page.textContent('.legal');
  check(r, '法的表示にコラボの相棒・three.js・フォントが出る', ['龍惺ろたん', 'three.js', 'Yusei Magic', 'あなたのもの'].every(t => legal.includes(t)));
  await page.screenshot({ path: OUT + 'smoke-legal.png' });
  await page.evaluate(() => { const s = document.querySelector('.sheet'); s.scrollTop = s.scrollHeight; });
  await page.screenshot({ path: OUT + 'smoke-legal-end.png' });
  await page.click('[data-act="back"]'); await waitForModalSelector('[data-act="legal"]'); // 待つ：設定に戻る
  check(r, '法的表示から設定にもどれる', !!(await page.locator('[data-act="legal"]').count()));
  await page.click('.sheet-close');

  // 見本を見せる：ポスターを、紙に描いた絵の写真から描いてもらう（設計書 2.5）
  await goHome();
  check(r, 'コンビニから帰ると、夕方になる', (await page.textContent('#day')).endsWith('・夕方'));
  check(r, '夕方は、おやすみのボタンが月の色で光る', await page.locator('#sleep-btn.bedtime').count());
  await page.click('[data-a="outing"]'); await page.locator('#bubble-pet', { hasText: 'また明日' }).waitFor(); // 待つ：相棒が「また明日ね」と言う
  check(r, '夕方はおでかけできず、相棒が「また明日ね」と言う', !(await page.locator('#modal-root:not([hidden])').count()));
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="slot"][data-id="wall1"]'); // 待つ：お部屋（模様替え）のポップアップが開く
  await page.click('[data-act="slot"][data-id="wall1"]'); await waitForModalSelector('[data-act="new"]'); // 待つ：ポスターの一覧が開く
  await page.click('[data-act="new"]'); await waitForModalSelector('[data-act="pen"]'); // 待つ：描き方を選ぶポップアップが開く
  await page.click('[data-act="pen"]'); await waitForModalSelector('[data-act="sample"]'); // 待つ：魔法のペンの絵の一覧が開く
  check(r, '魔法のペンの一覧の先頭に「見本を見せる」がある', (await page.locator('.pen-grid > :first-child').getAttribute('data-act')) === 'sample');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act="sample"]')]);
  await chooser.setFiles(fileURLToPath(new URL('./fixtures/sample-paper.jpg', import.meta.url)));
  await page.waitForSelector('[data-act="white"]', { timeout: 6000 });
  const src0 = await page.getAttribute('.sheet .paper img', 'src');
  await page.click('[data-act="white"]'); await waitForPage(page, srcChanged, '.sheet .paper img', src0); // 待つ：白いところを消した絵ができる
  const src1 = await page.getAttribute('.sheet .paper img', 'src');
  check(r, '見本の描き上がりで「白いところを消す」を切り替えられる', src0 !== src1 && (await page.getAttribute('[data-act="white"]', 'aria-pressed')) === 'true');
  check(r, '見本の描き上がりにも「自分で描き直す」はない', !(await page.locator('[data-act="redraw"]').count()));
  await page.screenshot({ path: OUT + 'smoke-sample.png' });
  await page.click('[data-act="ok"]'); await waitForModalClosed(); // 待つ：ポスターを飾ってポップアップが閉じる
  // 自分で描いたポスターなら相棒が「きみの絵だ！」と言う。見本はペンの絵なので言わない
  check(r, '見本から描いた絵は、魔法のペンの絵として扱う', !(await page.textContent('#bubble-pet')).includes('きみの絵'));

  // スケッチブック：自分で描いたポスターは保存できる。魔法のペンの相棒は保存できない（設計書 2.6・2.7）
  await goHome(); // おへやにいるまま（念のため）
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="slot"][data-id="wall1"]'); // 待つ：お部屋（模様替え）のポップアップが開く
  await page.click('[data-act="slot"][data-id="wall1"]'); await waitForModalSelector('[data-act="new"]'); // 待つ：ポスターの一覧が開く
  await page.click('[data-act="new"]'); await waitForModalSelector('[data-act="self"]'); // 待つ：描き方を選ぶポップアップが開く
  await page.click('[data-act="self"]'); await page.waitForSelector('#editor:not([hidden]) .ed-line');
  { const b = await page.locator('.ed-line').boundingBox();
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3); await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(b.x + b.width * (0.3 + k * 0.04), b.y + b.height * (0.3 + k * 0.03));
    await page.mouse.up(); }
  // 描く／塗る（設計書 3.16）：塗るに切り替えると、タブと枠が塗るの色になり、はじめてだけひとことが出る
  check(r, 'エディタは「描く」から始まる', await page.locator('.ed-paper.mode-draw .ed-tab.on', { hasText: '描く' }).count());
  await page.click('[data-ed="mode-paint"]');
  check(r, '「塗る」に切り替えると、タブと枠が塗るになり、はじめてだけひとことが出る', await page.locator('.ed-paper.mode-paint .ed-tab.on', { hasText: '塗る' }).count() && await page.locator('.ed-hint:not([hidden])').count());
  { const b = await page.locator('.ed-line').boundingBox();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.6); await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(b.x + b.width * (0.5 + k * 0.03), b.y + b.height * 0.6);
    await page.mouse.up(); }
  // 左右対称・うすく（設計書 3.16）：対称にして左側に描くと、右側にも描かれる。うすくは描くのときだけ出る
  await page.click('[data-ed="mode-draw"]');
  check(r, '「うすく」は描くのときだけ出る', await page.locator('[data-ed="dim"]:not([hidden])').count());
  await page.click('[data-ed="dim"]');
  check(r, '「うすく」を押すと、下の色の層がうすくなる', await page.locator('.ed-stack.dim').count());
  await page.click('[data-ed="mode-paint"]');
  check(r, '塗るに切り替えると「うすく」は消えて、ふつうに戻る', !(await page.locator('.ed-stack.dim').count()) && await page.locator('[data-ed="dim"][hidden]').count());
  await page.click('[data-ed="mode-draw"]'); await page.click('[data-ed="mirror"]');
  { const b = await page.locator('.ed-line').boundingBox();
    await page.mouse.move(b.x + b.width * 0.1, b.y + b.height * 0.85); await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(b.x + b.width * (0.1 + k * 0.03), b.y + b.height * 0.85);
    await page.mouse.up(); }
  { const right = await page.evaluate(() => { const d = document.querySelector('.ed-line').getContext('2d').getImageData(512 - 160, 420, 120, 20).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 10; return n; });
    check(r, '左右対称にして左に描くと、右側にも同じ線が描かれる', right > 100, `右側 ${right} 点`); }
  await page.click('[data-ed="mirror"]');
  // 塗りつぶし（設計書 3.16）：描くで四角を描き、塗りつぶしで中を押すと、中だけ塗るの層に塗られる（自動で「塗る」になる）
  await page.click('[data-ed="mode-draw"]');
  { const b = await page.locator('.ed-line').boundingBox(), at = (x, y) => [b.x + b.width * x, b.y + b.height * y];
    for (const [x0, y0, x1, y1] of [[0.55, 0.1, 0.9, 0.1], [0.9, 0.1, 0.9, 0.4], [0.9, 0.4, 0.55, 0.4], [0.55, 0.4, 0.55, 0.1]]) {
      await page.mouse.move(...at(x0, y0)); await page.mouse.down();
      for (let k = 1; k <= 8; k++) await page.mouse.move(...at(x0 + (x1 - x0) * k / 8, y0 + (y1 - y0) * k / 8));
      await page.mouse.up();
    }
    check(r, '描くのときは、塗りつぶしを押せない', await page.locator('[data-ed="tool-fill"]:disabled').count());
    await page.click('[data-ed="mode-paint"]');
    await page.click('[data-color="#5f8fc4"]'); await page.click('[data-ed="tool-fill"]');
    check(r, '塗るのときは、塗りつぶしを選べる', await page.locator('[data-ed="tool-fill"].on').count());
    await page.mouse.click(...at(0.72, 0.25)); }
  { const [inside, outside] = await page.evaluate(() => {
      const d = document.querySelector('.ed-color').getContext('2d').getImageData(0, 0, 512, 512).data;
      const blue = (x, y) => { const j = (Math.floor(y) * 512 + Math.floor(x)) * 4; return d[j + 3] > 200 && d[j + 2] > 180 && d[j] < 120; };
      let i = 0, o = 0;
      for (let y = 70; y < 190; y += 4) for (let x = 300; x < 440; x += 4) i += blue(x, y);
      for (let y = 260; y < 500; y += 4) for (let x = 10; x < 500; x += 4) o += blue(x, y);
      return [i, o]; });
    check(r, '塗りつぶしは、線で囲んだ中だけを塗る', inside > 900 && outside === 0, `中 ${inside}・外 ${outside}`); }
  await page.click('[data-ed="ok"]'); await page.waitForSelector('#editor', { state: 'hidden' }); // 待つ：描いた絵の取り込み（お絵かきが閉じて、ポスターを飾る）
  await page.click('#sketchbook-btn'); await waitForModalSelector('.sketch-grid .pen-item'); // 待つ：スケッチブックが開く
  const items = await page.locator('.sketch-grid .pen-item').count();
  check(r, 'スケッチブックに、これまでの絵が並ぶ', items >= 2, `${items} 枚`);
  // 描いた時刻の古い順（設計書 2.6）：最初に迎えた相棒が先頭、最後に自分で描いたポスターが最後
  check(r, 'スケッチブックは古い順（先頭はいまの相棒、魔法のペンの子なので印はない）', (await page.textContent('.sketch-grid .pen-item:first-child')).includes('いまの相棒') && !(await page.locator('.sketch-grid .pen-item:first-child .self-mark').count()));
  check(r, 'スケッチブックの最後は、最後に描いたポスター（自分で描いた印つき）', (await page.textContent('.sketch-grid .pen-item:last-child')).includes('かざっている') && await page.locator('.sketch-grid .pen-item:last-child .self-mark').count());
  await page.click('.sketch-grid .pen-item:first-child'); await waitForModalSelector('[data-act="back"]'); // 待つ：絵の詳しい画面が開く
  check(r, '魔法のペンの絵は保存・共有できない', !(await page.locator('[data-act="save"], [data-act="share"]').count()) && (await page.textContent('.sheet')).includes('保存・共有できません'));
  await page.click('[data-act="back"]'); await waitForModalSelector('.sketch-grid'); // 待つ：スケッチブックの一覧に戻る
  check(r, '自分で描いた絵には、ペンの印がつく', await page.locator('.sketch-grid .pen-item', { hasText: 'ポスター' }).locator('.self-mark').count());
  await page.locator('.sketch-grid .pen-item', { hasText: 'ポスター' }).filter({ has: page.locator('.self-mark') }).first().click(); await waitForModalSelector('[data-act="save"]'); // 待つ：絵の詳しい画面が開く
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('[data-act="save"]')]);
  check(r, '自分で描いた絵は、背景が透明な画像として保存できる', /\.png$/.test(download.suggestedFilename()), download.suggestedFilename());
  { const fs = await import('node:fs'), head = fs.readFileSync(await download.path()).subarray(1, 4).toString();
    check(r, '保存する画像は、WebP で持っている絵も PNG にして出す（設計書 3.18）', head === 'PNG', head); }
  // 描いた絵は WebP にして、セーブ本体とは別に images に置く（設計書 3.18）。セーブは描いたあとの自動保存で済んでいる
  { const types = await page.evaluate(() => new Promise((res, rej) => { const q = indexedDB.open('oekaki-kurashi-v2'); q.onerror = () => rej(q.error);
      q.onsuccess = () => { const g = q.result.transaction('images').objectStore('images').getAll(); g.onsuccess = () => { q.result.close(); res(g.result.map(b => b.type)); }; }; }));
    check(r, '自分で描いた絵は WebP で、セーブ本体とは別に保存される', types.includes('image/webp'), types.join()); }
  await page.screenshot({ path: OUT + 'smoke-sketch.png' });
  await page.click('[data-act="back"]'); await waitForModalSelector('.sketch-grid'); // 待つ：スケッチブックの一覧に戻る
  await page.screenshot({ path: OUT + 'smoke-sketchbook.png' });
  await page.click('.sheet-close'); await waitForModalClosed(); // 待つ：ポップアップが閉じる

  // ポスター：描いたものはためておき、どれを飾るか選ぶ（設計書 3.9）。いまは見本のポスターと自分で描いたポスターの2枚
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="slot"][data-id="wall1"]'); // 待つ：お部屋（模様替え）のポップアップが開く
  await page.click('[data-act="slot"][data-id="wall1"]'); await waitForModalSelector('.pen-grid [data-act="put"]'); // 待つ：ポスターの一覧が開く
  check(r, '描いたポスターが2枚とも残っている', await page.locator('.pen-grid [data-act="put"]').count() === 2);
  check(r, '最後に描いたポスターを飾っている（先頭・自分で描いた印つき）', await page.locator('.pen-grid [data-act="put"]:first-child.on .self-mark').count());
  await page.click('.pen-grid [data-act="put"]:nth-child(2)'); await waitForModalClosed(); // 待つ：飾り替えが反映され、ポップアップが閉じる
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="slot"][data-id="wall1"]'); await page.click('[data-act="slot"][data-id="wall1"]'); await waitForModalSelector('.pen-grid'); // 待つ：お部屋のポップアップ → ポスターの一覧が開く
  check(r, '前のポスターに飾り替えられる', await page.locator('.pen-grid [data-act="put"]:nth-child(2).on').count());
  await page.click('[data-act="off"]'); await waitForModalClosed(); // 待つ：はずすのが反映され、ポップアップが閉じる
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="slot"][data-id="wall1"]'); await page.click('[data-act="slot"][data-id="wall1"]'); await waitForModalSelector('.pen-grid'); // 待つ：お部屋のポップアップ → ポスターの一覧が開く
  check(r, 'はずすと何も飾らず、2枚とも残る', !(await page.locator('.pen-grid .on').count()) && await page.locator('.pen-grid [data-act="put"]').count() === 2);
  await page.screenshot({ path: OUT + 'smoke-posters.png' });
  await page.click('.sheet-close'); await waitForModalClosed(); // 待つ：ポップアップが閉じる

  // 置き場所（設計書 3.12）：和室のちゃぶ台の上（小）に、魔法のペンの飾りを置く。小の一覧には小の絵だけが出る
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="slot"][data-id="small1"]'); // 待つ：お部屋（模様替え）のポップアップが開く
  check(r, '和室の模様替えに、置き場所が3つ出る', await page.locator('[data-act="slot"]').count() === 3);
  await page.click('[data-act="slot"][data-id="small1"]'); await waitForModalSelector('[data-act="new"]'); // 待つ：ちゃぶ台の上の一覧が開く
  await page.click('[data-act="new"]'); await waitForModalSelector('[data-act="pen"]'); // 待つ：描き方を選ぶポップアップが開く
  await page.click('[data-act="pen"]'); await waitForModalSelector('[data-act="pick"]'); // 待つ：魔法のペンの絵の一覧が開く
  check(r, '小の置き場所の魔法のペンには、小さな飾りだけが並ぶ', await page.locator('[data-act="pick"]').count() === 2);
  await page.locator('[data-act="pick"]').first().click();
  await page.waitForSelector('[data-act="ok"]'); await page.click('[data-act="ok"]'); await waitForModalClosed(); // 待つ：描き上がり → 飾りを置いてポップアップが閉じる
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="slot"][data-id="small1"] img'); // 待つ：お部屋のポップアップが開き、ちゃぶ台の上に置いた絵の見本が出る
  check(r, 'ちゃぶ台の上に置いた飾りが、模様替えの置き場所に出る', await page.locator('[data-act="slot"][data-id="small1"] img').count() === 1);
  await page.click('.sheet-close'); await waitForModalClosed(); // 待つ：ポップアップが閉じる
  await page.screenshot({ path: OUT + 'smoke-decor.png' });

  // アトリエ（設計書 3.12）：引っ越すと置き場所が5つになり、大の置き場所には大きな飾りの魔法のペンが並ぶ
  await page.click('#settings'); await waitForModalSelector('details.debug'); await page.click('details.debug summary'); await page.click('[data-act="dbg-coins"]'); await waitForModalClosed(); // 待つ：設定が開く → コインが増えてポップアップが閉じる
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="move"]'); // 待つ：お部屋（模様替え）のポップアップが開く
  await page.click('[data-act="move"]'); await page.waitForSelector('[data-a="fwd"]'); // 待つ：引っ越し先を見る画面に変わる
  await page.click('[data-a="fwd"]'); await page.locator('#status .ticket b', { hasText: 'アトリエ' }).waitFor(); // 待つ：次のおうち（アトリエ）を見ている
  await page.screenshot({ path: OUT + 'smoke-atelier-view.png' });
  await page.click('[data-a="live"]'); await page.waitForSelector('[data-a="remodel"]'); // 待つ：アトリエに住んで、おへやに戻る
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="slot"][data-id="large1"]'); // 待つ：お部屋（模様替え）のポップアップが開く
  check(r, 'アトリエの模様替えに、置き場所が5つ出る', await page.locator('[data-act="slot"]').count() === 5);
  check(r, '和室のちゃぶ台の上に置いた飾りが、アトリエの作業机の上に付いてくる', await page.locator('[data-act="slot"][data-id="small1"] img').count() === 1);
  await page.click('[data-act="slot"][data-id="large1"]'); await waitForModalSelector('[data-act="new"]'); // 待つ：窓のそばの一覧が開く
  await page.click('[data-act="new"]'); await waitForModalSelector('[data-act="pen"]'); // 待つ：描き方を選ぶポップアップが開く
  await page.click('[data-act="pen"]'); await waitForModalSelector('[data-act="pick"]'); // 待つ：魔法のペンの絵の一覧が開く
  check(r, '大の置き場所の魔法のペンには、大きな飾りだけが並ぶ', await page.locator('[data-act="pick"]').count() === 1);
  await page.locator('[data-act="pick"]').first().click();
  await page.waitForSelector('[data-act="ok"]'); await page.click('[data-act="ok"]'); await waitForModalClosed(); // 待つ：描き上がり → 飾りを置いてポップアップが閉じる
  await page.screenshot({ path: OUT + 'smoke-atelier.png' });
  // 屋根裏のロフト（設計書 3.12）：引っ越すと置き場所が6つになり、アトリエの大の置き場所に置いた物が付いてくる
  for (let i = 0; i < 3; i++) { await page.click('#settings'); await waitForModalSelector('details.debug'); await page.click('details.debug summary'); await page.click('[data-act="dbg-coins"]'); await waitForModalClosed(); } // 待つ：設定が開く → コインが増えてポップアップが閉じる
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="move"]'); // 待つ：お部屋（模様替え）のポップアップが開く
  await page.click('[data-act="move"]'); await page.waitForSelector('[data-a="fwd"]'); // 待つ：引っ越し先を見る画面に変わる
  await page.click('[data-a="fwd"]'); await page.locator('#status .ticket b', { hasText: '屋根裏のロフト' }).waitFor(); // 待つ：次のおうち（屋根裏のロフト）を見ている
  await page.click('[data-a="live"]'); await page.waitForSelector('[data-a="remodel"]'); // 待つ：屋根裏のロフトに住んで、おへやに戻る
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="slot"][data-id="medium2"]'); // 待つ：お部屋（模様替え）のポップアップが開く
  check(r, '屋根裏のロフトの模様替えに、置き場所が6つ出る', await page.locator('[data-act="slot"]').count() === 6);
  check(r, 'アトリエの窓のそばに置いた飾りが、屋根裏のロフトの大の置き場所に付いてくる', await page.locator('[data-act="slot"][data-id="large1"] img').count() === 1);
  await page.click('.sheet-close'); await waitForModalClosed(); // 待つ：ポップアップが閉じる
  await page.screenshot({ path: OUT + 'smoke-loft.png' });
  // ひろい家（設計書 3.12）：引っ越すと置き場所が8つになり、ロフトの大の置き場所に置いた物が付いてくる
  for (let i = 0; i < 3; i++) { await page.click('#settings'); await waitForModalSelector('details.debug'); await page.click('details.debug summary'); await page.click('[data-act="dbg-coins"]'); await waitForModalClosed(); } // 待つ：設定が開く → コインが増えてポップアップが閉じる（ひろい家は 3600 コイン）
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="move"]'); // 待つ：お部屋（模様替え）のポップアップが開く
  await page.click('[data-act="move"]'); await page.waitForSelector('[data-a="fwd"]'); // 待つ：引っ越し先を見る画面に変わる
  await page.click('[data-a="fwd"]'); await page.locator('#status .ticket b', { hasText: 'ひろい家' }).waitFor(); // 待つ：次のおうち（ひろい家）を見ている
  await page.click('[data-a="live"]'); await page.waitForSelector('[data-a="remodel"]'); // 待つ：ひろい家に住んで、おへやに戻る
  await page.click('[data-a="remodel"]'); await waitForModalSelector('[data-act="slot"][data-id="small3"]'); // 待つ：お部屋（模様替え）のポップアップが開く
  check(r, 'ひろい家の模様替えに、置き場所が8つ出る', await page.locator('[data-act="slot"]').count() === 8);
  check(r, 'ロフトの大の置き場所に置いた飾りが、ひろい家の窓のそばに付いてくる', await page.locator('[data-act="slot"][data-id="large1"] img').count() === 1);
  await page.click('.sheet-close'); await waitForModalClosed(); // 待つ：ポップアップが閉じる
  await page.screenshot({ path: OUT + 'smoke-garden.png' });

  // 魔法のペンの子：はじめの3日間は描き直せる。描き上がりに「自分で描き直す」はない。4日目からは手直しも出ない（設計書 2.7）
  await goHome(); // おへやにいるまま（念のため）
  await page.click('#pet-card'); await waitForModalSelector('dl.confirm'); // 待つ：相棒のメニューが開く
  check(r, 'はじめの3日間は「描き直す」が出る', await page.locator('[data-act="redraw"]').count());
  await page.click('[data-act="redraw"]'); await waitForModalSelector('[data-act="pen"]'); // 待つ：描き方を選ぶポップアップが開く
  await page.click('[data-act="pen"]'); await page.click('[data-act="pick"][data-i="5"]');
  await page.waitForSelector('[data-act="ok"]', { timeout: 5000 });
  check(r, '魔法のペンの描き上がりに「自分で描き直す」がない', !(await page.locator('[data-act="redraw"]').count()) && await page.locator('[data-act="back"]').count());
  await page.click('[data-act="ok"]'); await waitForModalClosed(); // 待つ：新しい絵が相棒に入り、ポップアップが閉じる
  // 3日目になると、一度だけ書き出しのおすすめが出る（設計書 3.18）
  let suggested = 0;
  for (let i = 0; i < 3; i++) {
    await page.click('#settings'); await waitForModalSelector('details.debug'); await page.click('details.debug summary'); await page.click('[data-act="dbg-day"]'); await waitForModalClosed(); // 待つ：設定が開く → 次の日になってポップアップが閉じる
    const day = parseInt(await page.textContent('#day'));
    if (day === 3) { await waitForModalSelector('[data-act="later"]'); suggested++; // 待つ：書き出しのおすすめが開く（保存のあとに出る）
      check(r, '3日目になると、書き出しのおすすめが出る', (await page.textContent('.sheet')).includes('セーブを書き出しておく'));
      await page.click('[data-act="later"]'); await waitForModalClosed(); } // 待つ：「あとで」で閉じる
  }
  check(r, '書き出しのおすすめは一度だけ（4日目以降は出ない）', suggested === 1 && !(await page.locator('#modal-root:not([hidden])').count()));
  await page.click('#pet-card'); await waitForModalSelector('dl.confirm'); // 待つ：相棒のメニューが開く
  check(r, '4日目からは、魔法のペンの子に手直しも描き直しも出ない', !(await page.locator('[data-act="touchup"], [data-act="redraw"]').count()) && (await page.textContent('.sheet')).includes('手直しできません'));
  await page.click('.sheet-close'); await waitForModalClosed(); // 待つ：ポップアップが閉じる

  // おさんぽ（設計書 3.13）：家の前で行き先 → 歩く → 分かれ道（ヒントつきの2択）→ 箱があればあける → 帰ると昼
  // おでかけ中は、しょんぼりを見せない：さみしい状態にして、おへやではしょんぼり → おさんぽの家の前では「ふつう」
  await page.click('#settings'); await waitForModalSelector('details.debug'); // 待つ：設定のポップアップが開く
  await page.click('details.debug summary'); await page.click('[data-act="dbg-lonely"]'); await page.locator('#pet-card .feel', { hasText: 'しょんぼり' }).waitFor(); // 待つ：さみしい状態になり、ステータス欄がしょんぼりになる
  await goOut('walk');
  check(r, 'おでかけ中は、さみしくても「しょんぼり」を見せない', (await page.textContent('#pet-card .feel')) === 'ふつう');
  check(r, 'おさんぽは、家の前で行き先を3つから選ぶ（戻るのは「おへやにもどる」）', await page.locator('[data-a^="walk-"]').count() === 3 && (await page.textContent('#go-home')) === 'おへやにもどる');
  await page.click('[data-a="walk-park"]');
  check(r, '歩いている間は「おうちに帰る」を出さない', await page.locator('#go-home', { hasText: 'おうちに帰る' }).isHidden());
  await page.waitForSelector('[data-a="fork1"]', { timeout: 15000 }); // 待つ：歩き終えて、分かれ道の2択が出る（6秒歩く）
  const hints = await page.locator('.walk-fork small').allTextContents();
  check(r, '分かれ道の2択には、それぞれ違うヒントが出る', hints.length === 2 && hints[0] !== hints[1] && hints.every(h => h), hints.join(' / '));
  await page.click('[data-a="fork0"]');
  await page.waitForSelector('[data-a="gift"], #go-home:not([hidden])', { timeout: 15000 }); // 待つ：歩き終えて、箱が出るか、「おうちに帰る」が出る（4秒歩く）
  if (await page.locator('[data-a="gift"]').count()) {
    await page.click('[data-a="gift"]'); await waitForModalSelector('[data-act="home"]'); // 待つ：見つけた物のポップアップが開く
    check(r, '箱をあけると、見つけた物とバッグに入れたことが出る', (await page.textContent('.sheet')).includes('バッグに入れたよ'));
    await page.click('[data-act="home"]');
  } else {
    check(r, '見つからなかったときは、相棒が「たのしかったね」と言う', (await page.textContent('#bubble-pet')).includes('たのしかったね'));
    await page.click('#go-home');
  }
  await page.waitForSelector('#place-bar', { state: 'hidden' }); // 待つ：おへやに戻る
  check(r, 'おさんぽから帰ると、昼になる', (await page.textContent('#day')).endsWith('・昼'));

  // 気持ち：よごれるとしょんぼり、理由のアイコンが出る（設計書 3.8）
  await page.click('#settings'); await waitForModalSelector('details.debug'); // 待つ：設定のポップアップが開く
  await page.click('details.debug summary'); await page.click('[data-act="dbg-dirty"]'); await page.locator('#pet-card .feel', { hasText: /^しょんぼり$/ }).waitFor(); // 待つ：1秒ごとの時計が進み、気持ちが「しょんぼり」に変わって画面に出る
  check(r, 'よごれると「しょんぼり」と理由が出る', (await page.textContent('#pet-card .feel')) === 'しょんぼり' && (await page.textContent('#pet-card .needs')).includes('よごれている'));
  check(r, '3Dの相棒も「しょんぼり」になる', (await page.getAttribute('#world', 'data-feeling')) === 'down');
  await page.screenshot({ path: OUT + 'smoke-feeling.png' });

  // セーブできないとき：起動時と同じ知らせ（できることの一覧）と、設定ボタンの印。戻すと印が消える（設計書 2.5）
  await page.click('#settings'); await waitForModalSelector('details.debug'); // 待つ：設定のポップアップが開く
  await page.click('details.debug summary'); await page.click('[data-act="dbg-savefail"]'); await waitForModalSelector('.tips'); // 待つ：セーブが失敗し、起動時と同じ知らせのポップアップが開く
  check(r, 'セーブできないと、できることを添えて知らせる', (await page.textContent('.sheet')).includes('保存できません') && (await page.locator('.sheet .tips li').count()) >= 3);
  await page.screenshot({ path: OUT + 'smoke-savefail.png' });
  await page.click('[data-act="ok"]'); await waitForModalClosed(); // 待つ：ポップアップが閉じる
  check(r, 'セーブできない間は、設定ボタンに印', await page.locator('#settings.warn').count());
  await page.click('#settings'); await waitForModalSelector('.save-warn'); // 待つ：設定のポップアップが開く（セーブできていないので、案内つき）
  check(r, '設定に「セーブできていません」と出る', await page.locator('.save-warn').count());
  await page.click('details.debug summary'); await page.click('[data-act="dbg-savefail"]'); await page.waitForSelector('#settings:not(.warn)'); // 待つ：セーブができるように戻り、印が消える
  check(r, 'セーブできるようになると印が消える', !(await page.locator('#settings.warn').count()));
  await page.click('.sheet-close');

  // 開発用：お別れの直前にする（知らせの残り秒数が数秒になる）
  await page.click('#settings'); await waitForModalSelector('details.debug'); // 待つ：設定のポップアップが開く
  await page.click('details.debug summary'); await page.click('[data-act="dbg-gone"]'); await page.locator('#alert', { hasText: /あと\d+秒/ }).waitFor(); // 待つ：お別れの直前の状態になり、知らせに残り秒数が出る
  const left = +((await page.textContent('#alert')).match(/あと(\d+)秒/) || [])[1];
  check(r, '「お別れの直前にする」で、残りが数秒になる', left > 0 && left <= 5, `あと${left}秒`);

  // 開発用：逃げた状態 → 迎えに行く → やめる
  await goHome(); // おへやにいるまま（念のため）
  await page.click('#settings'); await waitForModalSelector('details.debug'); // 待つ：設定のポップアップが開く
  await page.click('details.debug summary'); await page.click('[data-act="dbg-escape"]'); await page.waitForSelector('#alert [data-a="chase"]'); // 待つ：逃げた状態になり、その知らせ（迎えに行く）が出る。直前の「具合が悪い」の知らせが出たままなので、知らせが出ているかだけでは待てない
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
