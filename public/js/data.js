// ゲームのデータ定義。数は 5.1 の目安（1要素につき4つまで）に合わせている。

export const PERSONALITIES = [
  { id: 'playful', name: 'やんちゃ', note: 'よく走って、よく跳ねる', speed: 1.4, wait: [1.5, 3] },
  { id: 'curious', name: '好奇心おう盛', note: 'あちこち見て回る', speed: 1.0, wait: [2, 4] },
  { id: 'sleepy', name: 'ねぼすけ', note: 'ほとんど動かない', speed: 0.5, wait: [7, 12] },
  { id: 'clingy', name: 'あまえんぼ', note: 'きみのそばにいたがる', speed: 0.8, wait: [3, 6] },
];

// 料理の種類。icon は、ほかの席で待っているお客さまの吹き出しに出す（ui.js のアイコン）
export const CATEGORIES = {
  sweet: { name: '甘いもの', icon: 'sweet' },
  drink: { name: '飲みもの', icon: 'drink' },
  meal: { name: 'ごはんもの', icon: 'bowl' },
  salty: { name: 'しょっぱいもの', icon: 'salty' },
};

// お客さま（設計書 3.19）。来る人と頼む料理の種類は、別々に引いて組み合わせる（store.js の cafe.queue）
// pen：見た目に使う魔法のペンの相棒（PEN.companion の id。penSrc で絵を取り出す）。セリフは話し手ごとに口調を変える（5.2）
// セリフ：ask 注文・wait 待たせすぎ（CAFE_WAIT 秒）・poor 失敗したとき・thanks 出したとき・special 自分で描いた料理を出したとき
// by の中に、料理の種類ごとのセリフを書く。書いていないものは、外側の共通のセリフを使う（ask は種類ごとに必ず書く）
// 失敗は、注ぐ（飲みもの）・焼く（ごはんもの）・切る（しょっぱいもの）にだけある。飾る（甘いもの）はいつも「よい」（3.4）
export const GUESTS = [
  { id: 'hana', name: 'はな', pen: 'cat2', wait: 'まだかな〜。', thanks: 'ん、おいしい。', special: 'これ、きみが描いたの？ 食べるのもったいないな。', by: {
    sweet: { ask: '甘いの、ある？ おまかせで！', wait: 'まだかな〜。甘いの、楽しみにしてるよ。' },
    drink: { ask: 'なにか飲みたいな。おまかせで！', wait: 'まだかな〜。のど、かわいてきちゃった。', thanks: 'ふう、ほっとする。', poor: 'ちょっとこぼれてる？ でも、いい香り。' },
    meal: { ask: 'おなかすいちゃった。ごはん、おまかせで！', wait: 'まだかな〜。おなか、鳴っちゃいそう。', thanks: 'ん、おいしい。おなかいっぱい。', poor: 'ちょっと焦げてる？ でも、いい匂い。' },
    salty: { ask: 'しょっぱいの、ちょっとつまみたいな。おまかせで！', thanks: 'ん、おいしい。手が止まらないね。', poor: 'ちょっと形がばらばら？ でも、おいしそう。' },
  } },
  { id: 'sora', name: 'そら', pen: 'cat1', wait: 'まだかな〜。もう待ちきれない！', thanks: 'ごちそうさま！', special: 'すごい、絵のまんまの味がする！', by: {
    drink: { ask: 'のど、からから〜。なんか飲みたい！', wait: 'のど、ひりひりしてきた〜。', thanks: 'ぷはー、生き返った！', poor: 'あれ、ちょっとこぼれてる？ ま、いっか！' },
    sweet: { ask: '甘いの食べたい！ なんかある？', thanks: 'あまーい！ 元気出た！' },
    meal: { ask: 'おなかぺこぺこ！ がっつり食べたい！', wait: 'おなか、ぐうぐう鳴ってる〜。', thanks: 'おなかいっぱい！ ごちそうさま！', poor: 'あれ、ちょっと焦げてる？ ま、いっか！' },
    salty: { ask: 'しょっぱいの、なんかある？ つまみたい！', thanks: 'これ、あとを引く〜！', poor: 'あれ、ちょっと形がばらばら？ ま、いっか！' },
  } },
  { id: 'kohaku', name: 'こはく', pen: 'cat0', wait: '……まだか。', thanks: 'うまい。また来る。', special: '……この絵、いいな。気に入った。', by: {
    meal: { ask: 'はらぺこ。急ぎでがっつりのを頼む。', wait: '……まだか。腹が鳴ってる。', poor: '……形はともかく、腹はふくれた。' },
    drink: { ask: '何か飲むものを頼む。', wait: '……まだか。のどが渇いた。', thanks: 'うまい。落ち着いた。', poor: '……少しこぼれてるな。まあいい。' },
    sweet: { ask: '……甘いものを頼む。たまにはな。', thanks: '……うまい。悪くない。' },
    salty: { ask: 'しょっぱいのを頼む。軽くでいい。', poor: '……形はともかく、味はいい。' },
  } },
  { id: 'tora', name: 'とら', pen: 'cat4', wait: 'のんびり待ってるよ。でも、そろそろかな？', thanks: 'これこれ、こういうの。', special: '手描きのメニューって、なんか落ち着くね。', by: {
    salty: { ask: 'しょっぱいもの、つまみたい気分なんだ。', poor: 'ふふ、ちょっと不ぞろいだね。' },
    sweet: { ask: '甘いものをひとつ、もらえるかな。', thanks: 'いいね、ほっとする甘さだ。' },
    drink: { ask: 'のんびり飲めるもの、あるかな。', thanks: 'いいね、ちょうどいい。', poor: 'ふふ、ちょっとこぼれちゃったね。' },
    meal: { ask: 'しっかり食べたい気分なんだ。ごはんものをお願い。', poor: 'ふふ、ちょっと焦げてるね。それも味だよ。' },
  } },
  { id: 'mugi', name: 'むぎ', pen: 'cat5', wait: 'あの……まだ、でしょうか。', thanks: 'おいしかったです。', poor: 'あ、えっと……おいしかった、です。', special: 'わ……かわいい。写真、撮っていいですか。', by: {
    sweet: { ask: 'あの、甘いもの……ありますか。' },
    drink: { ask: 'あの、何か飲みもの……ありますか。', thanks: 'おいしかったです。ほっとしました。' },
    meal: { ask: 'あの、ごはんもの……お願いできますか。', thanks: 'おなかいっぱいです。おいしかったです。' },
    salty: { ask: 'あの、しょっぱいもの……ありますか。' },
  } },
];
// お客さまが頼む料理の種類の重み（設計書 3.19。8章の（提案）の数）。甘いものは「飾る」がいつも「よい」なので、少なめに
export const ORDER_WEIGHTS = { sweet: 1, drink: 2, meal: 2, salty: 2 };

