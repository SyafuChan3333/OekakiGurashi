// 3Dの世界。おへやとカフェを three.js で描く。
// 絵（相棒・お客さま・料理）は板に貼って、いつもカメラのほうを向かせる。
import * as THREE from './three.js';
import { onDrag } from './input.js';
import { SLOT_SIZES, SLOT_WIDE } from './data.js';

const texCache = new Map();
function loadTexture(url) {
  if (texCache.has(url)) return texCache.get(url);
  const p = new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const max = 512, r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * r));
      c.height = Math.max(1, Math.round(img.naturalHeight * r));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.userData.aspect = c.width / c.height;
      res(t);
    };
    img.onerror = rej;
    img.src = url;
  });
  texCache.set(url, p);
  if (texCache.size > 40) texCache.delete(texCache.keys().next().value);
  return p;
}

// 気持ちごとの、頭の上の記号と体の動き（設計書 3.8）。記号の絵は assets/pen/feel-*.svg（同じ名前で置き換えれば差し替わる）
//   pulse：記号を出しっぱなしにせず、この秒数ごとにふわっと出して消す（うれしい気持ち）
//   pop：この秒数ごとに、記号がぽんと出なおす（すねる）
//   hop：跳ねる高さ　hopRate：跳ねる速さ　speed：歩く速さの倍率　rest：立ち止まる長さの倍率　squash：縮こまる（縦の大きさ）　turn：そっぽを向く角度　stay：歩かない
const FEEL_LOOKS = {
  normal: { mark: null, hop: 0.08, hopRate: 9, speed: 1, rest: 1 },
  cheerful: { mark: 'assets/pen/feel-note.svg', pulse: 4, hop: 0.16, hopRate: 8, speed: 1.15, rest: 0.8 },
  happy: { mark: 'assets/pen/feel-heart.svg', pulse: 1.7, hop: 0.28, hopRate: 7, speed: 1, rest: 1, jump: true },
  down: { mark: 'assets/pen/feel-moya.svg', hop: 0.03, hopRate: 5, speed: 0.5, rest: 1.8, squash: 0.86 },
  sulky: { mark: 'assets/pen/feel-puku.svg', pop: 1.8, hop: 0.05, hopRate: 16, speed: 0, rest: 1, turn: 0.9, stay: true },
};

// カフェの奥の席：待っているお客さまの立つ位置（x, z）。テーブルはその左に置く
// いま対応しているお客さま（右手前）とその吹き出しに重ならないよう、画面の左奥にまとめる。店が大きくなるほど増える
const OTHER_SEATS = [[-0.45, -1.75], [-1.5, -1.35], [-1.1, -2.45]];
// カフェのお客さまの並び（設計書 4.4）。0 がいま対応している席、1〜 が奥の席
const CAFE_SLOTS = [[1.15, -0.55], ...OTHER_SEATS];
// お客さまの動き：入るときは左奥から、出るときは右へ。ぴょこぴょこ跳ねながら歩き、入退場はフェードする
const GUEST_MOVE = {
  speed: 1.8, // 1秒に進む距離
  fade: 0.6, // フェードの秒数
  enterFrom: [-1.4, -0.5], // 入ってくるお客さまは、自分の席からこれだけずれたところから歩いてくる
  exitBy: [2.4, 0.5], // 出ていくお客さまは、いまの場所からこれだけ歩いて消える
  enterDelay: 0.45, // 前の人が動き出してから、新しい人が入ってくるまで
  backScale: 0.95 / 1.2, // 奥の席の人の大きさ（いまの席に対して）
  hop: 0.08, hopRate: 9,
};

// 絵を貼る板。下端が足元になるように置く
// 足元の影（設計書 3.12）：床に落ちる、ぼんやりした楕円。跳ねて床から離れるほど小さく・薄くなる
const SHADOW = { width: 0.72, depth: 0.26, opacity: 0.2 }; // 絵の幅・高さに対する割合と、濃さ
const SHADOW_GEO = new THREE.CircleGeometry(0.5, 24);

class Card {
  // shadow：床に立つもの（相棒・お客さま・床や台の飾り）は足元に影を付ける
  // width：幅の上限。これより横長の絵は、幅に合わせて縮める（置き場所の枠。設計書 3.12）
  constructor(height, { shadow = false, width = Infinity } = {}) {
    this.height = height;
    this.width = width;
    this.floor = 0; // 影を落とす面の高さ（台の上の飾りは台の高さ）
    this.mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.05, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.group = new THREE.Group();
    this.group.add(this.mesh);
    if (shadow) {
      this.shadow = new THREE.Mesh(SHADOW_GEO, new THREE.MeshBasicMaterial({ color: '#3b2f28', transparent: true, opacity: SHADOW.opacity, depthWrite: false }));
      this.shadow.rotation.x = -Math.PI / 2;
      this.shadow.renderOrder = -1; // 床のすぐ上。ほかの物より先に描く
      this.group.add(this.shadow);
    }
    this.url = null;
    this.group.visible = false;
  }
  // 影を床に置き直す（毎コマ、位置を決めたあとに呼ぶ）。group が跳ねて浮いても、影は床に残る
  ground() {
    if (!this.shadow) return;
    const g = this.group, k = g.scale.y || 1, lift = Math.max(0, g.position.y - this.floor);
    const f = 1 / (1 + lift * 3); // 浮くほど小さく・薄く
    this.shadow.position.y = (this.floor + 0.006 - g.position.y) / k;
    this.shadow.scale.set(this.mesh.scale.x * SHADOW.width * f, this.mesh.scale.y * SHADOW.depth * f, 1);
    this.shadow.material.opacity = SHADOW.opacity * f * (this.mat.opacity ?? 1);
  }
  async set(url) {
    if (!url) { this.group.visible = false; this.url = null; return; }
    if (url === this.url) return;
    this.url = url;
    const t = await loadTexture(url).catch(() => null);
    if (!t || this.url !== url) return;
    this.mat.map = t; this.mat.needsUpdate = true;
    const a = t.userData.aspect || 1, h = Math.min(this.height, this.width / a);
    this.mesh.scale.set(h * a, h, 1);
    this.mesh.position.y = h / 2;
    this.group.visible = true;
  }
}

// 壁の置き場所：台紙に絵を貼る。絵は形に関係なく、縦横比を保って枠に収める（設計書 3.12）
class WallFrame {
  constructor(height, width) {
    this.height = height; this.width = width;
    this.group = new THREE.Group();
    this.backing = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#fbf6ec' }));
    this.pic = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true }));
    this.pic.position.z = 0.01;
    this.group.add(this.backing, this.pic);
    this.group.visible = false;
    this.url = null;
  }
  async set(url) {
    this.url = url;
    if (!url) { this.group.visible = false; return; }
    const t = await loadTexture(url).catch(() => null);
    if (!t || this.url !== url) return;
    const a = t.userData.aspect || 1, h = Math.min(this.height, this.width / a), w = h * a;
    this.pic.material.map = t; this.pic.material.needsUpdate = true;
    this.pic.scale.set(w, h, 1);
    this.backing.scale.set(w + 0.1, h + 0.1, 1);
    this.group.visible = true;
  }
}

