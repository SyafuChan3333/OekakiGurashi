// 3Dの世界。おへやとカフェを three.js で描く。
// 絵（相棒・お客さま・料理）は板に貼って、いつもカメラのほうを向かせる。
import * as THREE from './three.js';
import { onDrag } from './input.js';
import { SLOT_SIZES, SLOT_WIDE, SHOP, CAFE } from './data.js';
import { buildModel } from './furniture.js';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';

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
// 奥の壁（z = -2.65）から離して、絵が回ったり入ってきたりしても壁に埋もれないようにする
const OTHER_SEATS = [[-0.25, -0.85], [-1.3, -0.2], [-0.75, -1.75]];
// カフェの手前の位置（x, z）。相棒といまのお客さまは、画面の下のほうになっても手前に出す（奥の席との間をあける）
// table：いまのお客さまのテーブル　guest：いまのお客さま　pet：相棒の立つ場所　serve：料理を出すときに相棒が行く場所
export const CAFE_SPOTS = { table: [0.2, 0.7], guest: [1.2, 0.5], pet: [-0.5, 2.0], serve: [-0.35, 1.2] };
// カフェのお客さまの並び（設計書 4.4）。0 がいま対応している席、1〜 が奥の席
const CAFE_SLOTS = [CAFE_SPOTS.guest, ...OTHER_SEATS];
// お客さまの動き：入るときは左奥から、出るときは右へ。ぴょこぴょこ跳ねながら歩き、入退場はフェードする
const GUEST_MOVE = {
  speed: 1.8, // 1秒に進む距離
  fade: 0.6, // フェードの秒数
  enterFrom: [-1.4, 0], // 入ってくるお客さまは、自分の席からこれだけずれたところから歩いてくる
  exitBy: [2.4, 0.5], // 出ていくお客さまは、いまの場所からこれだけ歩いて消える
  enterDelay: 0.7, // 前の人が動き出してから、新しい人が入ってくるまで。帰る人が消えきってから（fade より長く）入れる。帰った人がそのまま並び直すことがあるので（設計書 3.19）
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

// 外のファイル（glTF）の家具（試し。設計書 3.17）：読めたら、代わりの形（build で作った箱）を外して入れ替える
// 取り付け点（anchor_*）は代わりのほうに残す。同じファイルは1回だけ読む。読めなかったときは代わりのまま
const gltfCache = new Map();
function swapInGltf(object, src) {
  if (!gltfCache.has(src)) gltfCache.set(src, new GLTFLoader().loadAsync(src).catch(err => { console.warn('家具のモデルが読めない', src, err); return null; }));
  gltfCache.get(src).then(gltf => {
    if (!gltf || !object.parent) return; // 読めなかった・読み終わる前に場所を移った
    for (const c of [...object.children]) if (!c.name.startsWith('anchor_')) object.remove(c);
    const model = gltf.scene.clone();
    model.name = 'gltf';
    object.add(model);
  });
}

// おうちのつくり（床のほかの壁・天井）。ないおうちは、奥の壁と左の壁（plainShell）。家具はここに入れない（furniture.js と data.js の HOUSES の furniture。設計書 3.17）
const SHELL = {
  // 和室：たたみのへりと、奥の壁の鴨居（障子の上の横木）
  washitsu(w, house) {
    plainShell(w, house);
    for (const x of [-1, 1]) w.box(0.05, 0.012, house.size, '#7d6a48', x, 0.006, 0);
    for (const z of [-1, 1]) w.box(house.size, 0.012, 0.05, '#7d6a48', 0, 0.006, z);
    w.box(house.size, 0.1, 0.1, '#9c7650', 0, 2.55, -house.size / 2 + 0.1);
  },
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
    w.box(s, 0.16, 0.16, '#a07a55', 0, ridge - 0.12, ridgeZ); // 棟木
    // 天窓（斜めの天井。カメラのほうを向いた面に、ガラスと枠）。ガラスの色は時間帯で変わる（部分の名前 glass）
    const sky = LOFT_SKYLIGHT, u = (sky.z - roof.position.z) / Math.cos(roof.rotation.x);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.02, 1.4), new THREE.MeshBasicMaterial());
    glass.name = 'glass'; glass.position.set(sky.x, -0.06, u); roof.add(glass);
    for (const [fw, fd, dx, du] of [[1.24, 0.08, 0, -0.72], [1.24, 0.08, 0, 0.72], [0.08, 1.52, -0.58, 0], [0.08, 1.52, 0.58, 0], [1.1, 0.05, 0, 0]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.06, fd), new THREE.MeshStandardMaterial({ color: '#fbf6ec', roughness: 1 }));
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
  },
};
function plainShell(w, house) {
  const s = house.size, half = s / 2;
  w.box(s, 3.2, 0.1, house.wall, 0, 1.6, -half);
  w.box(0.1, 3.2, s, house.wall, -half, 1.6, 0);
  w.box(s, 0.25, 0.12, house.accent, 0, 0.12, -half + 0.08);
}
// カフェのつくり（設計書 3.12）：奥の壁と、増築であく入り口。二間の店はアーチの奥にもう一部屋、テラスのある店はガラス戸の外にテラス
// 入り口の位置と大きさは data.js の CAFE（置き場所の位置もそれに合わせている）
const CAFE_WALL = { accent: '#a9795a', h: 3.4, back: -2.65, t: 0.1 };
// 増築の段階ごとの見た目（スマホでも変化がすぐわかるように、真ん中に出る物で変える）
// 小さな店：落ち着いた色。二間の店：壁を暖かい色にして、腰壁と旗飾り・テーブルクロスで鮮やかに。テラスのある店：ガラス戸から日ざしが差し、床に光の窓
const CAFE_LOOKS = [
  { wall: '#e6eadb', floor: '#c9a77f', cloth: '#f3ead9' },
  { wall: '#f6e6cc', floor: '#c99d70', cloth: '#f2a48e', wainscot: '#9fc79a', bunting: ['#e2603f', '#f1c45a', '#5f8fc4', '#7fae6a', '#e8a6a0'] },
  { wall: '#fbeed6', floor: '#d4aa7a', cloth: '#f2a48e', wainscot: '#9fc79a', bunting: ['#e2603f', '#f1c45a', '#5f8fc4', '#7fae6a', '#e8a6a0'],
    light: { hemi: 1.12, sun: 1.5, color: '#ffe2a8', mix: 0.5 }, sunbeam: true },
];
// 穴（アーチ・戸）をあけた壁の板。x0〜x1 の幅で、z は板の奥の面。holes：[{ x, w, h, arch }]（arch なら上が半円）
function holedWall(w, { x0, x1, z, color, wainscot }, holes) {
  const W = CAFE_WALL, shape = new THREE.Shape([[x0, 0], [x1, 0], [x1, W.h], [x0, W.h]].map(([x, y]) => new THREE.Vector2(x, y)));
  for (const o of holes) {
    const r = o.w / 2, top = o.arch ? o.h - r : o.h, p = new THREE.Path();
    p.moveTo(o.x - r, 0); p.lineTo(o.x + r, 0); p.lineTo(o.x + r, top);
    if (o.arch) p.absarc(o.x, top, r, 0, Math.PI, false); else p.lineTo(o.x - r, top);
    p.lineTo(o.x - r, 0);
    shape.holes.push(p);
  }
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: W.t, bevelEnabled: false, curveSegments: 16 }), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  m.position.z = z;
  w.stage.add(m);
  // 足もとの帯と、腰壁（あれば。上に細い縁）。穴のところは切る
  let a0 = x0;
  for (const [a, b] of [...holes.map(o => [o.x - o.w / 2, o.x + o.w / 2]).sort((p, q) => p[0] - q[0]), [x1, x1]]) {
    if (a > a0) {
      const cx = (a + a0) / 2, f = z + W.t;
      w.box(a - a0, 0.25, 0.04, W.accent, cx, 0.125, f + 0.02);
      if (wainscot) { w.box(a - a0, 1.0, 0.02, wainscot, cx, 0.5, f + 0.01); w.box(a - a0, 0.05, 0.05, '#fbf6ec', cx, 1.0, f + 0.025); }
    }
    a0 = b;
  }
}
// ガラス戸と、その外のテラス（石の床・生け垣・空）。z は戸のある壁の板の奥の面
function cafeTerrace(w, door, z) {
  const W = CAFE_WALL, mid = z + W.t / 2;
  const glass = new THREE.MeshStandardMaterial({ color: '#dff1f8', roughness: 0.2, transparent: true, opacity: 0.25 });
  const g = new THREE.Mesh(new THREE.BoxGeometry(door.w, door.h, 0.02), glass);
  g.position.set(door.x, door.h / 2, mid); w.stage.add(g);
  for (const dx of [-door.w / 2, 0, door.w / 2]) w.box(0.06, door.h, 0.08, '#fbf6ec', door.x + dx, door.h / 2, mid);
  w.box(door.w + 0.06, 0.06, 0.08, '#fbf6ec', door.x, door.h, mid);
  w.box(5, 0.1, 4, '#d9d4c6', door.x, -0.05, z - 2);
  w.box(5, 0.9, 0.5, '#7fb26a', door.x, 0.45, z - 3.2);
  w.box(8, 3.3, 0.1, '#cfe6f2', door.x, 1.65, z - 4.5); // 空（奥の壁より上に出ないように）
}
function cafeShell(w, level, look) {
  const { arch, door } = CAFE, W = CAFE_WALL, hasArch = level >= arch.level, hasDoor = level >= door.level;
  holedWall(w, { x0: -9, x1: 9, z: W.back, color: look.wall, wainscot: look.wainscot }, [hasArch && { ...arch, arch: true }, hasDoor && door].filter(Boolean));
  // 旗飾り：奥の壁の上に、ゆるく垂れた糸と三角の旗
  if (look.bunting) {
    const z = W.back + W.t + 0.06, sag = t => 3.05 - 0.18 * Math.sin(Math.PI * t);
    for (const [x0, x1] of [[-2.6, 0.6], [0.6, 3.6]]) {
      const n = 7;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, y = sag(t);
        const flag = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 3), new THREE.MeshStandardMaterial({ color: look.bunting[(i + (x0 > 0 ? 2 : 0)) % look.bunting.length], roughness: 1 }));
        flag.rotation.z = Math.PI; flag.position.set(x, y - 0.13, z); flag.scale.z = 0.15; w.stage.add(flag);
      }
      for (let i = 0; i < 8; i++) { const a = i / 8, b = (i + 1) / 8; w.stage.add(rodMesh(new THREE.Vector3(x0 + (x1 - x0) * a, sag(a), z), new THREE.Vector3(x0 + (x1 - x0) * b, sag(b), z), 0.008, '#8a6a48')); }
    }
  }
  // 日ざし：ガラス戸（右）から、斜めに差しこむ光の筋と、床に落ちた窓の形の光
  if (look.sunbeam) {
    const patch = new THREE.MeshBasicMaterial({ color: '#fff8dc', transparent: true, opacity: 0.6, depthWrite: false });
    // 床の光：窓の4つの枠の形を、手前左へのびた平行四辺形に
    const px = 0.35, pz = 0.25, pw = 0.7, pd = 0.6, skew = -0.45; // スマホでも見える、真ん中の手前の床
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const g = new THREE.PlaneGeometry(pw, pd); g.rotateX(-Math.PI / 2);
      const pos = g.attributes.position; for (let k = 0; k < pos.count; k++) pos.setX(k, pos.getX(k) + pos.getZ(k) * skew);
      const m = new THREE.Mesh(g, patch); m.position.set(px + i * (pw + 0.07) + j * (pd + 0.07) * skew, 0.012, pz + j * (pd + 0.07)); m.renderOrder = -1; w.stage.add(m);
    }
    // 光の筋：上の右から床の光へ
    for (const [dx, op] of [[0, 1], [0.7, 0.7], [-0.6, 0.55]]) {
      const top = new THREE.Vector3(3.6 + dx, 3.4, -2.3), bot = new THREE.Vector3(0.6 + dx * 0.8, 0, 0.5);
      w.stage.add(rodMesh(top, bot, 0.32, null, new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.15 * op, depthWrite: false, side: THREE.DoubleSide })));
    }
  }
  // 二間の店：アーチの奥の部屋（床・奥の壁・左右の壁）
  if (hasArch) {
    const { w: rw, back } = arch.room, depth = W.back - back, x0 = arch.x - rw / 2, x1 = arch.x + rw / 2;
    w.box(rw, 0.1, depth, '#c49f76', arch.x, -0.05, (W.back + back) / 2);
    holedWall(w, { x0, x1, z: back - W.t, color: '#f0e2cf' }, []);
    for (const s of [-1, 1]) w.box(0.1, W.h, depth, '#ead8c0', arch.x + s * rw / 2, W.h / 2, (W.back + back) / 2);
  }
  if (hasDoor) cafeTerrace(w, door, W.back);
}
// a から b へのびる棒（cafeShell の旗飾りの糸・光の筋）。material を渡せばそれを使う
function rodMesh(a, b, r, color, material) {
  const d = new THREE.Vector3().subVectors(b, a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 12, 1, true), material || new THREE.MeshStandardMaterial({ color, roughness: 1 }));
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
// 時計の針（部分の名前 hour_hand・minute_hand）が指す時刻（時間帯ごと。8.5 は 8時半）。TIME_LIGHT と同じ並び（朝・昼・夕方）
const CLOCK_HOURS = [8, 12.5, 17];
// 屋根裏のロフトの梁の位置（x）と、天窓の位置（x と、床の上での奥行き z）。屋根の形は data.js の HOUSES（roof）
const LOFT_RAFTERS = [-2.9, -0.15, 2.4];
const LOFT_SKYLIGHT = { x: -1.3, z: -1.9 };
// 時間帯ごとの光（設計書 3.7）：空の光・日ざしの色と強さ、おへやの背景に混ぜる色、窓のガラスの色（部分の名前 glass）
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
    if (this.lightBoost) { this.lightBoost = null; this.setTimeOfDay(this.time); }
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
    // 場所が足す光（テラスのある店の日ざしなど。CAFE_LOOKS の light）。場所を作り直すと消える（clearStage）
    const B = this.lightBoost;
    if (B) { this.hemi.intensity *= B.hemi; this.sun.intensity *= B.sun; this.sun.color.lerp(new THREE.Color(B.color), B.mix); }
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
    const placed = this.placeFurniture(house.furniture || []);
    this.applyTime();
    this.placeSlots(house.slots, placed);
    this.setDecor(decor);
    this.guest.set(null);
    this.dish.set(null);
    this.camBase = { pos: new THREE.Vector3(0, 2.6, s * 0.95), look: new THREE.Vector3(0, 0.8, -0.2) };
    this.petPos.set(0, 0, 0.3);
    this.petTarget.copy(this.petPos);
  }
  // 置き場所：枠を用意する（絵は setDecor で貼る）。家具の上の置き場所は、その家具の取り付け点の位置（placed は placeFurniture が返したもの）
  placeSlots(slots, placed) {
    for (const slot of slots) {
      const { h } = SLOT_SIZES[slot.size], [x, y, z] = slot.at ? placed.get(slot.at.furniture).anchor(slot.at.anchor).getWorldPosition(new THREE.Vector3()).toArray() : slot.pos;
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
  }
  // 立体の家具を置く（設計書 3.17）。list は data.js の HOUSES の furniture。置いた家具を id ごとに返す（置き場所の at から使う）
  placeFurniture(list) {
    const placed = new Map();
    for (const f of list) {
      const m = buildModel(f.model), o = m.object, rot = THREE.MathUtils.degToRad(f.rotY || 0), k = f.scale ?? 1, [px, py, pz] = f.pos;
      o.position.set(px, py, pz); o.rotation.y = rot; o.scale.setScalar(k);
      this.stage.add(o);
      o.updateMatrixWorld(true);
      // 通り抜けない範囲を、置いた向き・大きさに合わせて床の上に移す
      for (const { x, z, r } of m.blocks) this.block(px + k * (x * Math.cos(rot) + z * Math.sin(rot)), pz + k * (-x * Math.sin(rot) + z * Math.cos(rot)), r * k);
      if (m.src) swapInGltf(o, m.src);
      placed.set(f.id || f.model, m);
    }
    return placed;
  }
  // 時間帯に合わせて、名前の付いた部分を変える（窓のガラスの色、時計の針）。家具のモデルの中身は知らなくてよい
  applyTime() {
    const L = TIME_LIGHT[this.time] || TIME_LIGHT[1], t = CLOCK_HOURS[this.time] ?? CLOCK_HOURS[1];
    this.stage.traverse(o => {
      if (o.name === 'glass') o.material.color.set(L.glass);
      if (o.name === 'hour_hand') o.rotation.z = -((t % 12) / 12) * Math.PI * 2;
      if (o.name === 'minute_hand') o.rotation.z = -(t % 1) * Math.PI * 2;
    });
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
  // 内装は data.js の CAFE（設計書 3.12）。増築の段階（level）で、奥の部屋（二間の店）とテラス（テラスのある店）が見えるようになる
  // decor：置き場所と、そこに置いている絵（store.js の cafeDecor）
  showCafe(level, decor = []) {
    if (this.failed) return;
    this.mode = 'cafe';
    this.clearStage();
    this.guest.set(null); // カフェのお客さまは actors（setQueue）。店員さんの絵を残さない
    const look = CAFE_LOOKS[Math.min(level, CAFE_LOOKS.length - 1)];
    this.scene.background = new THREE.Color(look.wall);
    this.box(18, 0.1, 8.65, look.floor, 0, -0.05, 1.675); // 床は奥の壁まで（奥の部屋とテラスの床は cafeShell）
    cafeShell(this, level, look);
    this.lightBoost = look.light || null; this.setTimeOfDay(this.time); // テラスのある店は、日ざしで明るく
    const has = x => (x.level || 0) <= level;
    const placed = this.placeFurniture(CAFE.furniture.filter(has));
    this.placeSlots(CAFE.slots.filter(has), placed);
    this.setDecor(decor);
    // テーブルは小さく低めに。お客さまはテーブルの横に立って全身が見えるようにする
    const [tx, tz] = CAFE_SPOTS.table;
    this.cyl(0.5, 0.05, look.cloth, tx, 0.55, tz);
    this.cyl(0.06, 0.53, '#5b4a3e', tx, 0.27, tz);
    this.guest.group.position.set(CAFE_SPOTS.guest[0], 0, CAFE_SPOTS.guest[1]);
    this.dish.group.position.set(tx, 0.57, tz + 0.05);
    // 奥の席：小さなテーブルと、その横に立つお客さま（何人座るかは setOthers）
    this.otherTables = OTHER_SEATS.map(([x, z]) => {
      const top = this.cyl(0.36, 0.05, look.cloth, x - 0.55, 0.5, z + 0.05), leg = this.cyl(0.05, 0.48, '#5b4a3e', x - 0.55, 0.25, z + 0.05);
      return [top, leg];
    });

    this.food.set(null);
    this.camBase = { pos: new THREE.Vector3(0.3, 2.0, 4.3), look: new THREE.Vector3(0.25, 0.75, -0.4) };
    this.petPos.set(CAFE_SPOTS.pet[0], 0, CAFE_SPOTS.pet[1]);
    this.petTarget.copy(this.petPos);
  }
  // ---- おさんぽ ----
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

  // ---- コンビニ ----
  showShop() {
    if (this.failed) return;
    this.mode = 'shop';
    this.clearStage();
    this.scene.background = new THREE.Color('#eef1ea');
    this.box(12, 0.1, 12, '#d9d4c6', 0, -0.05, 0);
    this.box(12, 3.4, 0.1, '#f3f4ee', 0, 1.7, -2.6);
    this.box(12, 0.35, 0.12, '#7fae6a', 0, 3.0, -2.5);
    // 内装（data.js の SHOP）。店員さんはレジのカウンターの奥に立つ
    this.placeFurniture(SHOP.furniture);
    this.guest.group.position.set(...SHOP.clerk);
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
    // 広い画面のカフェは、少し引いて、左右のアーチ・ガラス戸と上の壁の置き場所まで映す（設計書 3.12）
    else if (this.mode === 'cafe') { off.multiplyScalar(1.4); look.z += 0.5; } // 手前の相棒の足元が、下のボタンに隠れないように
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
    if (this.dish.group.visible && this.dishWhere === 'table') this.dish.group.position.set(CAFE_SPOTS.table[0], 0.58, CAFE_SPOTS.table[1] + 0.05);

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