// おうち（4軒）
// 置き場所の大きさ（設計書 3.12）。h：枠の高さ（相棒は 1.3）。絵は形に関係なく、縦横比を保って枠に収める
// label：その大きさの飾りの呼び名（スケッチブックなど）
export const SLOT_SIZES = {
  small: { name: '小', label: '小さな飾り', h: 0.45 },  // 机や棚の上
  medium: { name: '中', label: '飾り', h: 1.0 },        // 床
  large: { name: '大', label: '大きな飾り', h: 1.8 },   // 床。相棒より大きい物
  wall: { name: '壁', label: 'ポスター', h: 0.9 },      // 壁に貼る
};
// 枠の幅は、高さのこの倍まで（横長の絵が大きくなりすぎないように）
export const SLOT_WIDE = 1.35;
// おうちと、その置き場所（設計書 3.12）。置き場所の id はおうちをまたいで同じ名前を使う（引っ越しても、同じ id の場所には同じ物が置かれる）
// furniture：立体の家具をどこに置くか（設計書 3.17。モデルは furniture.js）
//   pos：原点を置く位置 [x, y, z]　rotY：向き（度。省いたら 0）　scale：大きさ（省いたら 1）　id：置き場所の at から指す名前（省いたら model と同じ）
// slots：置き場所
//   at：家具の上の置き場所は、どの家具（furniture の id）の、どの取り付け点（anchor）か
//   pos：家具に乗らない置き場所は部屋の座標。床の置き場所は、枠の下の辺の真ん中 [x, y, z]。壁の置き場所は、枠の真ん中
//   tilt：壁の置き場所を、斜めの天井に合わせて倒す角度（屋根裏のロフト）
const backWall = size => -size / 2 + 0.075; // 壁の置き場所の枠
const wallFace = size => -size / 2 + 0.05;  // 奥の壁の面（壁に付ける家具の原点）
// 屋根裏のロフトの屋根（scene.js の SHELL.loft）：奥の低い壁（軒）から、手前の棟へ上がる斜めの天井。手前の側の屋根は、カメラの側なので作らない
// eave：軒の高さ　ridge：棟の高さ　ridgeZ：棟の奥行きの位置
const LOFT = { size: 8.5, eave: 1.3, ridge: 4.4, ridgeZ: 1.0 };
const loftRoofY = z => LOFT.eave + (LOFT.ridge - LOFT.eave) * (z + LOFT.size / 2) / (LOFT.ridgeZ + LOFT.size / 2);
// 斜めの天井に貼る壁の置き場所の傾き（枠の上を棟の側に倒す。rotation.x）
const LOFT_TILT = Math.PI / 2 - Math.atan2(LOFT.ridge - LOFT.eave, LOFT.ridgeZ + LOFT.size / 2);
export const HOUSES = [
  { id: 'washitsu', name: '和室', price: 0, size: 6, wall: '#e8dcc4', floor: '#c9c08f', accent: '#b9a77c',
    furniture: [
      { model: 'shoji', pos: [1.1, 0, wallFace(6)] },
      { model: 'fusuma', pos: [-6 / 2 + 0.05, 0, -1.2], rotY: 90 }, // 押し入れ（左の壁）
      { id: 'table', model: 'chabudai', pos: [-0.95, 0, 1.25] },
    ],
    slots: [
      { id: 'wall1', size: 'wall', name: '壁', pos: [-1.1, 1.8, backWall(6)] },
      { id: 'small1', size: 'small', name: 'ちゃぶ台の上', at: { furniture: 'table', anchor: 'top' } },
      { id: 'medium1', size: 'medium', name: 'たたみの隅', pos: [1.3, 0, -1.7] },
    ] },
  { id: 'atelier', name: 'アトリエ', price: 1200, size: 7.5, wall: '#e9eee6', floor: '#d8c4a2', accent: '#9fb6a5',
    furniture: [
      { id: 'window', model: 'atelierWindow', pos: [-1.3, 0, wallFace(7.5)] },
      { id: 'desk', model: 'workDesk', pos: [1.25, 0, -3.11] },
      { model: 'pink_chair', pos: [1.4, 0, -1.95], rotY: 210 }, // 試し：外のファイル（glTF）の家具（設計書 3.17）。作業机の前から右斜め手前に引き出した（背もたれが右手前、座面は左奥の机を向く。左右・奥・手前はカメラから見て）
      { model: 'easel', pos: [-1.25, 0, -1.49] }, // 窓の前。窓から、横向きにした机1つ分くらい手前
      { model: 'bust', pos: [1.55, 0, 0.55], rotY: -28.648 }, // 手前の右。少し部屋の真ん中を向く。雰囲気の飾りなので、スマホ縦では右はしで少し切れる
    ],
    slots: [
      { id: 'wall1', size: 'wall', name: '壁', pos: [1.25, 2.05, backWall(7.5)] },
      { id: 'small1', size: 'small', name: '作業机の上', at: { furniture: 'desk', anchor: 'top' } },
      { id: 'small2', size: 'small', name: '窓辺', at: { furniture: 'window', anchor: 'sill' } },
      { id: 'medium1', size: 'medium', name: 'イーゼルの横', pos: [-0.2, 0, -1.75] },
      { id: 'large1', size: 'large', name: '窓のそば', pos: [-2.05, 0, -3.05] },
    ] },
  { id: 'loft', name: '屋根裏のロフト', price: 2400, size: LOFT.size, wall: '#d9d5e6', floor: '#c8a882', accent: '#8f8fb5', roof: LOFT,
    furniture: [
      { model: 'telescope', pos: [0.2, 0, -1.1] }, // 天窓の右下
      { id: 'trunk', model: 'trunk', pos: [1.4, 0, -3.7] },
      { id: 'shelf', model: 'lowShelf', pos: [-0.9, 0, -3.85] }, // 奥の低い壁ぞい
      { model: 'mattress', pos: [-1.7, 0, 0.1] },
    ],
    slots: [
      { id: 'wall1', size: 'wall', name: '天井', pos: [1.05, loftRoofY(-2.1) - 0.08, -2.1], tilt: LOFT_TILT },
      { id: 'small1', size: 'small', name: 'トランクの上', at: { furniture: 'trunk', anchor: 'top' } },
      { id: 'small2', size: 'small', name: '低い棚の上', at: { furniture: 'shelf', anchor: 'top' } },
      { id: 'medium1', size: 'medium', name: '望遠鏡の横', pos: [0.95, 0, -1.5] },
      { id: 'medium2', size: 'medium', name: 'マットレスの横', pos: [-0.55, 0, 0.2] },
      { id: 'large1', size: 'large', name: '天窓の下', pos: [-1.85, 0, -2.3] },
    ] },
  { id: 'garden', name: 'ひろい家', price: 3600, size: 9.5, wall: '#eef0e2', floor: '#d6c09b', accent: '#9dbb93',
    furniture: [
      { model: 'gardenWindow', pos: [-1.4, 0, wallFace(9.5)] },
      { model: 'wallClock', pos: [-1.4, 2.75, wallFace(9.5)] }, // 窓の上
      { model: 'sofa', pos: [0.55, 0, -4.245] },
      { id: 'coffee', model: 'coffeeTable', pos: [-0.6, 0, -4.1] }, // ソファの左
      { model: 'floorLamp', pos: [1.53, 0, -4.45] }, // ソファの右
      { model: 'rug', pos: [0.4, 0, -1.9] },
      { id: 'books', model: 'bookshelf', pos: [2.15, 0, -4.5] },
      { model: 'stairs', pos: [9.5 / 2 - 0.475, 0, -2.9] }, // 奥の壁の右はしにぴったりつける
      { id: 'dining', model: 'diningSet', pos: [-0.8, 0, 1.2] }, // 手前の左
    ],
    slots: [
      { id: 'wall1', size: 'wall', name: 'ソファの上の壁', pos: [0.55, 1.7, backWall(9.5)] },
      { id: 'wall2', size: 'wall', name: '本棚の上の壁', pos: [2.15, 2.25, backWall(9.5)] },
      { id: 'small1', size: 'small', name: 'コーヒーテーブルの上', at: { furniture: 'coffee', anchor: 'top' } },
      { id: 'small2', size: 'small', name: '本棚の上', at: { furniture: 'books', anchor: 'top' } },
      { id: 'small3', size: 'small', name: 'テーブルの上', at: { furniture: 'dining', anchor: 'top' } },
      { id: 'medium1', size: 'medium', name: '窓の前', pos: [-1.25, 0, -3.4] },
      { id: 'medium2', size: 'medium', name: 'ラグのはし', pos: [1.55, 0, -1.4] },
      { id: 'large1', size: 'large', name: '窓のそば', pos: [-2.0, 0, -2.8] },
    ] },
];

