// 「描く」：自分で描く／魔法のペンにおまかせ（2章）
// エディタはわざと簡素にしている（ペン・消しゴム・色・太さ・戻す）。
import { modal, closeModal, icon, esc, $, toast } from './ui.js';
import { onDrag } from './input.js';
import { play } from './audio.js';

const COLORS = ['#3a302a', '#ffffff', '#e2603f', '#f1c45a', '#7fae6a', '#5f8fc4', '#c48ab8', '#a7795a'];
const SIZES = [4, 10, 22];

// 2択のポップアップ → 結果 { image, self } または null
// 魔法のペンの一覧の先頭には、いつも「見本を見せる」（写真・画像を見本に、ペンが描く：設計書 2.5）がある
// closable：途中の画面に「閉じる」を出すか（はじめかたでは出さない。戻るボタンで行き来する）
// extra：最初の画面の下に足すボタン（data-act は onExtra で受ける）
export function drawFlow({ title, gallery = [], base = null, layers = null, note = '', closable = true, extra = '', onExtra = null }) {
  return new Promise(resolve => {
    const done = v => { closeModal(); resolve(v); };
    const choose = () => {
      modal(`
        <h2>${esc(title)}</h2>
        ${note ? `<p class="note">${esc(note)}</p>` : ''}
        <div class="two-choice">
          <button class="choice dark" data-act="self">${icon('pen', 44)}<b>自分で描く</b><small>描いたものには、いいことがあります</small></button>
          ${gallery ? `<button class="choice" data-act="pen">${icon('magic', 44)}<b>魔法のペンにおまかせ</b><small>好きな絵を描いてもらえます</small></button>` : ''}
        </div>${extra}`, {
        closable,
        onAct: async act => {
          if (act === 'close') return resolve(null);
          if (onExtra && act !== 'self' && act !== 'pen') { closeModal(); onExtra(act); return resolve(undefined); }
          if (act === 'self') { closeModal(); const r = await openEditor({ title, base, layers }); resolve(r ? { ...r, self: true } : null); }
          if (act === 'pen') pickPen();
        },
      });
    };
    const pickPen = () => {
      modal(`
        <h2>どれを描いてもらう？</h2>
        <div class="pen-grid"><button class="pen-item sample" data-act="sample">${icon('sample', 54)}<span>見本を見せる<small>写真・画像から</small></span></button>${gallery.map((g, i) => `<button class="pen-item" data-act="pick" data-i="${i}"><img src="${g.src}" alt="" draggable="false"><span>${esc(g.name)}</span></button>`).join('')}</div>
        <button class="btn" data-act="back">もどる</button>`, {
        wide: true, closable,
        onAct: (act, el) => {
          if (act === 'close') return resolve(null);
          if (act === 'back') return choose();
          if (act === 'pick') magic(gallery[+el.dataset.i]);
          if (act === 'sample') pickSample(file => sample(file));
        },
      });
    };
    // 見本：写真・画像を選ぶ → 512×512 に収める → いつものシャカシャカで描いてもらう
    const sample = async file => {
      let base;
      try { base = await loadSample(file); } catch { return toast('この画像は読み込めませんでした'); }
      magic({ name: '見本の絵', src: toImage(base), sample: base });
    };
    // 魔法のペンが描いた絵には手を入れない（設計書 2.7）。描き上がりは「これにする／ほかの絵にする」だけ
    const magic = g => {
      modal(`
        <h2>${esc(g.name)}</h2>
        <div class="paper"><div class="shaka">${icon('magic', 80)}</div><span class="paper-note">シャカシャカ…</span></div>`, { closable: false });
      play('pencil'); // 鉛筆で描く音（描き上がりまでの 1.3 秒）
      setTimeout(() => {
        play('done');
        modal(`
          <h2>${esc(g.name)}</h2>
          <div class="paper"><img class="fadein" src="${g.src}" alt="" draggable="false"></div>
          ${g.sample ? '<button class="btn wide toggle" data-act="white" aria-pressed="false">白いところを消す</button>' : ''}
          <button class="btn primary wide" data-act="ok">これにする</button>
          <button class="btn wide" data-act="back">ほかの絵にする</button>`, {
          closable,
          onAct: async (act, el) => {
            if (act === 'close') return resolve(null);
            if (act === 'back') return pickPen();
            if (act === 'white') { // 紙を撮った写真の白い背景を透明に（切り替え）
              const on = el.getAttribute('aria-pressed') !== 'true';
              el.setAttribute('aria-pressed', on);
              g.src = toImage(on ? eraseWhite(g.sample) : g.sample);
              $('.sheet .paper img').src = g.src;
              return;
            }
            if (act === 'ok') done(g.sample ? { image: g.src, self: false, name: '', sample: true } : { image: g.src, self: false, name: g.name, pen: g });
          },
        });
      }, 1300);
    };
    choose();
  });
}