// おうちごとの立体の家具（設計書 3.12）。置き場所の位置は data.js の HOUSES.slots と合わせる
// テーマの家具がないおうちは、共通の家具（窓・ラグ・棚）を置く
const FURNITURE = {
  washitsu(w, house) {
    const half = house.size / 2;
    // たたみのへり
    for (const x of [-1, 1]) w.box(0.05, 0.012, house.size, '#7d6a48', x, 0.006, 0);
    for (const z of [-1, 1]) w.box(house.size, 0.012, 0.05, '#7d6a48', 0, 0.006, z);
    // 障子（奥の壁の右）
    const sx = 1.1, sy = 1.55, sz = -half + 0.08;
    w.box(2.0, 1.9, 0.04, '#fbf8ef', sx, sy, sz);
    for (const dx of [-0.95, -0.475, 0, 0.475, 0.95]) w.box(0.05, 1.9, 0.07, '#b48a5e', sx + dx, sy, sz + 0.01);
    for (const dy of [-0.93, -0.47, 0, 0.47, 0.93]) w.box(2.0, 0.05, 0.07, '#b48a5e', sx, sy + dy, sz + 0.01);
    // 鴨居（障子の上の横木）
    w.box(house.size, 0.1, 0.1, '#9c7650', 0, 2.55, -half + 0.1);
    // 押し入れ（左の壁）：ふすま2枚
    const ox = -half + 0.07;
    w.box(0.04, 1.9, 2.4, '#efe3c8', ox, 1.0, -1.2);
    w.box(0.06, 1.9, 0.05, '#9c7650', ox + 0.01, 1.0, -1.2);
    for (const dz of [-0.7, 0.5]) w.box(0.06, 0.18, 0.08, '#7d6a48', ox + 0.02, 1.0, -1.2 + dz * 0.5);
    // ちゃぶ台（置き場所 small1 の土台）
    const [cx, , cz] = house.slots.find(sl => sl.id === 'small1').pos;
    w.cyl(0.6, 0.06, '#9b6b47', cx, 0.33, cz);
    w.block(cx, cz, 0.6);
    for (const [dx, dz] of [[0.35, 0.35], [-0.35, 0.35], [0.35, -0.35], [-0.35, -0.35]]) w.box(0.07, 0.3, 0.07, '#7a5236', cx + dx, 0.15, cz + dz);
  },
  atelier(w, house) {
    const half = house.size / 2, back = -half;
    const slot = id => house.slots.find(sl => sl.id === id).pos;
    // 大きな窓（奥の壁の左）と窓辺（置き場所 small2 の土台）
    const sillY = slot('small2')[1], wx = -1.3, wy = 1.75;
    w.box(2.0, 1.5, 0.04, '#cfe4ee', wx, wy, back + 0.06);
    for (const dx of [-1.0, 0, 1.0]) w.box(0.07, 1.56, 0.08, '#fbf6ec', wx + dx, wy, back + 0.08);
    for (const dy of [-0.75, 0.1, 0.75]) w.box(2.06, 0.07, 0.08, '#fbf6ec', wx, wy + dy, back + 0.08);
    w.box(2.3, 0.06, 0.4, '#fbf6ec', wx, sillY - 0.03, back + 0.2);
    // 作業机（奥の壁の右。置き場所 small1 の土台）と、絵の具のびん・筆立て
    const DW = 2.16, DD = 1.08, dx0 = 1.25, dz0 = back + 0.1 + DD / 2;
    w.box(DW, 0.06, DD, '#c9a27a', dx0, 0.75, dz0);
    for (const [ex, ez] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) w.box(0.08, 0.72, 0.08, '#9c7650', dx0 + ex * (DW / 2 - 0.08), 0.36, dz0 + ez * (DD / 2 - 0.08));
    [['#e8826a', 1.6], ['#8fc6dd', 1.78], ['#f1c45a', 1.96]].forEach(([c, x]) => w.cyl(0.065, 0.14, c, x, 0.85, dz0 - 0.2));
    w.cyl(0.08, 0.2, '#a6d08f', 1.85, 0.88, dz0 + 0.18);
    for (const dx of [-0.035, 0.035]) w.box(0.018, 0.34, 0.018, '#7d6a48', 1.85 + dx, 1.08, dz0 + 0.18);
    for (const s of [-1, 0, 1]) w.block(dx0 + s * 0.7, dz0, 0.5);
    // イーゼル（窓の前）：前の2本は上で寄り、後ろの1本は下を後ろに開いて上で前の2本に寄りかかる。足元に絵の具よけの布
    const ex = -1.25, ez = back + 0.1 + DW; // 窓から、横向きにした机1つ分くらい手前
    w.box(1.1, 0.01, 0.9, '#efe8da', ex, 0.005, ez - 0.05);
    for (const [c, x, z] of [['#e8826a', -0.3, 0.25], ['#8fc6dd', 0.28, 0.05], ['#f1c45a', 0.1, 0.32]]) w.cyl(0.06, 0.012, c, ex + x, 0.012, ez + z);
    for (const s of [-1, 1]) w.box(0.06, 1.78, 0.06, '#b48a5e', ex + s * 0.2, 0.88, ez).rotation.z = s * 0.16;
    w.box(0.06, 1.7, 0.06, '#b48a5e', ex, 0.8, ez - 0.28).rotation.x = 0.32;
    w.box(0.5, 0.05, 0.05, '#b48a5e', ex, 0.5, ez); // 前の足をつなぐ横木
    w.box(0.84, 0.05, 0.14, '#9c7650', ex, 0.9, ez + 0.12); // キャンバスを載せる棚
    w.box(0.8, 0.62, 0.04, '#fbf8ef', ex, 1.24, ez + 0.11); // キャンバス（後ろの足と重ならないよう、前の足より手前）
    w.box(0.14, 0.06, 0.1, '#9c7650', ex, 1.58, ez + 0.09); // 上の押さえ
    w.block(ex, ez - 0.1, 0.45);
    // 石膏の胸像（手前の右）：台の上に、肩・首・頭。少し部屋の真ん中を向く
    const bust = new THREE.Group(), plaster = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.9 });
    const part = (geo, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, plaster); m.position.set(x, y, z); m.scale.set(sx, sy, sz); bust.add(m); return m; };
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.7, 0.34), new THREE.MeshStandardMaterial({ color: '#d9c9a8', roughness: 1 }));
    stand.position.y = 0.35; bust.add(stand);
    part(new THREE.BoxGeometry(0.4, 0.04, 0.4), 0, 0.72, 0);
    part(new THREE.CylinderGeometry(0.1, 0.13, 0.08, 24), 0, 0.78, 0); // 胸像の台座
    part(new THREE.SphereGeometry(0.2, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.82, 0, 1.15, 1.0, 0.62); // 肩と胸（下を平らに切った半球）
    part(new THREE.CylinderGeometry(0.065, 0.075, 0.16, 16), 0, 1.06, 0);
    part(new THREE.SphereGeometry(0.13, 24, 16), 0, 1.25, 0.01, 0.88, 1.12, 1); // 頭
    part(new THREE.BoxGeometry(0.035, 0.07, 0.06), 0, 1.24, 0.13).rotation.x = -0.25; // 鼻
    part(new THREE.SphereGeometry(0.11, 16, 12), 0, 1.31, -0.03, 1, 0.72, 1); // 髪のまとまり
    // 部屋の雰囲気を出す飾りなので、スマホ縦では右はしで少し切れるくらいに寄せる
    const bx = 1.55, bz = 0.55;
    bust.position.set(bx, 0, bz); bust.rotation.y = -0.5;
    w.stage.add(bust);
    w.block(bx, bz, 0.3);
  },
  loft(w, house) {
    const slot = id => house.slots.find(sl => sl.id === id).pos;
    const mat = color => new THREE.MeshStandardMaterial({ color, roughness: 1 });
    // a から b へのびる棒（r0 が a の側、r1 が b の側の太さ）
    const rod = (a, b, r0, r1, color) => {
      const d = new THREE.Vector3().subVectors(b, a), m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 16), mat(color));
      m.position.copy(a).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      w.stage.add(m);
      return m;
    };
    // 天窓（斜めの天井。カメラのほうを向いた面に、ガラスと枠）。ガラスの色は時間帯で変わる
    const roof = w.roof, sky = LOFT_SKYLIGHT, u = (sky.z - roof.position.z) / Math.cos(roof.rotation.x);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.02, 1.4), new THREE.MeshBasicMaterial({ color: (TIME_LIGHT[w.time] || TIME_LIGHT[1]).glass }));
    glass.position.set(sky.x, -0.06, u); roof.add(glass);
    for (const [fw, fd, dx, du] of [[1.24, 0.08, 0, -0.72], [1.24, 0.08, 0, 0.72], [0.08, 1.52, -0.58, 0], [0.08, 1.52, 0.58, 0], [1.1, 0.05, 0, 0]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.06, fd), mat('#fbf6ec'));
      f.position.set(sky.x + dx, -0.09, u + du); roof.add(f);
    }
    roof.updateMatrixWorld();
    const skyPos = new THREE.Vector3(sky.x, -0.06, u).applyMatrix4(roof.matrixWorld);
    // 天窓から差す光：天窓から床へのうすい光の筋と、床の光のだまり
    const floorPos = new THREE.Vector3(skyPos.x + 0.2, 0.004, skyPos.z + 0.7);
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.2), new THREE.MeshBasicMaterial({ color: '#fff6dc', transparent: true, opacity: 0.45, depthWrite: false }));
    patch.rotation.x = -Math.PI / 2; patch.position.copy(floorPos); w.stage.add(patch);
    const beamDir = new THREE.Vector3().subVectors(floorPos, skyPos);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, beamDir.length(), 4, 1, true), new THREE.MeshBasicMaterial({ color: '#fff3c8', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.copy(skyPos).addScaledVector(beamDir, 0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), beamDir.normalize());
    beam.rotateY(Math.PI / 4);
    w.stage.add(beam);
    // 望遠鏡（天窓の右下）：三脚の上に、天窓のほうを向いた筒
    const tx = 0.2, tz = -1.1, top = new THREE.Vector3(tx, 1.0, tz);
    for (const a of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) rod(top, new THREE.Vector3(tx + Math.cos(a) * 0.38, 0, tz + Math.sin(a) * 0.38), 0.03, 0.025, '#9c7650');
    w.box(0.14, 0.1, 0.14, '#5b4a3e', tx, 1.03, tz);
    const c = new THREE.Vector3(tx, 1.15, tz), dir = skyPos.clone().sub(c).normalize();
    rod(c.clone().addScaledVector(dir, -0.4), c.clone().addScaledVector(dir, 0.5), 0.06, 0.1, '#3f5a7a'); // 筒（先が太い）
    rod(c.clone().addScaledVector(dir, 0.42), c.clone().addScaledVector(dir, 0.52), 0.11, 0.11, '#d9b45a'); // 筒の先の金の輪
    rod(c.clone().addScaledVector(dir, -0.55), c.clone().addScaledVector(dir, -0.4), 0.03, 0.03, '#2f3b4a'); // のぞく口
    w.block(tx, tz, 0.4);
    // 古いトランク（奥の右。置き場所 small1 の土台）：本体・ふた・金具
    const [kx, ky, kz] = slot('small1');
    w.box(0.9, ky - 0.1, 0.5, '#a0603a', kx, (ky - 0.1) / 2, kz);
    w.box(0.94, 0.1, 0.54, '#7d4a2c', kx, ky - 0.05, kz);
    for (const s of [-1, 1]) w.box(0.06, ky + 0.01, 0.55, '#d9b45a', kx + s * 0.27, ky / 2, kz);
    w.box(0.1, 0.1, 0.03, '#d9b45a', kx, ky - 0.14, kz + 0.27);
    w.block(kx, kz, 0.5);
    // 低い棚（奥の低い壁ぞい。置き場所 small2 の土台）：板の箱に、本を並べる
    const [lx, ly, lz] = slot('small2'), SW = 1.3, SD = 0.45;
    w.box(SW, 0.04, SD, '#b48a5e', lx, ly - 0.02, lz);
    w.box(SW, 0.04, SD, '#b48a5e', lx, 0.02, lz);
    w.box(SW, 0.04, SD, '#b48a5e', lx, ly / 2, lz);
    for (const s of [-1, 1]) w.box(0.04, ly, SD, '#9c7650', lx + s * (SW / 2 - 0.02), ly / 2, lz);
    w.box(SW, ly, 0.03, '#9c7650', lx, ly / 2, lz - SD / 2 + 0.015);
    [['#e8826a', 0.18], ['#8fc6dd', 0.2], ['#f1c45a', 0.16], ['#a6d08f', 0.19]].forEach(([col, h], i) => w.box(0.08, h, 0.3, col, lx - 0.5 + i * 0.1, 0.04 + h / 2, lz + 0.02));
    w.box(0.3, 0.08, 0.3, '#c8b4d6', lx + 0.35, ly / 2 + 0.06, lz + 0.02);
    w.block(lx, lz, 0.6);
    // マットレス（手前の左）と毛布・クッション
    const mx = -1.7, mz = 0.1;
    w.box(1.2, 0.16, 1.8, '#f3ead9', mx, 0.08, mz);
    w.box(1.24, 0.06, 1.0, '#9fa6d6', mx, 0.18, mz + 0.4);
    for (const [cx, col] of [[-0.25, '#f1c45a'], [0.25, '#e8a6a0']]) {
      const cu = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 12), mat(col));
      cu.position.set(mx + cx, 0.26, mz - 0.6); cu.scale.set(1, 0.45, 0.75); w.stage.add(cu);
    }
    w.block(mx, mz, 0.8);
  },
  garden(w, house) {
    const half = house.size / 2, back = -half;
    const slot = id => house.slots.find(sl => sl.id === id).pos;
    // 掃き出し窓（奥の壁の左）：床までのガラス戸2枚。外に芝生と空が見える。空の色は時間帯で変わる。両わきにカーテン、上に時計
    const wx = -1.4, WW = 2.0, WH = 2.05, gz = back + 0.06;
    w.box(WW, WH - 0.55, 0.02, (TIME_LIGHT[w.time] || TIME_LIGHT[1]).glass, wx, 0.55 + (WH - 0.55) / 2, gz);
    w.box(WW, 0.55, 0.02, '#a9cf8f', wx, 0.275, gz);
    for (const dx of [-WW / 2, 0, WW / 2]) w.box(0.07, WH + 0.04, 0.08, '#fbf6ec', wx + dx, WH / 2, gz + 0.02);
    for (const y of [0.02, WH]) w.box(WW + 0.07, 0.07, 0.08, '#fbf6ec', wx, y, gz + 0.02);
    for (const s of [-1, 1]) w.box(0.32, WH + 0.25, 0.1, '#f3ead9', wx + s * (WW / 2 + 0.2), (WH + 0.25) / 2, back + 0.14);
    w.box(WW + 0.9, 0.05, 0.06, '#b48a5e', wx, WH + 0.25, back + 0.12); // カーテンレール
    w.wallClock(wx, 2.75, back + 0.06);
    // ソファ（奥の壁ぞい）：座面・背もたれ・ひじかけ。左にコーヒーテーブル、右にフロアランプ
    const sx = 0.55, SW = 1.7, SD = 0.85, sz = back + 0.08 + SD / 2, seat = 0.44;
    w.box(SW, seat, SD, '#e8b8a0', sx, seat / 2, sz);
    w.box(SW, 0.85, 0.22, '#dca58c', sx, 0.425, back + 0.08 + 0.11);
    for (const s of [-1, 1]) w.box(0.18, 0.6, SD, '#dca58c', sx + s * (SW / 2 - 0.09), 0.3, sz);
    w.block(sx, sz, 0.75);
    // コーヒーテーブル（ソファの左。置き場所 small1 の土台）：丸い天板に1本脚
    const [cx, cy, cz] = slot('small1');
    w.cyl(0.26, 0.04, '#c9a27a', cx, cy - 0.02, cz); w.cyl(0.04, cy - 0.04, '#9c7650', cx, (cy - 0.04) / 2, cz); w.cyl(0.17, 0.03, '#9c7650', cx, 0.015, cz);
    w.block(cx, cz, 0.28);
    const lx = 1.53, lz = back + 0.3;
    w.cyl(0.15, 0.04, '#5b4a3e', lx, 0.02, lz); w.cyl(0.025, 1.5, '#5b4a3e', lx, 0.77, lz);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 0.3, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#fff1cf', roughness: 1, side: THREE.DoubleSide, emissive: '#fff1cf', emissiveIntensity: 0.35 }));
    shade.position.set(lx, 1.6, lz); w.stage.add(shade);
    // ラグ（部屋のまんなか）
    w.cyl(1.4, 0.02, '#d7e3c8', 0.4, 0.01, -1.9);
    // 本棚（奥の壁の右。置き場所 small2 の土台）：3段に本を並べる
    const [bx, by, bz] = slot('small2'), BW = 1.0, BD = 0.4;
    for (const s of [-1, 1]) w.box(0.04, by, BD, '#9c7650', bx + s * (BW / 2 - 0.02), by / 2, bz);
    w.box(BW, by, 0.03, '#9c7650', bx, by / 2, bz - BD / 2 + 0.015);
    const BOOKS = ['#e8826a', '#8fc6dd', '#f1c45a', '#a6d08f', '#c8b4d6', '#e8a6a0'];
    for (const [i, y] of [0.02, by / 3, by * 2 / 3, by - 0.02].entries()) {
      w.box(BW, 0.04, BD, '#b48a5e', bx, y, bz);
      if (i === 3) continue;
      let x = bx - BW / 2 + 0.08;
      for (let k = 0; k < 6 - i; k++) { const h = 0.22 + ((k * 7 + i * 3) % 5) * 0.02; w.box(0.08, h, 0.26, BOOKS[(k + i * 2) % BOOKS.length], x + 0.04, y + 0.02 + h / 2, bz + 0.02); x += 0.11; }
    }
    w.block(bx, bz, 0.55);
    // 2階への階段（奥の壁の右はしにぴったりつける。手前から奥へ上がる）：段・踏み板・部屋の側の手すり
    const N = 12, RUN = 0.3, RISE = 0.24, STW = 0.95, stx = half - STW / 2, z0 = back + 0.05 + N * RUN, top = N * RISE;
    for (let i = 0; i < N; i++) {
      const h = (i + 1) * RISE, z = z0 - (i + 0.5) * RUN;
      w.box(STW, h, RUN, '#c9a27a', stx, h / 2, z);
      w.box(STW + 0.02, 0.04, RUN + 0.01, '#e2c9a6', stx, h - 0.02, z);
    }
    const hx = stx - STW / 2 + 0.03; // 手すりは部屋の側のへり
    for (let i = 1; i < N; i += 2) w.box(0.04, 0.8, 0.04, '#fbf6ec', hx, (i + 1) * RISE + 0.4, z0 - (i + 0.5) * RUN);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, Math.hypot(N * RUN, N * RISE)), new THREE.MeshStandardMaterial({ color: '#9c7650', roughness: 1 }));
    rail.position.set(hx, (RISE + top) / 2 + 0.8, z0 - N * RUN / 2); rail.rotation.x = Math.atan2(N * RISE, N * RUN); w.stage.add(rail);
    for (let z = z0 - RUN; z > z0 - N * RUN; z -= 0.6) w.block(stx, z, 0.5);
    // ダイニング（手前の左。置き場所 small3 の土台）：テーブルと椅子2脚
    const [, ty, tz] = slot('small3'), tx = -0.8, TW = 1.0, TD = 0.7;
    w.box(TW, 0.05, TD, '#c9a27a', tx, ty - 0.025, tz);
    for (const [ex, ez] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) w.box(0.06, ty - 0.05, 0.06, '#9c7650', tx + ex * (TW / 2 - 0.08), (ty - 0.05) / 2, tz + ez * (TD / 2 - 0.08));
    for (const s of [-1, 1]) {
      const cx = tx + s * (TW / 2 + 0.3);
      w.box(0.42, 0.05, 0.42, '#b48a5e', cx, 0.45, tz);
      for (const [ex, ez] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) w.box(0.04, 0.45, 0.04, '#9c7650', cx + ex * 0.18, 0.225, tz + ez * 0.18);
      w.box(0.05, 0.5, 0.42, '#b48a5e', cx + s * 0.19, 0.72, tz); // 背もたれ（テーブルの外がわ）
    }
    w.block(tx, tz, 0.7); w.block(tx - TW / 2 - 0.3, tz, 0.3); w.block(tx + TW / 2 + 0.3, tz, 0.3);
  },
};
// おうちのつくり（床のほかの壁・天井）。ないおうちは、奥の壁と左の壁（plainShell）
const SHELL = {
  // 屋根裏のロフト：屋根を横から切った形。奥は低い壁（軒）で、そこから手前へ上がる斜めの天井に梁。左右は三角の壁。手前の屋根はカメラの側なので作らない
  loft(w, house) {
    const s = house.size, half = s / 2, { eave, ridge, ridgeZ } = house.roof;
    w.box(s, eave, 0.1, house.wall, 0, eave / 2, -half);
    w.box(s, 0.25, 0.12, house.accent, 0, 0.12, -half + 0.08);
    // 左右の三角の壁（手前の側は、作らない屋根の線で切る）
    const frontY = ridge - (ridge - eave) * (half - ridgeZ) / (ridgeZ + half);
    const g = new THREE.Shape([[-half, 0], [-half, eave], [ridgeZ, ridge], [half, frontY], [half, 0]].map(([z, y]) => new THREE.Vector2(-z, y)));
    for (const x of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(g, { depth: 0.1, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: house.wall, roughness: 1 }));
      m.rotation.y = Math.PI / 2; m.position.x = x * half - 0.05; w.stage.add(m);
    }
    // 斜めの天井：板と梁を、天井の傾きに合わせた group に入れる（group の中では、z が斜めにはかった位置で + が棟の側、-y が下から見える面）
    const ang = Math.atan2(ridge - eave, ridgeZ + half), len = Math.hypot(ridgeZ + half, ridge - eave) + 0.1;
    const roof = new THREE.Group();
    roof.position.set(0, (eave + ridge) / 2, (ridgeZ - half) / 2);
    roof.rotation.x = -ang;
    roof.add(new THREE.Mesh(new THREE.BoxGeometry(s, 0.1, len), new THREE.MeshStandardMaterial({ color: '#dcc7a4', roughness: 1 })));
    for (const x of LOFT_RAFTERS) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, len), new THREE.MeshStandardMaterial({ color: '#a07a55', roughness: 1 }));
      r.position.set(x, -0.1, 0); roof.add(r);
    }
    w.stage.add(roof);
    w.roof = roof;
    w.box(s, 0.16, 0.16, '#a07a55', 0, ridge - 0.12, ridgeZ); // 棟木
  },
};
function plainShell(w, house) {
  const s = house.size, half = s / 2;
  w.box(s, 3.2, 0.1, house.wall, 0, 1.6, -half);
  w.box(0.1, 3.2, s, house.wall, -half, 1.6, 0);
  w.box(s, 0.25, 0.12, house.accent, 0, 0.12, -half + 0.08);
}
// 屋根裏のロフトの梁の位置（x）と、天窓の位置（x と、床の上での奥行き z）。屋根の形は data.js の HOUSES（roof）
// 時計の針が指す時刻（時間帯ごと。8.5 は 8時半）。TIME_LIGHT と同じ並び（朝・昼・夕方）
const CLOCK_HOURS = [8, 12.5, 17];
const LOFT_RAFTERS = [-2.9, -0.15, 2.4];
const LOFT_SKYLIGHT = { x: -1.3, z: -1.9 };
function plainFurniture(w, house) {
  const s = house.size, half = s / 2;
  w.box(1.8, 1.3, 0.06, '#dbe8ef', 1.1, 1.8, -half + 0.08);
  w.box(1.95, 0.08, 0.1, '#fbf6ec', 1.1, 1.13, -half + 0.1);
  w.cyl(0.6, 0.18, '#c8b4d6', -half + 1.3, 0.09, half - 1.6);
  w.box(1.1, 0.5, 0.7, house.accent, half - 1.2, 0.25, -half + 1.0);
  w.block(half - 1.2, -half + 1.0, 0.6);
}
// 時間帯ごとの光（設計書 3.7）：空の光・日ざしの色と強さ、おへやの背景に混ぜる色、窓のガラスの色（屋根裏のロフトの天窓）
const TIME_LIGHT = [
  { sky: '#f2f6ff', hemi: 2.25, sun: '#ffffff', sunI: 1.1, tint: '#dfe9f2', mix: 0.12, glass: '#d6e9f5' }, // 朝：すこし青みのある、すっきりした光
  { sky: '#fff8ee', hemi: 2.2, sun: '#ffffff', sunI: 1.2, tint: '#ffffff', mix: 0, glass: '#bfe0f5' }, // 昼：いままでの光
  { sky: '#ffd2a6', hemi: 1.95, sun: '#ffab6b', sunI: 1.05, tint: '#e69a62', mix: 0.22, glass: '#f6c08e' }, // 夕方：だいだい色
];
// おさんぽの景色（設計書 3.13）。kind：道の両わきに並べる物
const OUTDOOR = {
  front: { sky: '#dcecf3', ground: '#a9cf8f', path: '#e6d7b5' },
  park: { sky: '#dcecf3', ground: '#a9cf8f', path: '#e6d7b5', kind: 'trees' },
  river: { sky: '#d8e8f3', ground: '#b8cf93', path: '#e3d6b8', kind: 'river' },
  street: { sky: '#e6ecef', ground: '#d8d2c4', path: '#c9c2b2', kind: 'houses' },
};
// 相棒がうろうろするとき、家具や床の飾りを通り抜けないようにする（ぶつかる範囲は床の上の円）
// 相棒の絵には幅があるので、相棒の側にもこの半径をとる
const PET_RADIUS = 0.4;
function crosses(from, to, { x, z, r }) {
  // すでに範囲の中にいるとき（引っ越しの直後など）は、その範囲は気にしない（出られなくならないように）
  if (Math.hypot(from.x - x, from.z - z) < r + PET_RADIUS) return false;
  // 線分 from→to と、円の中心とのいちばん近い距離
  const dx = to.x - from.x, dz = to.z - from.z, len = dx * dx + dz * dz;
  const k = len ? Math.max(0, Math.min(1, ((x - from.x) * dx + (z - from.z) * dz) / len)) : 0;
  return Math.hypot(from.x + dx * k - x, from.z + dz * k - z) < r + PET_RADIUS;
}