// コンビニの内装（設計書 3.14・3.17）。奥の壁の面は z = -2.55。置き場所は持たない（3.12）
// clerk：店員さんの立つ位置。レジのカウンターの奥の踏み台の上
export const SHOP = {
  furniture: [
    { model: 'drinkFridge', pos: [-1.5, 0, -2.25] }, // 奥の壁ぞいの左
    { model: 'menuBoard', pos: [0.65, 2.0, -2.55] }, // 店員さんのうしろの壁
    { model: 'registerCounter', pos: [0.65, 0, -0.95] },
    { model: 'shopShelf', pos: [-1.55, 0, 0.35], rotY: 90 }, // 相棒の左ななめ手前。冷蔵ケースと直角に、相棒のほうを向く
  ],
  clerk: [0.65, 0.25, -1.6],
};

// カフェの内装（設計書 3.12・3.17）。奥の壁の面は z = -2.55。level：増築のどの段階（CAFE_LEVELS の番号）から出るか（省いたら 0）
// arch：二間の店で、奥の壁にあくアーチの入り口（x：真ん中、w：幅、h：てっぺんの高さ）。奥にもう一部屋（奥の壁の面は room.back）
// door：テラスのある店で、奥の壁にできるガラス戸。外にテラス
// 置き場所の id は、おうちの置き場所とかぶらないよう cafe_ を付ける
export const CAFE = {
  arch: { x: -3.2, w: 1.8, h: 2.5, level: 1, room: { w: 3.4, back: -5.2 } }, // 左。広い画面で見える（スマホでは見切れてよい）
  door: { x: 4.55, w: 1.2, h: 2.3, level: 2 }, // 右はし
  furniture: [
    { model: 'pottedPlant', pos: [-4.6, 0, -2.2] }, // 左の奥のすみ
    { id: 'counter', model: 'cafeCounter', pos: [2.55, 0, -1.95] }, // 右奥。コーヒーマシンとケーキのショーケース
    { model: 'cupShelf', pos: [2.55, 1.4, -2.55] }, // カウンターの奥の壁
    { id: 'high', model: 'highShelf', pos: [-1.0, 1.95, -2.55] }, // 左の上。吹き出しより上
    { model: 'sideboard', pos: [-3.9, 0, -4.95], level: 1 }, // 奥の部屋
    { model: 'cafeTableSet', pos: [-2.9, 0, -3.95], level: 1 },
    { model: 'pendantLamp', pos: [-2.9, 0, -3.95], level: 1 },
    { model: 'awning', pos: [4.55, 2.45, -2.55], level: 2 }, // ガラス戸の上
    { model: 'parasolTable', pos: [4.6, 0, -4.6], level: 2 }, // テラス
    { id: 'doorPlant', model: 'pottedPlant', pos: [3.65, 0, -2.25], scale: 0.7, level: 2 }, // ガラス戸の横
  ],
  // 置き場所は、スマホ縦でも見切れない真ん中の上に、壁と小の1つずつ（増やせそうな場所が見つかったら足す）
  slots: [
    { id: 'cafe_wall1', size: 'wall', name: 'まんなかの壁', pos: [0.35, 2.3, -2.475] },
    { id: 'cafe_small1', size: 'small', name: '高い棚の上', at: { furniture: 'high', anchor: 'top' } },
  ],
};

