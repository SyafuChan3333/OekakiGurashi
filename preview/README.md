# artifacts でプレビューするとき

ふだんの作業では使わない。作業中のブランチは、手元のサーバー（`npm run serve` → http://localhost:8765/）で確かめる（`CLAUDE.md`「手元で確かめる」）。
2026-12-21 に Hermes での作業へ移るまでは、claude.ai の artifacts に載せて制作者に触ってもらっていた。もう一度 artifacts で見せたくなったときのために、載せ方をここに残す。

- これまでのプレビュー：https://claude.ai/artifact/FgZ6WiqbZtyTt4Km9BwuHk （2026-12-21 から更新していない）
- artifacts は外部スクリプトを CDN からしか読めない・ダウンロードできない・IndexedDB が使えないことがある。そのため公開版と2ファイルだけ違う（下の表）

## 載せるもの

- `public/` の中の `index.html`・`style.css`・`js/`・`assets/pen/`・`assets/audio/`・`assets/favicon.svg`
- `js/three.js` と `js/config.js` は、このフォルダの `js/` の同名ファイルを載せる
- 変えたファイルだけを載せ直せばよい（publish_files は載せなかったファイルを残す）
- `assets/audio/` の BGM（甘茶の音楽工房）は、制作者が規約の原文を確かめ、ゲームの BGM としてゲームと一緒に置くならプレビューに載せてよいと判断した（2026-11-27）

## 差し替えるファイル

artifacts でプレビューするときだけ、ここにあるファイルを `public/` の同じ場所のファイルの代わりに載せる。artifacts 上のパスは `public/` を外したもの（`public/js/main.js` → `js/main.js`）。

| ファイル | 公開版 | プレビュー |
|---|---|---|
| `js/three.js` | 同梱の `public/vendor/` から読む | jsDelivr から読む（artifacts は外部スクリプトを CDN からしか読めない） |
| `js/config.js` | `?debug` のときだけ開発用ボタン | 開発用ボタンを常に出す |

`vendor/` はプレビューに載せない（three.js は CDN から読む）。`assets/audio/` は載せる（BGM を確かめられるように。2026-11-27 に制作者が判断）。
