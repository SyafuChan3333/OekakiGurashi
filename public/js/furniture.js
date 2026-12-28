// 立体の家具のモデル（設計書 3.17）。部屋（おうち）に置く家具を、1つずつ自分の原点からの座標で作る。
// どこに置くか（位置・向き・大きさ）は data.js の HOUSES の furniture、置き場所とのつなぎは slots の at に書く。
//
// モデルの決まり
// - 原点は、床に置いたときの足元の中心。壁に付ける物（窓・障子・時計など）は、壁の面の上の点。正面は手前（+z）
// - anchors：取り付け点の名前。置き場所は「どの家具の、どの取り付け点か」で指す。モデルの中では、名前 anchor_<名前> の空のオブジェクト
// - parts：時間帯などで部屋が変える部分の名前（glass：窓のガラスの色、hour_hand・minute_hand：時計の針）
// - blocks：相棒が通り抜けない範囲（床の上の円）。原点からの位置 { x, z, r }
// - build(m)：箱や円柱で組み立てる。将来、外のファイル（glTF）のモデルを足すときも、同じ名前の取り付け点と部分を持たせる
// - src：外のファイル（glTF の .glb）のモデル（試し。設計書 3.17「外のファイルのモデル」）。読めるまでと読めなかったときは、build で作った代わりを出す
import * as THREE from './three.js';

// 組み立てに使う道具。作った物は、そのモデルの group に入る
function maker(group) {
  const mat = color => new THREE.MeshStandardMaterial({ color, roughness: 1 });
  const add = (o, x = 0, y = 0, z = 0) => { o.position.set(x, y, z); group.add(o); return o; };
  return {
    mat, add,
    box: (w, h, d, color, x, y, z) => add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color)), x, y, z),
    cyl: (r, h, color, x, y, z) => add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32), mat(color)), x, y, z),
    // a から b へのびる棒（r0 が a の側、r1 が b の側の太さ）
    rod(a, b, r0, r1, color) {
      const d = new THREE.Vector3().subVectors(b, a), m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 16), mat(color));
      m.position.copy(a).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      group.add(m);
      return m;
    },
    anchor: (name, x, y, z) => add(Object.assign(new THREE.Object3D(), { name: 'anchor_' + name }), x, y, z),
    part: (name, o) => Object.assign(o, { name }),
  };
}

const BOOKS = ['#e8826a', '#8fc6dd', '#f1c45a', '#a6d08f', '#c8b4d6', '#e8a6a0'];
const LEGS4 = [[1, 1], [-1, 1], [1, -1], [-1, -1]];