// カフェの増築（3段階）
// seats：いま対応しているお客さまのほかに、待っているお客さまの席の数（奥の席に座って、頼みたい種類を吹き出しで出す）
// カフェの評判（設計書 3.19。数は8章の（提案））。出来ばえ「よい」のときだけ上がり、下がらない。やりこみ要素なので、コインやメニューには使わない
// gain：「よい」1回で上がる量（お店の段階ごと。改築のおまけ）　steps：段階が上がる評判の数
// news：段階が上がったときの短い知らせ。評判そのものは言わず、起きたことだけを伝える
// talk：カフェで相棒がときどき言うひとこと。段階 n のときは、はじめの n 本から選ぶ（段階が上がるほど増える）　talkEvery：何人にひとりか（この間で毎回引く）
export const FAME = {
  gain: [1, 2, 3],
  steps: [10, 30, 60, 100, 150],
  news: ['「また来るね」と言われた', '近所の人が、お店の話をしていたらしい', '遠くから来たというお客さまがいた', '開店前から待っている人がいた', '町の案内図に、お店がのった'],
  talk: ['ねえ、最近お客さん多くない？', 'さっきの人、うわさ聞いて来たって', '遠くから来てくれた人もいたよ', '外まで並んでたよ', 'ここ、人気のお店なんだって'],
  talkEvery: [5, 10],
};
export const CAFE_LEVELS = [
  { name: '小さな店', price: 0, bonus: 1, seats: 1 },
  { name: '二間の店', price: 800, bonus: 1.2, seats: 2 },
  { name: 'テラスのある店', price: 2500, bonus: 1.5, seats: 3 },
];