// 全画面のお絵かき（HUDは隠す）。層は2枚：描く（線。上）と塗る（色。下）（設計書 3.16）
// layers があれば、2枚に分かれたまま開く（{ line, color }。前にこのエディタで描いた絵）
// なければ base（1枚の絵）を塗るの層に下絵として敷く。描くで上からなぞれる
// base・layers に渡してよいのは自分で描いた絵だけ（魔法のペンの絵には手を入れない：設計書 2.7）
// 返すのは { image（2枚を重ねた1枚の絵）, layers: { line, color } }。やめたら null
const PAINT_HINT = 'oekaki.paintHint'; // はじめて「塗る」を選んだか（ひとことを出すのは1回だけ）
export function openEditor({ title, base = null, layers = null }) {
  return new Promise(resolve => {
    const root = $('#editor');
    root.hidden = false;
    document.body.classList.add('editing');
    const back = !!(base || layers); // 前の絵があるか（「元に戻す」）
    root.innerHTML = `
      <div class="ed-top">
        <button class="btn" data-ed="cancel">やめる</button>
        <b class="ed-title">${esc(title)}</b>
        <button class="btn primary" data-ed="ok">できた</button>
      </div>
      <div class="ed-canvas-wrap"><div class="ed-paper mode-draw">
        <div class="ed-tabs" role="tablist">
          <button class="ed-tab on" role="tab" aria-selected="true" data-ed="mode-draw">${icon('pen', 18)}描く</button>
          <button class="ed-tab" role="tab" aria-selected="false" data-ed="mode-paint">${icon('bucket', 18)}塗る</button>
        </div>
        <div class="ed-stack"><canvas width="512" height="512" class="ed-canvas ed-color"></canvas><canvas width="512" height="512" class="ed-canvas ed-line"></canvas><p class="ed-hint" hidden>塗る：線の下に色がつくよ</p></div>
      </div></div>
      <div class="ed-tools">
        <div class="ed-colors">${COLORS.map((c, i) => `<button class="swatch ${i === 0 ? 'on' : ''}" data-color="${c}" style="background:${c}" aria-label="色 ${i + 1}"></button>`).join('')}</div>
        <div class="ed-row">
          ${SIZES.map((s, i) => `<button class="size ${i === 1 ? 'on' : ''}" data-size="${s}" aria-label="太さ ${i + 1}"><i style="width:${s / 1.4 + 4}px;height:${s / 1.4 + 4}px"></i></button>`).join('')}
          <button class="tool" data-ed="eraser" aria-label="消しゴム">${icon('eraser', 24)}</button>
          <button class="tool" data-ed="undo" aria-label="ひとつ戻す">${icon('undo', 24)}</button>
          <button class="tool" data-ed="clear">${back ? '元に戻す' : '全部消す'}</button>
        </div>
      </div>`;
    const paper = root.querySelector('.ed-paper');
    const cvs = { line: root.querySelector('.ed-line'), color: root.querySelector('.ed-color') };
    const ctxs = { line: cvs.line.getContext('2d'), color: cvs.color.getContext('2d') };
    let mode = 'line'; // いま描いている層（line＝描く、color＝塗る）
    let color = COLORS[0], size = SIZES[1], erase = false, history = [];
    // ひとつ戻す：変えた層だけを覚える（最初に戻すは2枚とも）
    const snapshot = (which = [mode]) => {
      history.push(Object.fromEntries(which.map(k => [k, ctxs[k].getImageData(0, 0, 512, 512)])));
      if (history.length > 25) history.shift();
    };
    // はじめの絵：2枚があればそのまま、1枚の絵なら塗るの層に下絵として収める
    const imgs = {};
    const reset = () => {
      for (const k of ['line', 'color']) ctxs[k].clearRect(0, 0, 512, 512);
      if (imgs.line) ctxs.line.drawImage(imgs.line, 0, 0, 512, 512);
      if (imgs.color) ctxs.color.drawImage(imgs.color, 0, 0, 512, 512);
      if (imgs.base) {
        const r = Math.min(480 / imgs.base.naturalWidth, 480 / imgs.base.naturalHeight);
        const w = imgs.base.naturalWidth * r, h = imgs.base.naturalHeight * r;
        ctxs.color.drawImage(imgs.base, (512 - w) / 2, 512 - h - 8, w, h);
      }
    };
    const load = (key, src) => { const i = new Image(); i.onload = () => { imgs[key] = i; reset(); }; i.src = src; };
    if (layers) { load('line', layers.line); load('color', layers.color); }
    else if (base) load('base', base);

    const setMode = m => {
      mode = m;
      paper.classList.toggle('mode-draw', m === 'line'); paper.classList.toggle('mode-paint', m === 'color');
      root.querySelectorAll('.ed-tab').forEach(t => { const on = t.dataset.ed === (m === 'line' ? 'mode-draw' : 'mode-paint'); t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
      // はじめて塗るを選んだときだけ、ひとこと
      if (m === 'color') {
        let seen = false; try { seen = !!localStorage.getItem(PAINT_HINT); localStorage.setItem(PAINT_HINT, '1'); } catch { /* 覚えられない端末では毎回出す */ }
        if (!seen) { const h = root.querySelector('.ed-hint'); h.hidden = false; setTimeout(() => (h.hidden = true), 2600); }
      }
    };

    let last = null;
    const top = cvs.line; // 指は上の層で受ける
    const pos = e => { const r = top.getBoundingClientRect(); return [(e.clientX - r.left) * 512 / r.width, (e.clientY - r.top) * 512 / r.height]; };
    const dot = ([x, y], [px, py]) => {
      const ctx = ctxs[mode];
      ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
      ctx.strokeStyle = color; ctx.lineWidth = size * (erase ? 1.6 : 1); ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
    };
    onDrag(top, {
      start: e => { snapshot(); last = pos(e); dot(last, last); },
      move: e => { if (!last) return; const p = pos(e); dot(p, last); last = p; },
      end: () => { last = null; },
    });
    const finish = v => {
      root.hidden = true; root.innerHTML = '';
      document.body.classList.remove('editing');
      resolve(v);
    };
    const empty = k => { const px = ctxs[k].getImageData(0, 0, 512, 512).data; for (let i = 3; i < px.length; i += 16) if (px[i] > 10) return false; return true; };
    root.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.color) { color = b.dataset.color; erase = false; root.querySelectorAll('.swatch,.tool').forEach(x => x.classList.toggle('on', x === b)); }
      if (b.dataset.size) { size = +b.dataset.size; root.querySelectorAll('.size').forEach(x => x.classList.toggle('on', x === b)); }
      const a = b.dataset.ed;
      if (a === 'mode-draw') setMode('line');
      if (a === 'mode-paint') setMode('color');
      if (a === 'eraser') { erase = true; root.querySelectorAll('.swatch,.tool').forEach(x => x.classList.toggle('on', x === b)); }
      if (a === 'undo' && history.length) for (const [k, d] of Object.entries(history.pop())) ctxs[k].putImageData(d, 0, 0);
      if (a === 'clear') { snapshot(['line', 'color']); reset(); }
      if (a === 'cancel') finish(null);
      if (a === 'ok') {
        if (empty('line') && empty('color')) { b.textContent = '何か描いてね'; setTimeout(() => (b.textContent = 'できた'), 1400); return; }
        // 2枚を重ねて1枚の絵にする（色が下、線が上）。2枚もそれぞれ残す
        const out = document.createElement('canvas'); out.width = out.height = 512;
        const o = out.getContext('2d'); o.drawImage(cvs.color, 0, 0); o.drawImage(cvs.line, 0, 0);
        finish({ image: out.toDataURL('image/png'), layers: { line: cvs.line.toDataURL('image/png'), color: cvs.color.toDataURL('image/png') } });
      }
    };
  });
}