export const MODELS = {
  // ---- 和室 ----
  // 障子（壁に付ける）
  shoji: {
    build(m) {
      m.box(2.0, 1.9, 0.04, '#fbf8ef', 0, 1.55, 0.03);
      for (const dx of [-0.95, -0.475, 0, 0.475, 0.95]) m.box(0.05, 1.9, 0.07, '#b48a5e', dx, 1.55, 0.04);
      for (const dy of [-0.93, -0.47, 0, 0.47, 0.93]) m.box(2.0, 0.05, 0.07, '#b48a5e', 0, 1.55 + dy, 0.04);
    },
  },
  // 押し入れのふすま2枚（壁に付ける）
  fusuma: {
    build(m) {
      m.box(2.4, 1.9, 0.04, '#efe3c8', 0, 1.0, 0.02);
      m.box(0.05, 1.9, 0.06, '#9c7650', 0, 1.0, 0.03);
      for (const x of [0.35, -0.25]) m.box(0.08, 0.18, 0.06, '#7d6a48', x, 1.0, 0.04);
    },
  },
  chabudai: {
    anchors: ['top'],
    blocks: [{ x: 0, z: 0, r: 0.6 }],
    build(m) {
      m.cyl(0.6, 0.06, '#9b6b47', 0, 0.33, 0);
      for (const [dx, dz] of LEGS4) m.box(0.07, 0.3, 0.07, '#7a5236', dx * 0.35, 0.15, dz * 0.35);
      m.anchor('top', 0, 0.36, 0);
    },
  },

  // ---- アトリエ ----
  // 大きな窓と窓辺（壁に付ける）
  atelierWindow: {
    anchors: ['sill'],
    build(m) {
      m.box(2.0, 1.5, 0.04, '#cfe4ee', 0, 1.75, 0.01);
      for (const dx of [-1.0, 0, 1.0]) m.box(0.07, 1.56, 0.08, '#fbf6ec', dx, 1.75, 0.03);
      for (const dy of [-0.75, 0.1, 0.75]) m.box(2.06, 0.07, 0.08, '#fbf6ec', 0, 1.75 + dy, 0.03);
      m.box(2.3, 0.06, 0.4, '#fbf6ec', 0, 0.95, 0.15);
      m.anchor('sill', 0.75, 0.98, 0.15);
    },
  },
  // 作業机と、絵の具のびん・筆立て
  workDesk: {
    anchors: ['top'],
    blocks: [-1, 0, 1].map(s => ({ x: s * 0.7, z: 0, r: 0.5 })),
    build(m) {
      const DW = 2.16, DD = 1.08;
      m.box(DW, 0.06, DD, '#c9a27a', 0, 0.75, 0);
      for (const [ex, ez] of LEGS4) m.box(0.08, 0.72, 0.08, '#9c7650', ex * (DW / 2 - 0.08), 0.36, ez * (DD / 2 - 0.08));
      [['#e8826a', 0.35], ['#8fc6dd', 0.53], ['#f1c45a', 0.71]].forEach(([c, x]) => m.cyl(0.065, 0.14, c, x, 0.85, -0.2));
      m.cyl(0.08, 0.2, '#a6d08f', 0.6, 0.88, 0.18);
      for (const dx of [-0.035, 0.035]) m.box(0.018, 0.34, 0.018, '#7d6a48', 0.6 + dx, 1.08, 0.18);
      m.anchor('top', -0.6, 0.78, 0.06);
    },
  },
  // イーゼル：前の2本は上で寄り、後ろの1本は下を後ろに開いて上で前の2本に寄りかかる。足元に絵の具よけの布
  easel: {
    blocks: [{ x: 0, z: -0.1, r: 0.45 }],
    build(m) {
      m.box(1.1, 0.01, 0.9, '#efe8da', 0, 0.005, -0.05);
      for (const [c, x, z] of [['#e8826a', -0.3, 0.25], ['#8fc6dd', 0.28, 0.05], ['#f1c45a', 0.1, 0.32]]) m.cyl(0.06, 0.012, c, x, 0.012, z);
      for (const s of [-1, 1]) m.box(0.06, 1.78, 0.06, '#b48a5e', s * 0.2, 0.88, 0).rotation.z = s * 0.16;
      m.box(0.06, 1.7, 0.06, '#b48a5e', 0, 0.8, -0.28).rotation.x = 0.32;
      m.box(0.5, 0.05, 0.05, '#b48a5e', 0, 0.5, 0); // 前の足をつなぐ横木
      m.box(0.84, 0.05, 0.14, '#9c7650', 0, 0.9, 0.12); // キャンバスを載せる棚
      m.box(0.8, 0.62, 0.04, '#fbf8ef', 0, 1.24, 0.11); // キャンバス（後ろの足と重ならないよう、前の足より手前）
      m.box(0.14, 0.06, 0.1, '#9c7650', 0, 1.58, 0.09); // 上の押さえ
    },
  },
  // 石膏の胸像：台の上に、肩・首・頭
  bust: {
    blocks: [{ x: 0, z: 0, r: 0.3 }],
    build(m) {
      const plaster = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.9 });
      const part = (geo, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = m.add(new THREE.Mesh(geo, plaster), x, y, z); o.scale.set(sx, sy, sz); return o; };
      m.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.7, 0.34), m.mat('#d9c9a8')), 0, 0.35, 0);
      part(new THREE.BoxGeometry(0.4, 0.04, 0.4), 0, 0.72, 0);
      part(new THREE.CylinderGeometry(0.1, 0.13, 0.08, 24), 0, 0.78, 0); // 胸像の台座
      part(new THREE.SphereGeometry(0.2, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.82, 0, 1.15, 1.0, 0.62); // 肩と胸（下を平らに切った半球）
      part(new THREE.CylinderGeometry(0.065, 0.075, 0.16, 16), 0, 1.06, 0);
      part(new THREE.SphereGeometry(0.13, 24, 16), 0, 1.25, 0.01, 0.88, 1.12, 1); // 頭
      part(new THREE.BoxGeometry(0.035, 0.07, 0.06), 0, 1.24, 0.13).rotation.x = -0.25; // 鼻
      part(new THREE.SphereGeometry(0.11, 16, 12), 0, 1.31, -0.03, 1, 0.72, 1); // 髪のまとまり
    },
  },

  // ---- 屋根裏のロフト ----
  // 望遠鏡：三脚の上に筒。筒は、屋根裏のロフトに置いたときに天窓のほうを向く向き（AIM）
  telescope: {
    blocks: [{ x: 0, z: 0, r: 0.4 }],
    build(m) {
      const AIM = new THREE.Vector3(-1.5, 1.486, -0.7695).normalize();
      const top = new THREE.Vector3(0, 1.0, 0);
      for (const a of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) m.rod(top, new THREE.Vector3(Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38), 0.03, 0.025, '#9c7650');
      m.box(0.14, 0.1, 0.14, '#5b4a3e', 0, 1.03, 0);
      const c = new THREE.Vector3(0, 1.15, 0), at = k => c.clone().addScaledVector(AIM, k);
      m.rod(at(-0.4), at(0.5), 0.06, 0.1, '#3f5a7a'); // 筒（先が太い）
      m.rod(at(0.42), at(0.52), 0.11, 0.11, '#d9b45a'); // 筒の先の金の輪
      m.rod(at(-0.55), at(-0.4), 0.03, 0.03, '#2f3b4a'); // のぞく口
    },
  },
  // 古いトランク：本体・ふた・金具
  trunk: {
    anchors: ['top'],
    blocks: [{ x: 0, z: 0, r: 0.5 }],
    build(m) {
      m.box(0.9, 0.4, 0.5, '#a0603a', 0, 0.2, 0);
      m.box(0.94, 0.1, 0.54, '#7d4a2c', 0, 0.45, 0);
      for (const s of [-1, 1]) m.box(0.06, 0.51, 0.55, '#d9b45a', s * 0.27, 0.25, 0);
      m.box(0.1, 0.1, 0.03, '#d9b45a', 0, 0.36, 0.27);
      m.anchor('top', 0, 0.5, 0);
    },
  },
  // 低い棚：板の箱に、本を並べる
  lowShelf: {
    anchors: ['top'],
    blocks: [{ x: 0, z: 0, r: 0.6 }],
    build(m) {
      const SW = 1.3, SD = 0.45, H = 0.5;
      for (const y of [H - 0.02, 0.02, H / 2]) m.box(SW, 0.04, SD, '#b48a5e', 0, y, 0);
      for (const s of [-1, 1]) m.box(0.04, H, SD, '#9c7650', s * (SW / 2 - 0.02), H / 2, 0);
      m.box(SW, H, 0.03, '#9c7650', 0, H / 2, -SD / 2 + 0.015);
      [['#e8826a', 0.18], ['#8fc6dd', 0.2], ['#f1c45a', 0.16], ['#a6d08f', 0.19]].forEach(([col, h], i) => m.box(0.08, h, 0.3, col, -0.5 + i * 0.1, 0.04 + h / 2, 0.02));
      m.box(0.3, 0.08, 0.3, '#c8b4d6', 0.35, H / 2 + 0.06, 0.02);
      m.anchor('top', 0, H, 0);
    },
  },
  // マットレスと毛布・クッション
  mattress: {
    blocks: [{ x: 0, z: 0, r: 0.8 }],
    build(m) {
      m.box(1.2, 0.16, 1.8, '#f3ead9', 0, 0.08, 0);
      m.box(1.24, 0.06, 1.0, '#9fa6d6', 0, 0.18, 0.4);
      for (const [x, col] of [[-0.25, '#f1c45a'], [0.25, '#e8a6a0']]) m.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 12), m.mat(col)), x, 0.26, -0.6).scale.set(1, 0.45, 0.75);
    },
  },

  // ---- ひろい家 ----
  // 掃き出し窓（壁に付ける）：床までのガラス戸2枚。外に芝生と空。両わきにカーテン
  gardenWindow: {
    parts: ['glass'],
    build(m) {
      const WW = 2.0, WH = 2.05;
      m.part('glass', m.box(WW, WH - 0.55, 0.02, '#bfe0f5', 0, 0.55 + (WH - 0.55) / 2, 0.01));
      m.box(WW, 0.55, 0.02, '#a9cf8f', 0, 0.275, 0.01);
      for (const dx of [-WW / 2, 0, WW / 2]) m.box(0.07, WH + 0.04, 0.08, '#fbf6ec', dx, WH / 2, 0.03);
      for (const y of [0.02, WH]) m.box(WW + 0.07, 0.07, 0.08, '#fbf6ec', 0, y, 0.03);
      for (const s of [-1, 1]) m.box(0.32, WH + 0.25, 0.1, '#f3ead9', s * (WW / 2 + 0.2), (WH + 0.25) / 2, 0.09);
      m.box(WW + 0.9, 0.05, 0.06, '#b48a5e', 0, WH + 0.25, 0.07); // カーテンレール
    },
  },
  // 壁掛けの時計（壁に付ける。原点は文字盤の真ん中の、壁の面）。針の向きは、部屋が時間帯に合わせて回す
  wallClock: {
    parts: ['hour_hand', 'minute_hand'],
    build(m) {
      m.cyl(0.22, 0.05, '#fbf6ec', 0, 0, 0.05).rotation.x = Math.PI / 2;
      m.cyl(0.25, 0.04, '#9c7650', 0, 0, 0.03).rotation.x = Math.PI / 2;
      for (const [name, len, wd] of [['hour_hand', 0.12, 0.03], ['minute_hand', 0.18, 0.02]]) {
        const g = m.part(name, m.add(new THREE.Group(), 0, 0, 0.085));
        const hand = new THREE.Mesh(new THREE.BoxGeometry(wd, len, 0.015), m.mat('#5b4a3e'));
        hand.position.y = len / 2; // 根もとが文字盤の真ん中にくる
        g.add(hand);
      }
    },
  },
  // ソファ：座面・背もたれ・ひじかけ
  sofa: {
    blocks: [{ x: 0, z: 0, r: 0.75 }],
    build(m) {
      const SW = 1.7, SD = 0.85, seat = 0.44;
      m.box(SW, seat, SD, '#e8b8a0', 0, seat / 2, 0);
      m.box(SW, 0.85, 0.22, '#dca58c', 0, 0.425, -SD / 2 + 0.11);
      for (const s of [-1, 1]) m.box(0.18, 0.6, SD, '#dca58c', s * (SW / 2 - 0.09), 0.3, 0);
    },
  },
  // コーヒーテーブル：丸い天板に1本脚
  coffeeTable: {
    anchors: ['top'],
    blocks: [{ x: 0, z: 0, r: 0.28 }],
    build(m) {
      const H = 0.52;
      m.cyl(0.26, 0.04, '#c9a27a', 0, H - 0.02, 0); m.cyl(0.04, H - 0.04, '#9c7650', 0, (H - 0.04) / 2, 0); m.cyl(0.17, 0.03, '#9c7650', 0, 0.015, 0);
      m.anchor('top', 0, H, 0);
    },
  },
  floorLamp: {
    build(m) {
      m.cyl(0.15, 0.04, '#5b4a3e', 0, 0.02, 0); m.cyl(0.025, 1.5, '#5b4a3e', 0, 0.77, 0);
      m.add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 0.3, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#fff1cf', roughness: 1, side: THREE.DoubleSide, emissive: '#fff1cf', emissiveIntensity: 0.35 })), 0, 1.6, 0);
    },
  },
  rug: {
    build(m) { m.cyl(1.4, 0.02, '#d7e3c8', 0, 0.01, 0); },
  },
  // 本棚：3段に本を並べる
  bookshelf: {
    anchors: ['top'],
    blocks: [{ x: 0, z: 0, r: 0.55 }],
    build(m) {
      const BW = 1.0, BD = 0.4, H = 1.3;
      for (const s of [-1, 1]) m.box(0.04, H, BD, '#9c7650', s * (BW / 2 - 0.02), H / 2, 0);
      m.box(BW, H, 0.03, '#9c7650', 0, H / 2, -BD / 2 + 0.015);
      for (const [i, y] of [0.02, H / 3, H * 2 / 3, H - 0.02].entries()) {
        m.box(BW, 0.04, BD, '#b48a5e', 0, y, 0);
        if (i === 3) continue;
        let x = -BW / 2 + 0.08;
        for (let k = 0; k < 6 - i; k++) { const h = 0.22 + ((k * 7 + i * 3) % 5) * 0.02; m.box(0.08, h, 0.26, BOOKS[(k + i * 2) % BOOKS.length], x + 0.04, y + 0.02 + h / 2, 0.02); x += 0.11; }
      }
      m.anchor('top', 0, H, 0);
    },
  },
  // 2階への階段：手前（+z）から奥へ上がる。手すりは左（-x）のへり
  stairs: {
    blocks: [0, 1, 2, 3, 4, 5].map(i => ({ x: 0, z: 1.5 - i * 0.6, r: 0.5 })),
    build(m) {
      const N = 12, RUN = 0.3, RISE = 0.24, STW = 0.95, z0 = N * RUN / 2, top = N * RISE;
      for (let i = 0; i < N; i++) {
        const h = (i + 1) * RISE, z = z0 - (i + 0.5) * RUN;
        m.box(STW, h, RUN, '#c9a27a', 0, h / 2, z);
        m.box(STW + 0.02, 0.04, RUN + 0.01, '#e2c9a6', 0, h - 0.02, z);
      }
      const hx = -STW / 2 + 0.03;
      for (let i = 1; i < N; i += 2) m.box(0.04, 0.8, 0.04, '#fbf6ec', hx, (i + 1) * RISE + 0.4, z0 - (i + 0.5) * RUN);
      m.box(0.07, 0.06, Math.hypot(N * RUN, N * RISE), '#9c7650', hx, (RISE + top) / 2 + 0.8, 0).rotation.x = Math.atan2(N * RISE, N * RUN);
    },
  },
  // ダイニング：テーブルと椅子2脚（背もたれはテーブルの外がわ）
  diningSet: {
    anchors: ['top'],
    blocks: [{ x: 0, z: 0, r: 0.7 }, { x: -0.8, z: 0, r: 0.3 }, { x: 0.8, z: 0, r: 0.3 }],
    build(m) {
      const TW = 1.0, TD = 0.7, H = 0.74;
      m.box(TW, 0.05, TD, '#c9a27a', 0, H - 0.025, 0);
      for (const [ex, ez] of LEGS4) m.box(0.06, H - 0.05, 0.06, '#9c7650', ex * (TW / 2 - 0.08), (H - 0.05) / 2, ez * (TD / 2 - 0.08));
      for (const s of [-1, 1]) {
        const cx = s * (TW / 2 + 0.3);
        m.box(0.42, 0.05, 0.42, '#b48a5e', cx, 0.45, 0);
        for (const [ex, ez] of LEGS4) m.box(0.04, 0.45, 0.04, '#9c7650', cx + ex * 0.18, 0.225, ez * 0.18);
        m.box(0.05, 0.5, 0.42, '#b48a5e', cx + s * 0.19, 0.72, 0);
      }
      m.anchor('top', 0.2, H, 0);
    },
  },
  // ---- コンビニ ----
  // レジのカウンター：手前に緑の帯。上にレジと、ホットスナックのケース。店員さんはこの奥に立つ
  registerCounter: {
    blocks: [{ x: -0.45, z: 0, r: 0.45 }, { x: 0.45, z: 0, r: 0.45 }],
    build(m) {
      const H = 0.8;
      m.box(1.5, H, 0.6, '#f3f4ee', 0, H / 2, 0);
      m.box(1.5, 0.12, 0.02, '#7fae6a', 0, H - 0.2, 0.31);
      m.box(1.6, 0.05, 0.7, '#d9d4c6', 0, H + 0.025, 0);
      m.box(0.4, 0.12, 0.34, '#5b5f66', -0.45, H + 0.11, 0.02); // レジ
      m.box(0.3, 0.2, 0.03, '#2f3b4a', -0.45, H + 0.3, -0.12).rotation.x = -0.35; // レジの画面（店員さんの側を向く）
      m.box(0.46, 0.36, 0.36, '#f6e3b8', 0.47, H + 0.23, 0); // ホットスナックのケース
      for (const x of [0.25, 0.69]) m.box(0.03, 0.36, 0.37, '#fbf6ec', x, H + 0.23, 0);
      m.box(0.47, 0.03, 0.37, '#fbf6ec', 0.47, H + 0.42, 0);
      for (const [x, c] of [[0.37, '#e9a985'], [0.57, '#f1c45a']]) m.cyl(0.06, 0.06, c, x, H + 0.1, 0.05);
      m.box(1.3, 0.25, 0.5, '#c8ced2', 0, 0.125, -0.65); // 奥の踏み台（店員さんがカウンターの上に顔を出せるように）
    },
  },
  // 商品の棚：3段に、色とりどりの商品。前（+z）だけに並ぶ薄い棚（両面の棚の半分を、デフォルメとして残した形）
  shopShelf: {
    blocks: [{ x: -0.45, z: 0, r: 0.35 }, { x: 0.45, z: 0, r: 0.35 }],
    build(m) {
      const colors = ['#e2603f', '#f1c45a', '#5f8fc4', '#c48ab8', '#7fae6a', '#e9a985'], W = 1.4, H = 1.6, D = 0.36;
      m.box(W, H, 0.04, '#c9b79c', 0, H / 2, -D / 2 + 0.02);
      for (const s of [-1, 1]) m.box(0.05, H, D, '#b8a68a', s * (W / 2 - 0.025), H / 2, 0);
      for (let row = 0; row < 3; row++) {
        const y = 0.1 + row * 0.5;
        m.box(W - 0.1, 0.04, D, '#e8dcc4', 0, y, 0);
        for (let i = 0; i < 4; i++) m.box(0.24, 0.3, 0.24, colors[(row * 4 + i) % colors.length], -0.48 + i * 0.32, y + 0.17, 0.02);
      }
      m.box(W - 0.1, 0.04, D, '#e8dcc4', 0, H - 0.02, 0);
    },
  },
  // 飲み物の冷蔵ケース（壁ぞい）：ガラスの扉3枚の奥に、びんが並ぶ
  drinkFridge: {
    blocks: [{ x: -0.7, z: 0, r: 0.5 }, { x: 0.7, z: 0, r: 0.5 }],
    build(m) {
      const W = 2.4, H = 2.1, D = 0.6;
      m.box(W, 0.25, D, '#e8ecef', 0, 0.125, 0);
      m.box(W, 0.2, D, '#e8ecef', 0, H - 0.1, 0);
      m.box(W, H, 0.05, '#dfe6ea', 0, H / 2, -D / 2 + 0.025);
      m.box(W, 0.06, D, '#fffdf8', 0, H - 0.23, 0); // 中の明かり
      const bottles = ['#e2603f', '#5f8fc4', '#7fae6a', '#f1c45a', '#c48ab8', '#f3f4ee'];
      for (let row = 0; row < 4; row++) {
        m.box(W - 0.1, 0.03, D - 0.1, '#cfd8dc', 0, 0.3 + row * 0.42, 0);
        for (let i = 0; i < 9; i++) m.cyl(0.07, 0.3, bottles[(i + row * 2) % bottles.length], -W / 2 + 0.2 + i * 0.25, 0.47 + row * 0.42, 0.05);
      }
      const glass = new THREE.MeshStandardMaterial({ color: '#dff1f8', roughness: 0.2, transparent: true, opacity: 0.28 });
      for (const s of [-1, 0, 1]) {
        m.add(new THREE.Mesh(new THREE.BoxGeometry(W / 3 - 0.04, H - 0.45, 0.02), glass), s * W / 3, 0.25 + (H - 0.45) / 2, D / 2);
        m.box(0.04, H - 0.45, 0.04, '#c8ced2', s * W / 3 + W / 6 - 0.02, 0.25 + (H - 0.45) / 2, D / 2 + 0.01); // 取っ手
      }
      for (const x of [-W / 2, -W / 6, W / 6, W / 2]) m.box(0.05, H, 0.06, '#c8ced2', x, H / 2, D / 2);
    },
  },
  // 店員さんのうしろの壁の、おすすめの札（壁に付ける）
  menuBoard: {
    build(m) {
      m.box(1.5, 0.6, 0.04, '#8a6a48', 0, 0, 0.02);
      m.box(1.4, 0.5, 0.02, '#fbf6ec', 0, 0, 0.045);
      for (const [x, c] of [[-0.45, '#e9a985'], [0, '#f1c45a'], [0.45, '#e2603f']]) { m.cyl(0.13, 0.02, c, x, 0.04, 0.06).rotation.x = Math.PI / 2; m.box(0.3, 0.04, 0.01, '#5b4a3e', x, -0.17, 0.06); }
    },
  },
  // ---- カフェ ----
  // カウンター：手前は板張り。上の右にコーヒーマシン、左にケーキのショーケース
  cafeCounter: {
    anchors: ['top'],
    blocks: [-1, 0, 1].map(s => ({ x: s * 0.75, z: 0, r: 0.4 })),
    build(m) {
      const W = 2.2, D = 0.6, H = 0.95;
      m.box(W, H, D, '#a9795a', 0, H / 2, 0);
      for (let i = 0; i < 7; i++) m.box(0.02, H - 0.1, 0.02, '#8f6347', -W / 2 + 0.3 + i * 0.27, H / 2, D / 2 + 0.005); // 板の継ぎ目
      m.box(W + 0.1, 0.06, D + 0.1, '#e8d6bb', 0, H + 0.03, 0);
      // コーヒーマシン
      const cx = 0.65, top = H + 0.06;
      m.box(0.46, 0.5, 0.36, '#c9ced2', cx, top + 0.25, -0.05);
      m.box(0.46, 0.08, 0.4, '#5b5f66', cx, top + 0.54, -0.03);
      m.box(0.3, 0.06, 0.12, '#5b5f66', cx, top + 0.33, 0.17);
      m.cyl(0.06, 0.08, '#fbf6ec', cx, top + 0.04, 0.16);
      // ケーキのショーケース：ガラスの箱の中に、丸いケーキ
      const sx = -0.6;
      m.box(0.7, 0.04, 0.42, '#fbf6ec', sx, top + 0.02, 0);
      for (const [x, c] of [[-0.18, '#f3c6c2'], [0.02, '#f6e3b8'], [0.2, '#8a5a44']]) { m.cyl(0.08, 0.1, c, sx + x, top + 0.09, 0.02); m.cyl(0.03, 0.03, '#e2603f', sx + x, top + 0.155, 0.02); }
      const glass = new THREE.MeshStandardMaterial({ color: '#dff1f8', roughness: 0.2, transparent: true, opacity: 0.3 });
      m.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.32, 0.42), glass), sx, top + 0.2, 0);
      m.box(0.72, 0.03, 0.44, '#fbf6ec', sx, top + 0.37, 0);
      m.anchor('top', 0.05, top, 0.05);
    },
  },
  // カップの棚（壁に付ける。原点は下の板の、壁の面の上）：板2枚に、カップとポット
  cupShelf: {
    build(m) {
      const W = 1.3, D = 0.22, cups = ['#fbf6ec', '#8fc6dd', '#f1c45a', '#e8a6a0', '#a6d08f'];
      for (const y of [0, 0.42]) {
        m.box(W, 0.04, D, '#b48a5e', 0, y, D / 2);
        for (const s of [-1, 1]) m.box(0.04, 0.12, 0.04, '#9c7650', s * (W / 2 - 0.1), y - 0.08, 0.04);
      }
      for (let i = 0; i < 5; i++) { const x = -W / 2 + 0.17 + i * 0.24; m.cyl(0.06, 0.1, cups[i], x, 0.07, D / 2); m.cyl(0.06, 0.1, cups[(i + 2) % 5], x, 0.49, D / 2); }
    },
  },
  // 奥の部屋の低い棚と、上の小さな鉢
  sideboard: {
    blocks: [{ x: -0.35, z: 0, r: 0.4 }, { x: 0.35, z: 0, r: 0.4 }],
    build(m) {
      const W = 1.3, D = 0.4, H = 0.6;
      m.box(W, H, D, '#c9a27a', 0, H / 2, 0);
      for (const s of [-1, 1]) { m.box(W / 2 - 0.06, H - 0.14, 0.02, '#d9b892', s * W / 4, H / 2, D / 2 + 0.01); m.box(0.04, 0.12, 0.03, '#7d6a48', s * 0.06, H / 2, D / 2 + 0.03); }
      m.cyl(0.09, 0.14, '#c9705a', 0.4, H + 0.07, 0); m.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), m.mat('#7fb26a')), 0.4, H + 0.24, 0);
    },
  },
  // 高い棚（壁に付ける。原点は板の、壁の面の上）：横長の板1枚と支え。取り付け点（top）は左より。右に、コーヒー豆のびん
  highShelf: {
    anchors: ['top'],
    build(m) {
      const W = 1.5, D = 0.26;
      m.box(W, 0.04, D, '#b48a5e', 0, 0, D / 2);
      for (const s of [-1, 1]) m.box(0.04, 0.16, 0.04, '#9c7650', s * (W / 2 - 0.15), -0.1, 0.05);
      for (const [x, h] of [[0.45, 0.22], [0.62, 0.17]]) { m.cyl(0.07, h, '#e9f2f4', x, 0.02 + h / 2, D / 2); m.cyl(0.06, h * 0.6, '#6b4a34', x, 0.02 + h * 0.3, D / 2); m.cyl(0.075, 0.03, '#b48a5e', x, 0.035 + h, D / 2); }
      m.anchor('top', -0.3, 0.02, D / 2);
    },
  },
  // 奥の部屋の席：丸いテーブルと、丸いいす2つ
  cafeTableSet: {
    blocks: [{ x: 0, z: 0, r: 0.5 }, { x: -0.65, z: 0, r: 0.25 }, { x: 0.65, z: 0, r: 0.25 }],
    build(m) {
      const H = 0.7;
      m.cyl(0.42, 0.04, '#f3ead9', 0, H, 0); m.cyl(0.05, H, '#5b4a3e', 0, H / 2, 0); m.cyl(0.2, 0.03, '#5b4a3e', 0, 0.015, 0);
      for (const s of [-1, 1]) { m.cyl(0.2, 0.06, '#e8a6a0', s * 0.65, 0.45, 0); m.cyl(0.04, 0.42, '#5b4a3e', s * 0.65, 0.21, 0); }
      m.cyl(0.05, 0.08, '#fbf6ec', -0.12, H + 0.06, 0.08); m.cyl(0.05, 0.08, '#8fc6dd', 0.14, H + 0.06, -0.05);
    },
  },
  // 鉢植えの木（床に置く）
  pottedPlant: {
    blocks: [{ x: 0, z: 0, r: 0.35 }],
    build(m) {
      m.add(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.45, 20), m.mat('#c9705a')), 0, 0.225, 0);
      m.cyl(0.04, 0.7, '#8a6244', 0, 0.75, 0);
      for (const [x, y, z, r, c] of [[0, 1.35, 0, 0.42, '#7fb26a'], [-0.25, 1.15, 0.1, 0.3, '#93c27c'], [0.25, 1.2, -0.05, 0.3, '#86b873']]) m.add(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m.mat(c)), x, y, z);
    },
  },
  // つり下げの明かり（原点は真下の床。天井からひもで下がる）
  pendantLamp: {
    build(m) {
      m.box(0.015, 0.8, 0.015, '#5b4a3e', 0, 2.8, 0);
      m.add(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.26, 0.22, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#f1c45a', roughness: 1, side: THREE.DoubleSide, emissive: '#fff1cf', emissiveIntensity: 0.3 })), 0, 2.3, 0);
    },
  },
  // 日よけ（壁に付ける。原点は壁の面の、日よけの付け根の真ん中）：手前に下がる、しま模様の布
  awning: {
    build(m) {
      const W = 1.5, L = 0.6, ang = 0.45, N = 6;
      const g = m.add(new THREE.Group(), 0, 0, 0);
      g.rotation.x = ang;
      for (let i = 0; i < N; i++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(W / N, 0.03, L), m.mat(i % 2 ? '#fbf6ec' : '#e2603f'));
        p.position.set(-W / 2 + (i + 0.5) * W / N, 0, L / 2);
        g.add(p);
      }
    },
  },
  // テラスのテーブルとパラソル
  parasolTable: {
    anchors: ['top'],
    blocks: [{ x: 0, z: 0, r: 0.45 }],
    build(m) {
      const H = 0.7;
      m.cyl(0.4, 0.04, '#fbf6ec', 0, H, 0); m.cyl(0.04, H, '#8a8f96', 0, H / 2, 0); m.cyl(0.2, 0.03, '#8a8f96', 0, 0.015, 0);
      m.cyl(0.025, 1.6, '#8a8f96', 0.08, H + 0.8, 0);
      m.add(new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.4, 8), m.mat('#8fc6dd')), 0.08, H + 1.6, 0);
      m.anchor('top', -0.12, H + 0.02, 0.1);
    },
  },

  // ---- 外のファイルのモデル（試し。設計書 3.17） ----
  // ピンクのイス（メンバーが Blender で作った。元のファイルは art/models/pink-chair/）。高さ 0.95・幅 0.47・奥行き 0.52
  pink_chair: {
    src: 'assets/models/pink-chair.glb',
    blocks: [{ x: 0, z: 0, r: 0.3 }],
    build(m) { // 代わり：座面と背もたれだけ
      m.box(0.47, 0.06, 0.47, '#ff9be3', 0, 0.42, 0.02);
      m.box(0.47, 0.5, 0.05, '#ff9be3', 0, 0.7, -0.23);
    },
  },
};

// モデルを1つ作る。object：three.js の group、anchor(名前)：取り付け点、blocks：通り抜けない範囲（原点からの位置）
// src：外のファイルのモデルのとき、その場所（読み込んで差し替えるのは scene.js。ここはブラウザなしのテストでも読むので、読み込みの部品を使わない）
export function buildModel(id) {
  const model = MODELS[id];
  if (!model) throw new Error(`家具のモデルがない：${id}`);
  const object = new THREE.Group();
  object.name = id;
  model.build(maker(object));
  return { object, anchor: name => object.getObjectByName('anchor_' + name), blocks: model.blocks || [], src: model.src };
}