// コンビニ（3章）。おもちゃは遊び方の種類で分ける。商品は描くと増やせて、自分で描いたものは割引になる
export const TOY_TYPES = {
  ball: { name: 'ボール', note: '投げて追いかける', verb: '投げる' },
  wand: { name: '猫じゃらし', note: '振ってじゃれさせる', verb: '振る' },
  plush: { name: 'ぬいぐるみ', note: 'ぎゅっと抱きしめる', verb: 'ぎゅっとする' },
};
export const NEW_ITEM_PRICE = { food: 40, toy: 90 };
export const SELF_DISCOUNT = 0.7; // 自分で描いた商品は3割引き

// ---- 魔法のペンが描ける絵（設計書 6.1）----
// 絵を足すときは、次の2つだけ
//   1. 絵を public/assets/pen/ に置く（名前は <種類>-<英小文字の名前>.png または .svg）
//   2. 下の PEN の、その種類の一覧に1行足す
// npm test のはじめに、使った絵の記録 tests/pen-history.txt へ自動で足される（コミットに含める）
// どの種類も { id, name, src } ＋ その種類だけの項目。id はその種類の中でかぶらない英小文字
// 絵の決まり（これから足す絵）：正方形 512×512、背景は透明、上下左右に1割ほどの余白、手描きの質感（太めの線、べた塗り寄り）
// 守ること：絵ファイルを消さない・名前を変えない（セーブには絵の場所が入っている）。選べなくしたいときは、行だけ消す
// PEN の絵をほかの場面（お客さまなど）でも使うときは、id を持たせて penSrc(種類, id) で取り出す
// どの絵も、このゲームのために関係者か Claude が描いたもの（設計書 6.1）。同じ名前のファイルで上書きすれば差し替わる
const pen = file => `assets/pen/${file}`;

// コラボの相棒：1枚絵＋表情の差分7枚（設計書 3.8。art/collab/README.md）。collab の子は法的表示に名前が出る
const collab = (id, name) => {
  const f = face => pen(`vt-${id}-${face}.png`);
  return {
    id, name, src: f('normal'), collab: true,
    faces: { talk: f('normalTalk'), smile: f('smile'), smileTalk: f('smileTalk'), happy: f('happy'), sad: f('sad'), angry: f('angry') },
  };
};