export class World {
  constructor(el, { onPet, onGift, onAnchor }) {
    this.el = el;
    this.onPet = onPet;
    this.onGift = onGift; // おさんぽのプレゼントの箱をタップした
    this.onAnchor = onAnchor;
    this.yaw = 0;
    this.mode = 'room';
    this.clock = new THREE.Clock();
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      this.failed = true;
      el.classList.add('no-3d');
      return;
    }
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    this.hemi = new THREE.HemisphereLight(0xfff8ee, 0xcbb89a, 2.2);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(3, 6, 4);
    this.scene.add(sun);
    this.sun = sun;
    this.time = 1;
    this.stage = new THREE.Group();
    this.scene.add(this.stage);

    this.pet = new Card(1.3, { shadow: true });
    this.guest = new Card(1.2, { shadow: true });
    this.dish = new Card(0.55);
    this.food = new Card(0.45);
    this.gift = new Card(0.55, { shadow: true }); // おさんぽで見つけるプレゼントの箱
    this.scene.add(this.pet.group, this.guest.group, this.dish.group, this.food.group, this.gift.group);
    // カフェのお客さま（いまの席と奥の席）。一人ずつ独立して動く（setQueue）
    this.actors = [];
    this.petPos = new THREE.Vector3(0, 0, 0.5);
    this.petTarget = this.petPos.clone();
    this.wait = 1;
    this.personality = { speed: 1, wait: [2, 4] };
    this.happyUntil = 0;
    this.feel = FEEL_LOOKS.normal;
    this.mark = new Card(0.36);
    this.mark.mat.depthTest = false; this.mark.mesh.renderOrder = 10; // 相棒の絵にかかっても、手前に見える
    this.scene.add(this.mark.group);

    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    let startX = 0, lastX = 0, overPet = false, overGift = false, strokes = 0, dir = 0, lastYaw = 0;
    onDrag(this.renderer.domElement, {
      start: e => {
        startX = lastX = e.clientX; strokes = 0; dir = 0; lastYaw = this.yaw;
        overGift = this.hitCard(this.gift, e); // 箱は相棒より先に見る（重なっていても箱をあけられるように）
        overPet = !overGift && this.hitCard(this.pet, e);
      },
      move: e => {
        const dx = e.clientX - lastX;
        if (overPet) {
          // なでる：左右にこする。向きが変わるたびに1回
          const d = Math.sign(dx);
          if (d && d !== dir && Math.abs(e.clientX - startX) > 12) { dir = d; strokes++; if (strokes % 2 === 0) this.onPet?.('stroke'); }
        } else {
          this.yaw = Math.max(-0.45, Math.min(0.45, lastYaw - (e.clientX - startX) * 0.004));
        }
        lastX = e.clientX;
      },
      end: e => {
        if (overGift && Math.abs(e.clientX - startX) < 10) this.onGift?.();
        if (overPet && strokes < 2 && Math.abs(e.clientX - startX) < 10) this.onPet?.('tap');
      },
    });
    this.resize();
    new ResizeObserver(() => this.resize()).observe(el);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // 絵（Card）を指で押したか
  hitCard(card, e) {
    if (!card.group.visible) return false;
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    return this.ray.intersectObject(card.mesh).length > 0;
  }

