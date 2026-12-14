// 魔法のペンの絵（public/assets/pen/）の「いままでに使った絵ファイル」の記録 tests/pen-history.txt を、
// ソースコードから足していく（設計書 6.1）。npm test のはじめに自動で動く。手で動かすなら npm run pen-history
//
// 足すだけで、消さない：一覧から外した絵や、名前を変える前の絵も、記録に残り続ける。
// セーブには絵の場所が入っているので、記録にあるファイルを消したり名前を変えたりすると、npm test（logic.mjs）が NG を出す。
//
// 拾うもの：
//   - data.js の PEN の src と faces（表情の差分）
//   - public/ の js・html に、そのまま書いてある 'assets/pen/<ファイル名>'（気持ちの記号など）
//   コードの中で組み立てた場所は拾えないので、PEN の絵をほかの場面で使うときは penSrc(種類, id) で取り出す（data.js）
//
// 正式リリースまでは、古いセーブとの互換を取らない（設計書 6章）。記録の中身（# の行より下）を消してこれを動かせば、
// その時点で使っているファイルだけの記録に作り直せる。
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const root = new URL('../public/', import.meta.url);
const file = new URL('./pen-history.txt', import.meta.url);
const HEAD = `# 魔法のペンの絵（public/assets/pen/）で、いままでに使ったことのあるファイルの記録（設計書 6.1）
# このファイルは tests/pen-history.mjs が自動で足していく。手で書き換えない（npm test のはじめに動く）
# いま使っていないファイルも残る。ここにあるファイルは消さない・名前を変えない（セーブには絵の場所が入っているため）
# 正式リリースまでは、# の行より下を消して npm run pen-history で作り直してよい（その時点で使っているファイルだけになる）
`;

const { PEN } = await import(new URL('js/data.js', root));
const used = new Set(Object.values(PEN).flat().flatMap(x => [x.src, ...Object.values(x.faces || {})]).map(s => s.replace('assets/pen/', '')));
for (const dir of ['', 'js/']) {
  for (const name of readdirSync(new URL(dir, root))) {
    if (!/\.(js|html)$/.test(name)) continue;
    const text = readFileSync(new URL(dir + name, root), 'utf8');
    for (const m of text.matchAll(/assets\/pen\/([\w.-]+\.(?:png|svg|webp|jpg))/g)) used.add(m[1]);
  }
}

let text = '';
try { text = readFileSync(file, 'utf8'); } catch {}
const old = text.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
const added = [...used].filter(f => !old.includes(f)).sort();
const next = HEAD + [...old, ...added].join('\n') + '\n';
// 中身が変わるときだけ書く。改行コードだけの違いでは書かない（Windows では git が改行を CRLF にして取り出すので、毎回書くと変更ありに見える）
if (text.replace(/\r\n/g, '\n') !== next) writeFileSync(file, next);
if (added.length) console.log(`tests/pen-history.txt に ${added.length} 件足しました（コミットに含めてください）：${added.join(' ')}`);