export const PEN = {
  // 相棒。faces：表情の差分（使う枠だけ。ない枠は代わりで埋まる。FACE_SLOTS）、credit：法的表示に出す表記
  companion: [
    collab('rotan', '龍惺ろたん'),
    collab('fuwamu', '宵夢ふわむ'),
    collab('miina', '春霞みぃな'),
    { id: 'shiro', name: 'しろ', src: pen('human1.svg') },
    { id: 'anzu', name: 'あんず', src: pen('human2.svg') },
    { id: 'kurumi', name: 'くるみ', src: pen('human3.svg') },
    ...['みるく', 'ミント', 'ちゃちゃ', 'こむぎ', 'もも', 'むぎ', 'すみ', 'ぎん', 'もこ', 'ましろ'].map((name, i) => ({ id: `cat${i}`, name, src: pen(`cat${i}.png`) })),
  ],
  // カフェの料理。cat：種類（CATEGORIES。お客さまはこの種類で頼む）、price：値段
  dish: [
    { id: 'hamburger', name: 'ハンバーガー', cat: 'meal', price: 240 },
    { id: 'coffee', name: 'ドリップコーヒー', cat: 'drink', price: 140 },
    { id: 'sandwich', name: 'サンドイッチ', cat: 'salty', price: 180 },
    { id: 'cookie', name: 'チョコチップクッキー', cat: 'sweet', price: 180 },
    { id: 'lemonade', name: 'レモネード', cat: 'drink', price: 190 },
    { id: 'toast', name: 'バタートースト', cat: 'salty', price: 210 },
    { id: 'pancake', name: 'いちごのパンケーキ', cat: 'sweet', price: 300 },
    { id: 'soup', name: 'かぼちゃのスープ', cat: 'meal', price: 300 },
    { id: 'omelette', name: 'オムライス', cat: 'meal', price: 420 },
    { id: 'parfait', name: 'パフェ', cat: 'sweet', price: 360 },
    { id: 'latte', name: 'カフェラテ', cat: 'drink', price: 260 },
    { id: 'salad', name: 'サラダ', cat: 'salty', price: 280 },
  ].map(d => ({ ...d, src: pen(`food-${d.id}.svg`) })),
  // コンビニのごはん。shop：はじめからお店に並べるときの値段（なければ、描いたときだけ並ぶ）
  food: [
    { id: 'cookie', name: 'クッキー', src: pen('food-cookie.svg'), shop: 20 },
    { id: 'omelette', name: 'オムライス', src: pen('food-omelette.svg'), shop: 40 },
    { id: 'pancake', name: 'パンケーキ', src: pen('food-pancake.svg'), shop: 60 },
  ],
  // おもちゃ。toy：遊び方（TOY_TYPES）。shop はごはんと同じ
  toy: [
    { id: 'ball', name: 'ボール', src: pen('toy-ball.svg'), toy: 'ball', shop: 60 },
    { id: 'wand', name: '猫じゃらし', src: pen('toy-wand.svg'), toy: 'wand', shop: 80 },
    { id: 'plush', name: 'おさかなのぬいぐるみ', src: pen('toy-plush.svg'), toy: 'plush', shop: 120 },
  ],
  // 置き場所に飾る物（設計書 3.12）。size：SLOT_SIZES。壁の置き場所は poster を使う
  decor: [
    { id: 'vase', name: '一輪ざし', size: 'small', src: pen('decor-vase.svg') },
    { id: 'cactus', name: 'サボテン', size: 'small', src: pen('decor-cactus.svg') },
    { id: 'plant', name: '鉢植え', size: 'medium', src: pen('decor-plant.svg') },
    { id: 'bigplant', name: '背の高い観葉植物', size: 'large', src: pen('decor-bigplant.svg') },
  ],
  // おへやのポスター（壁の置き場所）
  poster: [
    { id: 'sun', name: 'おひさま', src: pen('poster-sun.svg') },
    { id: 'star', name: 'ほし', src: pen('poster-star.svg') },
  ],
};
// PEN の絵を、種類と id で取り出す。PEN の絵をほかの場面でも使うときは、場所を組み立てずにこれを使う（どこで使っているかたどれるように）
export const penSrc = (kind, id) => PEN[kind].find(x => x.id === id)?.src;
// コンビニの店員さんの見た目（PEN.companion の id）
export const SHOP_CLERK = 'cat7';
// カフェ：お客さまが来てから、この秒数たっても出せていないと、待ちすぎのひとことを言う（料理のミニゲームやポップアップの間は数えない）
export const CAFE_WAIT = 40;
// カフェのメニューに、はじめから入っている料理（PEN.dish の id）
export const STARTER_DISHES = ['hamburger', 'coffee', 'sandwich'];
// コンビニに、はじめから並んでいる商品（PEN.food・PEN.toy の shop から作る）。セーブには写さない（store.js の shopItems）
export const SHOP_START = [
  ...PEN.food.filter(x => x.shop).map(x => ({ id: `s-${x.id}`, kind: 'food', name: x.name, image: x.src, price: x.shop, self: false })),
  ...PEN.toy.filter(x => x.shop).map(x => ({ id: `s-${x.id}`, kind: 'toy', toy: x.toy, name: x.name, image: x.src, price: x.shop, self: false })),
];