  resize() {
    if (this.failed) return;
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  clearStage() {
    // カフェのお客さまは、カフェのときだけ
    for (const a of this.actors || []) this.scene.remove(a.card.group, a.mark.group);
    this.actors = [];
    this.blocks = []; // 相棒が通り抜けない範囲（block）
    // おへやの置き場所の飾り（床や台の絵は、影の形を共有しているので stage の外に置く）
    for (const d of this.slots?.values() || []) if (d.card) this.scene.remove(d.card.group);
    this.slots = new Map();
    this.otherTables = null;
    this.queueReady = false;
    this.movers = null; this.strolling = false; // おさんぽの景色（流れる物）
    this.gift?.set(null);
    for (const o of [...this.stage.children]) {
      this.stage.remove(o);
      o.traverse(m => { m.geometry?.dispose(); if (m.material && !m.material.map?.isCanvasTexture) m.material.dispose?.(); });
    }
  }

  // 相棒が通り抜けない範囲を足す（床の上の円）
  block(x, z, r) { this.blocks.push({ x, z, r }); }

  box(w, h, d, color, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.position.set(x, y, z);
    this.stage.add(m);
    return m;
  }
  // 壁掛けの時計（壁の手前の面 z に貼る）。針は時間帯の時刻（CLOCK_HOURS）を指す
  wallClock(x, y, z) {
    const face = this.cyl(0.22, 0.05, '#fbf6ec', x, y, z + 0.04); face.rotation.x = Math.PI / 2;
    const rim = this.cyl(0.25, 0.04, '#9c7650', x, y, z + 0.02); rim.rotation.x = Math.PI / 2;
    const t = CLOCK_HOURS[this.time] ?? CLOCK_HOURS[1], hand = (len, wd, turn) => {
      const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(wd, len, 0.015), new THREE.MeshStandardMaterial({ color: '#5b4a3e', roughness: 1 }));
      m.position.y = len / 2; g.add(m); g.position.set(x, y, z + 0.075); g.rotation.z = -turn * Math.PI * 2; this.stage.add(g);
    };
    hand(0.12, 0.03, (t % 12) / 12); // 短い針
    hand(0.18, 0.02, t % 1); // 長い針
  }
  cyl(r, h, color, x, y, z) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.position.set(x, y, z);
    this.stage.add(m);
    return m;
  }

  // ---- おへや ----
  // 時間帯の光（設計書 3.7）。0＝朝・1＝昼・2＝夕方。場所を作るとき（showRoom など）に使う
  setTimeOfDay(i) {
    this.time = i;
    if (!this.hemi) return;
    const L = TIME_LIGHT[i] || TIME_LIGHT[1];
    this.hemi.color.set(L.sky); this.hemi.intensity = L.hemi;
    this.sun.color.set(L.sun); this.sun.intensity = L.sunI;
  }

  // decor：置き場所と、そこに置いている絵 [{ slot, image }]（store.js の roomDecor）
  showRoom(house, decor = []) {
    if (this.failed) return;
    this.mode = 'room';
    this.clearStage();
    const s = house.size, half = s / 2;
    this.house = house;
    this.bounds = half - 0.9;
    this.scene.background = new THREE.Color(house.wall).lerp(new THREE.Color(TIME_LIGHT[this.time].tint), TIME_LIGHT[this.time].mix);
    this.box(s, 0.1, s, house.floor, 0, -0.05, 0);
    (SHELL[house.id] || plainShell)(this, house);
    (FURNITURE[house.id] || plainFurniture)(this, house);
    // 置き場所：枠を用意して、置いている絵を貼る
    for (const slot of house.slots) {
      const { h } = SLOT_SIZES[slot.size], [x, y, z] = slot.pos;
      if (slot.size === 'wall') {
        const f = new WallFrame(h, h * SLOT_WIDE);
        f.group.position.set(x, y, z);
        if (slot.tilt) f.group.rotation.x = slot.tilt;
        this.stage.add(f.group);
        this.slots.set(slot.id, { frame: f });
      } else {
        const card = new Card(h, { shadow: true, width: h * SLOT_WIDE });
        card.floor = y;
        if (y === 0) this.block(x, z, h * SLOT_WIDE * 0.35); // 床の飾りは、相棒が通り抜けない
        card.group.position.set(x, y, z);
        this.scene.add(card.group);
        this.slots.set(slot.id, { card });
      }
    }
    this.setDecor(decor);
    this.guest.set(null);
    this.dish.set(null);
    this.camBase = { pos: new THREE.Vector3(0, 2.6, s * 0.95), look: new THREE.Vector3(0, 0.8, -0.2) };
    this.petPos.set(0, 0, 0.3);
    this.petTarget.copy(this.petPos);
  }
  // 置き場所の絵を置き直す（decor は showRoom と同じ形）。いまのおへやにない置き場所は飛ばす
  setDecor(decor) {
    for (const { slot, image } of decor) {
      const d = this.slots?.get(slot.id);
      (d?.card || d?.frame)?.set(image);
    }
  }

  // ---- カフェ ----
  // 店全体ではなく、いま対応しているお客さまの席と相棒だけを映す（4.4）
  showCafe(level) {
    if (this.failed) return;
    this.mode = 'cafe';
    this.clearStage();
    this.guest.set(null); // カフェのお客さまは actors（setQueue）。店員さんの絵を残さない
    this.scene.background = new THREE.Color('#e6eadb');
    this.box(12, 0.1, 12, '#c9a77f', 0, -0.05, 0);
    this.box(12, 3.4, 0.1, '#e6eadb', 0, 1.7, -2.6);
    // カウンターは右奥（左奥は、待っているお客さまの席）
    this.box(3.2, 1.0, 0.8, '#a9795a', 2.7, 0.5, -2.0);
    this.box(3.3, 0.08, 0.9, '#e8d6bb', 2.7, 1.04, -2.0);
    // テーブルは小さく低めに。お客さまはテーブルの横に立って全身が見えるようにする
    this.cyl(0.5, 0.05, '#f3ead9', 0.15, 0.55, -0.35);
    this.cyl(0.06, 0.53, '#5b4a3e', 0.15, 0.27, -0.35);
    if (level >= 1) this.box(1.4, 1.6, 0.2, '#b9cfae', -2.6, 0.8, -2.4);
    if (level >= 2) { this.cyl(0.9, 0.05, '#e1b7a8', 3.2, 2.6, -1.8); this.cyl(0.04, 2.6, '#5b4a3e', 3.2, 1.3, -1.8); }
    this.guest.group.position.set(1.15, 0, -0.55);
    this.dish.group.position.set(0.15, 0.57, -0.3);
    // 奥の席：小さなテーブルと、その横に立つお客さま（何人座るかは setOthers）
    this.otherTables = OTHER_SEATS.map(([x, z]) => {
      const top = this.cyl(0.36, 0.05, '#f3ead9', x - 0.55, 0.5, z + 0.05), leg = this.cyl(0.05, 0.48, '#5b4a3e', x - 0.55, 0.25, z + 0.05);
      return [top, leg];
    });

    this.food.set(null);
    this.camBase = { pos: new THREE.Vector3(0.3, 2.0, 4.3), look: new THREE.Vector3(0.25, 0.75, -0.4) };
    this.petPos.set(-0.9, 0, 0.7);
    this.petTarget.copy(this.petPos);
  }
  // ---- コンビニ ----
  // おさんぽの外の景色（設計書 3.13）。look：'front'（家の前）・'park'・'river'・'street'
  // 家の前のほかは、道の両わきの物（木・家など）が手前へ流れて、相棒が歩いているように見せる（setStrolling）
  showOutdoor(look) {
    if (this.failed) return;
    this.mode = 'outdoor';
    this.clearStage();
    const L = OUTDOOR[look] || OUTDOOR.park;
    this.scene.background = new THREE.Color(L.sky).lerp(new THREE.Color(TIME_LIGHT[this.time].tint), TIME_LIGHT[this.time].mix);
    this.box(40, 0.1, 40, L.ground, 0, -0.05, -8);
    this.box(1.7, 0.02, 40, L.path, 0, 0.01, -8);
    this.movers = new THREE.Group();
    this.stage.add(this.movers);
    const take = m => { this.stage.remove(m); this.movers.add(m); return m; };
    if (look === 'front') {
      // 家の前：左におうちの壁と玄関、右に生け垣。流さない
      // おうち：奥行きのある箱に、切妻の屋根（2枚の板）と、玄関の段と小さなひさし
      const hx = -1.6, front = -2.5, depth = 3.2, hz = front - depth / 2;
      this.box(3.4, 2.6, depth, '#f3e6cf', hx, 1.3, hz);
      for (const side of [-1, 1]) {
        const roof = this.box(3.9, 0.16, depth / 2 + 0.55, '#c9705a', hx, 3.05, hz + side * (depth / 4 + 0.1));
        roof.rotation.x = side * 0.5;
      }
      this.box(3.5, 0.12, 0.12, '#8a6a48', hx, 2.62, front + 0.02);
      this.box(0.95, 1.9, 0.1, '#a27652', -1.0, 0.95, front + 0.04);
      this.box(0.08, 0.08, 0.08, '#f1c45a', -0.7, 0.95, front + 0.12);
      this.box(1.3, 0.12, 0.6, '#b9ad98', -1.0, 0.06, front + 0.3);
      this.box(1.3, 0.08, 0.5, '#8a6a48', -1.0, 2.1, front + 0.22);
      this.box(0.8, 0.6, 0.1, '#dbe8ef', -2.4, 1.6, front + 0.04);
      this.box(0.9, 0.08, 0.14, '#fffdf8', -2.4, 1.28, front + 0.08);
      for (let i = 0; i < 5; i++) this.box(0.08, 0.7, 0.08, '#fffdf8', 0.9 + i * 0.4, 0.35, -2.0);
      this.box(1.8, 0.08, 0.06, '#fffdf8', 1.7, 0.6, -2.0);
      this.ball(0.6, '#7fb26a', 1.9, 0.9, -2.9);
    } else {
      for (let z = -18; z < 4; z += 2.2) for (const side of [-1, 1]) {
        const x = side * (1.7 + Math.random() * 1.6), k = Math.random();
        if (L.kind === 'trees') { take(this.cyl(0.08, 0.7, '#8a6244', x, 0.35, z)); take(this.ball(0.45 + k * 0.25, k > 0.5 ? '#7fb26a' : '#93c27c', x, 1.0, z)); }
        if (L.kind === 'river') {
          if (side < 0) { take(this.box(2.6, 0.03, 2.2, '#9fc8e0', -3.0, 0.02, z)); take(this.box(0.05, 0.5, 0.05, '#7fa25e', -1.3, 0.25, z + k)); }
          else { take(this.cyl(0.08, 0.7, '#8a6244', x, 0.35, z)); take(this.ball(0.5, '#86b873', x, 1.0, z)); }
        }
        if (L.kind === 'houses') {
          const c = ['#f3e6cf', '#e9d4c4', '#e3e6d2', '#f0dcc0'][Math.floor(k * 4)];
          take(this.box(1.4, 1.6 + k, 1.9, c, side * 2.3, 0.8 + k / 2, z));
          take(this.box(0.5, 0.1, 1.6, ['#e2603f', '#5f8fc4', '#7fae6a', '#f1c45a'][Math.floor(k * 4)], side * 1.45, 1.2, z));
        }
      }
    }
    this.guest.set(null); this.dish.set(null); this.food.set(null);
    this.camBase = { pos: new THREE.Vector3(0, 2.3, 5.4), look: new THREE.Vector3(0, 0.8, -1.0) };
    this.petPos.set(look === 'front' ? -0.4 : -0.2, 0, look === 'front' ? -1.2 : 0.3);
    this.petTarget.copy(this.petPos);
  }
  // おさんぽで歩いている間：景色が手前へ流れ、相棒はその場で跳ねる
  setStrolling(on) { this.strolling = !!on; }
  // プレゼントの箱：道の少し先に置く。null で消す
  async setGift(url) {
    this.gift.set(url);
    this.gift.group.position.set(0.85, 0, -0.6);
  }
  ball(r, color, x, y, z) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.position.set(x, y, z);
    this.stage.add(m);
    return m;
  }

  showShop() {
    if (this.failed) return;
    this.mode = 'shop';
    this.clearStage();
    this.scene.background = new THREE.Color('#eef1ea');
    this.box(12, 0.1, 12, '#d9d4c6', 0, -0.05, 0);
    this.box(12, 3.4, 0.1, '#f3f4ee', 0, 1.7, -2.6);
    this.box(12, 0.35, 0.12, '#7fae6a', 0, 3.0, -2.5);
    // 棚と商品
    const colors = ['#e2603f', '#f1c45a', '#5f8fc4', '#c48ab8', '#7fae6a', '#e9a985'];
    for (const x of [-2.6, -1.0]) {
      this.box(1.4, 2.0, 0.6, '#c9b79c', x, 1.0, -2.1);
      for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++)
        this.box(0.24, 0.3, 0.24, colors[(row * 4 + i + (x > -2 ? 2 : 0)) % colors.length], x - 0.48 + i * 0.32, 0.45 + row * 0.6, -1.95);
    }
    this.box(1.4, 0.75, 0.7, '#a7c4d6', 1.5, 0.375, -1.8);
    this.box(1.5, 0.08, 0.8, '#f3f4ee', 1.5, 0.79, -1.8);
    this.guest.group.position.set(0.75, 0, -1.0); // 店員さんはカウンターの手前に立つ
    this.dish.set(null); this.food.set(null);
    this.camBase = { pos: new THREE.Vector3(0, 2.2, 4.4), look: new THREE.Vector3(0, 0.9, -0.8) };
    this.petPos.set(-0.4, 0, 0.6);
    this.petTarget.copy(this.petPos);
  }
  setGuest(url) { return this.guest.set(url); }
  // カフェのお客さまの並び。list：[{ no, image, mark }]（0 がいまの席、1〜 が奥の席。no はお客さまの通し番号、mark は頭の上の吹き出しの絵）
  // 前と比べて、いなくなった人は右へ歩いて消え、残った人は新しい席へ跳ねながら移り、新しい人は左奥から入ってくる
  // カフェに入った直後（1回目）は、動かさずに並べる
  setQueue(list) {
    if (this.failed || this.mode !== 'cafe') return;
    const instant = !this.queueReady;
    this.queueReady = true;
    const M = GUEST_MOVE, nos = list.map(x => x.no);
    for (const a of this.actors) if (!a.leaving && !nos.includes(a.no)) {
      a.leaving = true;
      a.target.set(a.pos.x + M.exitBy[0], 0, a.pos.z + M.exitBy[1]);
      a.mark.set(null);
    }
    list.forEach((x, slot) => {
      const [sx, sz] = CAFE_SLOTS[slot];
      let a = this.actors.find(a => a.no === x.no && !a.leaving);
      if (!a) {
        a = { no: x.no, card: new Card(1.2, { shadow: true }), mark: new Card(0.45), pos: new THREE.Vector3(), target: new THREE.Vector3(), alpha: 1, size: slot ? M.backScale : 1, delay: 0 };
        this.scene.add(a.card.group, a.mark.group);
        a.pos.set(sx, 0, sz);
        if (!instant) { a.pos.x += M.enterFrom[0]; a.pos.z += M.enterFrom[1]; a.alpha = 0; a.delay = M.enterDelay; a.entering = true; }
        this.actors.push(a);
      }
      a.slot = slot;
      a.target.set(sx, 0, sz);
      a.card.set(x.image);
      a.mark.set(slot ? x.mark : null);
    });
    this.otherTables?.forEach((t, i) => t.forEach(m => (m.visible = i < list.length - 1)));
    this.el.dataset.waiting = list.length - 1;
  }
  // いま対応しているお客さま（吹き出しを出す相手）
  frontGuest() { return this.actors.find(a => a.slot === 0 && !a.leaving); }
  // いまの席のお客さまが席に着いたら解決する（話し始めるのを待つのに使う）。3D が使えないときは、すぐ
  whenSeated() {
    if (this.failed || this.mode !== 'cafe') return Promise.resolve();
    return new Promise(res => (this.seatWaiters ??= []).push(res));
  }
  setDish(url, where) {
    this.dish.set(url);
    this.dishWhere = where; // 'pet' | 'table'
  }
  walkPetTo(x, z) { this.petTarget.set(x, 0, z); this.forcedWalk = true; }

  // ---- 相棒 ----
  setPet(url, personality) { this.pet.set(url); if (personality) this.personality = personality; }
  setFood(url) { this.food.set(url); this.foodUntil = this.clock.elapsedTime + 3; }
  happy() { this.happyUntil = this.clock.elapsedTime + 1.2; }
  // 話している間（吹き出しが出ている間）：口あけの絵があれば交互に、なければ小さく上下に揺れる（3.8）
  talk(ms) {
    if (this.failed) return;
    this.talkUntil = ms ? this.clock.elapsedTime + ms / 1000 : 0;
    if (ms) this.el.dataset.talking = '1'; else delete this.el.dataset.talking;
  }
  // 表情の差分（3.8）。still：いまの気持ちの絵、talk：話している間に交互に出す絵（なければ null）
  async setFaces(still, talk) {
    if (this.failed) return;
    const key = `${still}|${talk}`;
    if (key === this.faceKey) return;
    this.faceKey = key;
    this.faceStill = this.faceTalk = null; // 読み込むまでは、いまの絵のまま
    const [a, b] = await Promise.all([still ? loadTexture(still).catch(() => null) : null, talk ? loadTexture(talk).catch(() => null) : null]);
    if (key !== this.faceKey) return;
    this.faceStill = a; this.faceTalk = b;
  }
  // 気持ち（store.js の feeling の値。null なら記号を出さない）
  setFeeling(f) {
    if (this.failed) return;
    if (f === this.feelName) return;
    this.feelName = f;
    this.el.dataset.feeling = f || '';
    this.feel = FEEL_LOOKS[f] || FEEL_LOOKS.normal;
    this.mark.set(f ? this.feel.mark : null);
    this.markFrom = this.clock.elapsedTime;
    if (this.feel.stay && !this.forcedWalk) this.petTarget.copy(this.petPos);
  }
  hidePet(hidden) { this.pet.group.visible = !hidden && !!this.pet.url; }

  frame() {
    const dt = Math.min(0.05, this.clock.getDelta()), t = this.clock.elapsedTime;
    if (!this.camBase) return;
    // カメラ
    const base = this.camBase, off = base.pos.clone().sub(base.look), look = base.look.clone();
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    const portrait = this.camera.aspect < 0.9;
    if (portrait) { off.multiplyScalar(this.mode === 'cafe' ? 1.95 : 1.25); if (this.mode === 'cafe') look.x -= 0.1;
      if (this.mode === 'shop') off.multiplyScalar(1.2); }
    this.camera.position.copy(look).add(off);
    this.camera.lookAt(look);

    // 相棒のうろうろ（性格で動き方が変わる）
    const feel = this.feel;
    if (this.mode === 'room' && !this.forcedWalk && !feel.stay) {
      this.wait -= dt;
      if (this.wait <= 0 && this.petPos.distanceTo(this.petTarget) < 0.05) {
        const b = this.bounds || 2, [a, c] = this.personality.wait;
        const near = this.personality.id === 'clingy' ? 0.45 : 1, narrow = portrait ? Math.min(1, 0.8 / b) : 1;
        // 行き先までのまっすぐな道が、家具や床の飾りにかからないものを選ぶ。何回か選んでもだめなら、この回は動かない
        const next = new THREE.Vector3();
        for (let i = 0; i < 8; i++) {
          next.set((Math.random() * 2 - 1) * b * near * narrow, 0, (Math.random() * 2 - 1) * b * 0.7 * near + 0.4);
          if (!this.blocks.some(o => crosses(this.petPos, next, o))) { this.petTarget.copy(next); break; }
        }
        this.wait = (a + Math.random() * (c - a)) * feel.rest;
      }
    }
    const to = this.petTarget.clone().sub(this.petPos), dist = to.length();
    const moving = dist > 0.03 || this.strolling;
    // おさんぽの景色を流す（手前に来たら奥へ戻す）
    if (this.strolling && this.movers) for (const m of this.movers.children) { m.position.z += dt * 1.6; if (m.position.z > 4.5) m.position.z -= 22; }
    const pace = this.forcedWalk ? 1 : feel.speed || 0.5;
    if (moving) this.petPos.add(to.multiplyScalar(Math.min(1, (dt * 1.2 * pace * (this.personality.speed || 1)) / dist)));
    else this.forcedWalk = false;
    const wave = r => Math.abs(Math.sin(t * r));
    const hop = t < this.happyUntil ? wave(14) * 0.25
      : feel.jump ? Math.max(0, Math.sin(t * feel.hopRate)) * feel.hop // ぴょんぴょん
      : feel.stay ? wave(feel.hopRate) * feel.hop // その場で足ぶみ
      : moving ? wave(feel.hopRate) * feel.hop : Math.sin(t * 2) * 0.015 + (feel === FEEL_LOOKS.cheerful ? wave(4) * 0.04 : 0);
    this.pet.group.position.set(this.petPos.x, hop, this.petPos.z);
    this.face(this.pet.group); this.face(this.guest.group); this.face(this.dish.group); this.face(this.food.group);
    this.moveGuests(dt, t);
    if (feel.turn && !this.forcedWalk) this.pet.group.rotation.y += feel.turn; // すねて、こちらを向かない
    // 表情の差分と口パク。差分がない子は、基本の絵のまま
    const talking = t < (this.talkUntil || 0);
    if (!talking && this.el.dataset.talking) delete this.el.dataset.talking;
    const face = talking && this.faceTalk && Math.floor(t * 7) % 2 ? this.faceTalk : this.faceStill;
    if (face && this.pet.mat.map !== face) { this.pet.mat.map = face; this.pet.mat.needsUpdate = true; }
    const chatter = talking && !this.faceTalk ? Math.abs(Math.sin(t * 16)) * 0.035 : 0;
    this.pet.group.position.y += chatter;
    const squash = feel.squash || 1;
    this.pet.mesh.scale.y = this.pet.height * squash * (1 + Math.sin(t * 2.4) * 0.015);
    this.pet.mesh.position.y = this.pet.mesh.scale.y / 2;
    // 頭の上の記号：小さく、ふわふわ浮かせる
    const mg = this.mark.group;
    if (this.mark.url) {
      mg.visible = this.pet.group.visible;
      // 頭の右上に、絵に少しかかるように（吹き出しは頭の真上に出るので、少し横にずらす）
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).multiplyScalar(this.pet.mesh.scale.x * 0.3);
      let rise = Math.sin(t * 3) * 0.03, alpha = 1;
      if (feel.pulse) {
        // 出てすぐ、上へ浮きながら消える。次に出るまでは見えない
        const k = ((t - this.markFrom) % feel.pulse) / Math.min(1.4, feel.pulse * 0.85);
        rise = Math.min(k, 1) * 0.3; alpha = k >= 1 ? 0 : k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      }
      let size = 1;
      if (feel.pop) {
        // 小さく出て、ぽんとふくらむ（少し大きくなってから戻る）
        const k = ((t - this.markFrom) % feel.pop) / 0.35;
        size = k >= 1 ? 1 : k < 0.6 ? 0.4 + k / 0.6 * 0.75 : 1.15 - (k - 0.6) / 0.4 * 0.15;
      }
      mg.scale.setScalar(size);
      this.mark.mat.opacity = alpha;
      mg.position.set(this.petPos.x + right.x, hop + this.pet.mesh.scale.y * 0.8 + rise, this.petPos.z + right.z);
      this.face(mg);
    }

    if (this.food.group.visible) {
      this.food.group.position.set(this.petPos.x + 0.6, 0, this.petPos.z + 0.2);
      if (t > this.foodUntil) this.food.set(null);
    }
    if (this.dish.group.visible && this.dishWhere === 'pet') this.dish.group.position.set(this.petPos.x + 0.35, 1.05 + hop, this.petPos.z + 0.1);
    if (this.dish.group.visible && this.dishWhere === 'table') this.dish.group.position.set(0.15, 0.58, -0.3);

    for (const d of this.slots?.values() || []) if (d.card) { this.face(d.card.group); d.card.ground(); }
    if (this.gift.group.visible) { this.face(this.gift.group); this.gift.ground(); }
    this.pet.ground(); this.guest.ground();
    for (const a of this.actors) a.card.ground();
    this.renderer.render(this.scene, this.camera);

    // 吹き出しの位置
    if (this.onAnchor) {
      const head = (who) => {
        const g = who.group, v = new THREE.Vector3(g.position.x, g.position.y + who.height * 1.02, g.position.z).project(this.camera);
        return { x: (v.x + 1) / 2 * this.el.clientWidth, y: (1 - v.y) / 2 * this.el.clientHeight, visible: g.visible };
      };
      const front = this.mode === 'cafe' ? this.frontGuest() : null;
      this.onAnchor({ pet: head(this.pet), guest: front ? { ...head(front.card), visible: front.card.group.visible && front.alpha > 0.5 } : head(this.guest) });
    }
  }
  // カフェのお客さまを、一人ずつ動かす（setQueue で決めた行き先へ）
  moveGuests(dt, t) {
    const M = GUEST_MOVE;
    const front = this.frontGuest();
    if (this.seatWaiters?.length && (!front || (!front.entering && front.pos.distanceTo(front.target) < 0.01))) {
      this.seatWaiters.splice(0).forEach(res => res());
    }
    for (const a of [...this.actors]) {
      if (a.delay > 0) { a.delay -= dt; a.card.group.visible = a.mark.group.visible = false; continue; }
      const to = a.target.clone().sub(a.pos), dist = to.length(), moving = dist > 0.01;
      if (moving) a.pos.add(to.multiplyScalar(Math.min(1, (M.speed * dt) / dist)));
      if (a.leaving) a.alpha = Math.max(0, a.alpha - dt / M.fade);
      else if (a.entering) { a.alpha = Math.min(1, a.alpha + dt / M.fade); if (a.alpha >= 1) a.entering = false; }
      if (a.leaving && (a.alpha <= 0 || !moving)) {
        this.scene.remove(a.card.group, a.mark.group);
        this.actors.splice(this.actors.indexOf(a), 1);
        continue;
      }
      const want = a.slot ? M.backScale : 1;
      a.size += (want - a.size) * Math.min(1, dt * 6);
      const hop = moving ? Math.abs(Math.sin(t * M.hopRate + a.no)) * M.hop : 0;
      const g = a.card.group;
      g.visible = !!a.card.url && !!a.card.mat.map;
      g.position.set(a.pos.x, hop, a.pos.z);
      g.scale.setScalar(a.size);
      a.card.mat.opacity = a.alpha;
      this.face(g);
      // 頭の上の吹き出し（奥の席のときだけ。ふわふわ）
      const m = a.mark.group;
      m.visible = !!a.mark.url && !!a.mark.mat.map && g.visible;
      m.position.set(a.pos.x, hop + 1.2 * a.size + 0.04 + Math.sin(t * 2 + a.no) * 0.02, a.pos.z);
      a.mark.mat.opacity = a.alpha;
      this.face(m);
    }
  }
  face(g) { g.rotation.y = Math.atan2(this.camera.position.x - g.position.x, this.camera.position.z - g.position.z); }
}