// ---- 見本を見せる（設計書 2.5） ----
const SAMPLE_MAX = 20 * 1024 * 1024; // これより大きいファイルは読まない

// 端末のファイル選択（スマホでは写真の一覧やカメラ）を開く。タップの中で呼ぶこと
export function pickSample(onFile) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*';
  input.onchange = () => {
    const f = input.files?.[0];
    if (!f) return;
    if (f.size > SAMPLE_MAX) return toast('画像が大きすぎます');
    onFile(f);
  };
  input.click();
}

// 画像を 512×512 のキャンバスに、縦横の比を保って収める（透明な部分はそのまま）
export async function loadSample(file) {
  let src;
  try { src = await createImageBitmap(file); } catch {
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  }
  const w = src.width, h = src.height;
  if (!w || !h) throw new Error('empty');
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const k = Math.min(496 / w, 496 / h);
  cv.getContext('2d').drawImage(src, (512 - w * k) / 2, (512 - h * k) / 2, w * k, h * k);
  return cv;
}

// 白っぽいところを透明にした写しを返す（元のキャンバスは変えない）。白とのあいだは少しぼかす
export function eraseWhite(cv) {
  const out = document.createElement('canvas'); out.width = cv.width; out.height = cv.height;
  const ctx = out.getContext('2d'); ctx.drawImage(cv, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lo = Math.min(d[i], d[i + 1], d[i + 2]), hi = Math.max(d[i], d[i + 1], d[i + 2]);
    if (hi - lo > 40) continue; // 色のついたところは残す
    const t = (lo - 200) / 35; // 200 以下は残す、235 以上は消す
    if (t > 0) d[i + 3] = Math.round(d[i + 3] * Math.max(0, 1 - t));
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

// セーブに入れる文字列にする。写真は重いので、使える端末では WebP（透明も残る）にする
export function toImage(cv) {
  const webp = cv.toDataURL('image/webp', 0.9);
  return webp.startsWith('data:image/webp') ? webp : cv.toDataURL('image/png');
}