// ハラハラモード（3.5）。時間は試作用に短め
// 1日の区切り（設計書 3.7）。時間帯は行動で進む：おでかけから帰ると1つ進み、おやすみで次の日の朝に戻る
export const PHASES = ['朝', '昼', '夕方'];
export const OUTINGS_PER_DAY = 2; // おでかけできるのは朝と昼の2回（夕方はできない）
// おさんぽ（設計書 3.13）
// 行き先（公園はおもちゃが多め、川べりはよく見つかるけどよごれやすい、商店街はごはんが多めでよごれにくい）。tiers：分かれ道の2択が、それぞれどの段（WALK_TIERS）になりやすいか（重み）。find：見つかる物の種類の重み
// dirt：帰ってきたときにたまる汚れ（秒。HARAHARA.dirtyToSick と同じ物差し）
// forks：分かれ道の2択の名前（どれか1組を出す）。look：外の景色（scene.js）
export const WALKS = [
  { id: 'park', name: '公園', tiers: [1, 2, 1], find: { toy: 2, food: 1 }, dirt: 120,
    forks: [['草むら', 'ベンチのほう'], ['すべり台のほう', '花だん']], look: 'park' },
  { id: 'river', name: '川べり', tiers: [2, 2, 0.5], find: { toy: 1, food: 1 }, dirt: 300,
    forks: [['水ぎわ', '土手の上'], ['橋の下', '石の多いところ']], look: 'river' },
  { id: 'street', name: '商店街', tiers: [1, 2, 1], find: { toy: 1, food: 2 }, dirt: 40,
    forks: [['パン屋さんのほう', '路地のほう'], ['八百屋さんのほう', '公民館のほう']], look: 'street' },
];
// 分かれ道の段：見つかる確率と、そのヒントのことば。2択はそれぞれ別々に段を引き、ことばを1つ出す
export const WALK_TIERS = [
  { chance: 0.9, hints: ['なにかが光った？', 'ひらひらしたものが見える', 'がさがさ音がする'] },
  { chance: 0.5, hints: ['いいにおいがする', '誰かが鼻歌を歌っている', '鳥が集まっている'] },
  { chance: 0.2, hints: ['風が気持ちよさそう', 'ひなたぼっこによさそう', 'しずかで落ちつく'] },
];
// 歩く時間（秒）：分かれ道まで、分かれ道のあと
export const WALK_TIME = { toFork: 6, afterFork: 4 };
export const HARAHARA = {
  multiplier: 1.5,
  // 時計は、おへや・カフェ・コンビニの画面を見ている間だけ進む（ポップアップ・ミニゲーム・お絵かきの間は止まる）
  dirtyToSick: 1200, // 秒。よごれたまま20分で具合が悪くなる（その半分の10分で「よごれている」と知らせる）
  sickToGone: 300, // 具合が悪いまま5分でお別れ
  lonelyToEscape: 480, // 8分なでも遊びもしないと、逃げ出す（なかよし・ごきげんが低いときだけ）
};

// ---- 相棒の気持ち（設計書 3.8）----
// 気持ちは「ふつう」＋4つ。いくつも当てはまるときは order の順で1つだけ出す
export const FEELINGS = {
  happy: { name: 'うれしい' },
  sulky: { name: 'すねている' },
  down: { name: 'しょんぼり' },
  cheerful: { name: 'ごきげん' },
  normal: { name: 'ふつう' },
};
// 表情の差分の枠（3.8）。基本の絵（src）はいつも使う。ない枠は backup の順に代わりを探し、なければ基本の絵
//   talk 系は「話している間、交互に出す口あけの絵」。どれもなければ、絵を小さく上下に揺らす
export const FACE_SLOTS = {
  talk: { name: '基本・口あけ', backup: [] },
  smile: { name: 'にこにこ', backup: [] },
  smileTalk: { name: 'にこにこ・口あけ', backup: ['talk'] },
  happy: { name: 'うれしい', backup: ['smile'] },
  sad: { name: 'かなしい', backup: [] },
  angry: { name: 'おこり', backup: ['sad'] },
};
// 気持ちごとに使う枠（ふつうは基本の絵）
export const FEELING_FACE = { normal: null, cheerful: 'smile', happy: 'happy', down: 'sad', sulky: 'angry' };

// しょんぼりの理由。ステータス欄にアイコンで出して、何をすればいいかわかるようにする
export const NEEDS = {
  hunger: { name: 'おなかがすいた', icon: 'bowl' },
  dirty: { name: 'よごれている', icon: 'bath' },
  lonely: { name: 'さみしい', icon: 'heart' },
  sick: { name: '具合が悪い', icon: 'sick' },
};
// 切り替わる目安（あとで調整する。8章）
export const FEELING = {
  cheerful: 70, // ごきげんがこれ以上で「ごきげん」
  hungry: 30, // おなかがこれ未満で「おなかがすいた」
  dirty: HARAHARA.dirtyToSick / 2, // よごれ（秒）が、病気になるまでの半分を過ぎたら
  lonely: HARAHARA.lonelyToEscape / 2, // さみしさ（秒）が、逃げ出すまでの半分を過ぎたら。ハラハラモードでは「すねる」
  // さみしさの増え方（1秒あたり）。カフェとコンビニでは相棒もそばにいるので、おへやの半分。料理を出す・次の日になるでも 0 に戻る
  lonelyRate: { room: 1, cafe: 0.5, shop: 0.5, walk: 0 }, // おさんぽ中はずっといっしょ
  happySec: 5, // なでた・遊んだ・ごはん・お風呂のあと、「うれしい」が続く秒数
};

// ---- 法的表示（設定 → 法的表示）----
// 外から持ってきたもの（ライブラリ・フォント・音など）を足したら、LEGAL_CREDITS に1行足す。
//   { kind, name, by, license?, url?, licenseUrl? }  kind は LEGAL_KINDS のどれか。並びは LEGAL_KINDS の順
// コラボの相棒は、ここには書かない。魔法のペンの相棒（PEN.companion）の collab・credit から自動で並ぶ（設計書 3.8）
export const LEGAL = {
  title: 'おえかき暮らし',
  copyright: '© 2026 SyafuChan3333',
};

export const LEGAL_KINDS = {
  chara: 'キャラクター',
  lib: 'ライブラリ',
  font: 'フォント',
  music: '音楽',
  sound: '効果音',
};

export const LEGAL_CREDITS = [
  { kind: 'lib', name: 'three.js', by: 'three.js authors', license: 'MIT License', url: 'https://threejs.org/', licenseUrl: 'vendor/THREE-LICENSE.txt' },
  { kind: 'font', name: 'Yusei Magic', by: 'Tanukizamurai', license: 'SIL Open Font License 1.1', url: 'https://github.com/tanukifont/YuseiMagic' },
  { kind: 'font', name: 'Yomogi', by: 'Satsuyako', license: 'SIL Open Font License 1.1', url: 'https://fonts.google.com/specimen/Yomogi' },
  { kind: 'music', name: '日向ぼっこ・のほほん喫茶', by: '甘茶（甘茶の音楽工房）', url: 'https://amachamusic.chagasi.com/' },
  { kind: 'sound', name: 'Interface Sounds', by: 'Kenney', license: 'CC0', url: 'https://kenney.nl/assets/interface-sounds' },
  { kind: 'sound', name: 'ぴょこ・その１', by: 'Tスタ', license: '利用規約', url: 'https://tnosite.com/staging-se/#comical_se', licenseUrl: 'https://tnosite.com/agreement/' },
  { kind: 'sound', name: 'household shower', by: 'freesound_community（Pixabay）', license: 'Pixabay Content License', url: 'https://pixabay.com/sound-effects/household-shower-79059/', licenseUrl: 'https://pixabay.com/service/license-summary/' },
  { kind: 'sound', name: 'Pencil Foley Write 3', by: 'floraphonic（Pixabay）', license: 'Pixabay Content License', url: 'https://pixabay.com/sound-effects/film-special-effects-pencil-foley-write-3-162852/', licenseUrl: 'https://pixabay.com/service/license-summary/' },
  { kind: 'sound', name: 'Hair Dryer 01', by: 'freesound_community（Pixabay）', license: 'Pixabay Content License', url: 'https://pixabay.com/sound-effects/film-special-effects-hair-dryer-01-97988/', licenseUrl: 'https://pixabay.com/service/license-summary/' },
  { kind: 'sound', name: '泡03・高音・単音', by: 'On-Jin ～音人～', license: '利用規約', url: 'https://on-jin.com/', licenseUrl: 'https://on-jin.com/kiyaku.php' },
];

// 法的表示に並べる中身を、種類ごとにまとめて返す。
// キャラクター：コラボの相棒（いまは名前だけ）と、credit を持つ魔法のペンの相棒
export function legalSections() {
  const chara = PEN.companion
    .filter(c => c.credit || c.collab)
    .map(c => ({ kind: 'chara', name: c.name, by: c.credit || '' }));
  const all = [...chara, ...LEGAL_CREDITS];
  return Object.entries(LEGAL_KINDS)
    .map(([kind, title]) => ({ kind, title, items: all.filter(x => x.kind === kind) }))
    .filter(s => s.items.length);
}
