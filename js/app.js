// 画面の制御：ベット・配札演出・精算・罫線・設定
import { Shoe, dealRound, settle, betMultiplier, handTotal, NUMBER_ODDS, RANK_LABEL, SUITS, BANKER_RULES, BET_DEFS } from './engine.js?v=202612090849';
import { HOUSE_EDGE } from './house-edge.js?v=202612090849';
import { allRoads, askRoad, readPattern, placeGrid, colorColumns } from './roads.js?v=202612090849';
import { nextHandOdds, rankCounts, fullShoeCounts } from './odds.js?v=202612090849';

const $ = (id) => document.getElementById(id);
const KEY = 'baccarat-sim-v2'; // v2：ウォン単位
const START = 1000000;
const CHIPS = [10000, 50000, 100000, 500000, 1000000]; // 最低ベットは 10,000ウォン

// パンフレットのテーブル図に書かれている各エリアの上限（MAX、ウォン）
const NUM_MAX = { 1: 300000, 2: 500000, 3: 500000, 4: 500000, 5: 1000000, 6: 2000000, 8: 4000000, 9: 5000000 };
const MAX = {
  P: 20000000, B: 20000000, T: 3000000, T03: 500000, T46: 2000000, T79: 2000000,
  PP: 2000000, BP: 2000000, PLUS: 300000, S7: 2000000, B7: 1000000, S6: 2000000, B6: 500000,
  L6: 2000000, DT: 300000, P3: 6000000, B3: 5000000,
};
for (const [n, m] of Object.entries(NUM_MAX)) { MAX['PN' + n] = m; MAX['BN' + n] = m; }
const maxOf = (id) => MAX[id] || Infinity;

// テーブル図と同じ表記（n to 1・MAX・中国語の表示）
const M = (id) => `<span class="max">MAX ${MAX[id].toLocaleString('en-US')}</span>`;
const CELL = {
  B3: () => `<span class="nm3">BANKER <br class="x">3 CARDS <br class="x">WIN</span><b class="to big">5 to 1</b>${M('B3')}`,
  P3: () => `<span class="nm3">PLAYER <br class="x">3 CARDS <br class="x">WIN</span><b class="to big">4 to 1</b>${M('P3')}`,
  BP: () => `<span class="nm">BANKER <br class="x">PAIR</span><span class="pill navy">庄对子</span><b class="to big">11 to 1</b>${M('BP')}`,
  PP: () => `<span class="nm red">PLAYER <br class="x">PAIR</span><span class="pill red">闲对子</span><b class="to big">11 to 1</b>${M('PP')}`,
  B6: () => `<span class="pill purple">BIG 6<small>3 cards</small></span><span class="to">50 to 1</span>${M('B6')}`,
  S6: () => `<span class="pill purple">SMALL 6<small>2 cards</small></span><span class="to">22 to 1</span>${M('S6')}`,
  L6: () => `<span class="pill purple">LUCKY 6</span><span class="to sm">2 cards 12 to 1<br>3 cards 20 to 1</span>${M('L6')}`,
  B7: () => `<span class="pill purple">BIG 7<small>3 cards</small></span><span class="to">30 to 1</span>${M('B7')}`,
  S7: () => `<span class="pill purple">SMALL 7<small>2 cards</small></span><span class="to">15 to 1</span>${M('S7')}`,
  DT: () => `<span class="pill purple">DRAGON <br class="x">TIGER</span><span class="to sm">4 cards 30 to 1<br>5 cards 40 to 1<br>6 cards 100 to 1</span>${M('DT')}`,
  B: () => `<span class="pill navy big">BANKER <br class="x">庄</span><b class="to huge">1 to 1</b>${M('B')}`,
  P: () => `<span class="pill red big">PLAYER <br class="x">闲</span><b class="to huge">1 to 1</b>${M('P')}`,
  T: () => `<span class="pill green big">TIE 和</span><b class="to huge">8 to 1</b>${M('T')}`,
  T03: () => `<b class="tie-n">0〜3 TIE</b><span class="to">40 to 1</span>${M('T03')}`,
  T46: () => `<b class="tie-n">4〜6 TIE</b><span class="to">20 to 1</span>${M('T46')}`,
  T79: () => `<b class="tie-n">7〜9 TIE</b><span class="to">17 to 1</span>${M('T79')}`,
  PLUS: () => `<span class="nm gold">PAIR PLUS</span><span class="pill yellow">对子</span><span class="to sm">Single<span class="l"> Pair :</span> 4 to 1<br>Double<span class="l"> Pair :</span> 20 to 1<br>Twins<span class="l"> Pair :</span> 100 to 1</span>${M('PLUS')}`,
};
const SPEED = { normal: { label: '普通', ms: 420 }, fast: { label: '速い', ms: 160 }, instant: { label: '一瞬', ms: 0 } };

// エリアに表示する名前と配当
const LABEL = {
  P: ['PLAYER', '1倍'], B: ['BANKER', '1倍'], T: ['TIE', '8倍'],
  T03: ['TIE 0〜3', '40倍'], T46: ['TIE 4〜6', '20倍'], T79: ['TIE 7〜9', '17倍'],
  PP: ['PLAYER PAIR', '11倍'], BP: ['BANKER PAIR', '11倍'],
  PLUS: ['PAIR PLUS', 'シングル 4倍<br>ダブル 20倍<br>ツインズ 100倍'],
  S7: ['SMALL 7', '2枚で7 15倍'], B7: ['BIG 7', '3枚で7 30倍'],
  S6: ['SMALL 6', '2枚で6 22倍'], B6: ['BIG 6', '3枚で6 50倍'],
  L6: ['LUCKY 6', '2枚 12倍<br>3枚 20倍'],
  DT: ['DRAGON TIGER', 'P7 対 B6<br>4枚30・5枚40・6枚100倍'],
  P3: ['PLAYER<br>3 CARDS WIN', '4倍'], B3: ['BANKER<br>3 CARDS WIN', '5倍'],
};
// ルール画面の「勝つ条件」
const COND = {
  P: 'PLAYERの勝ち（TIEは返金）', B: 'BANKERの勝ち（TIEは返金）', T: '引き分け（合計0〜9のどれでも）',
  T03: '合計0〜3どうしの引き分け', T46: '合計4〜6どうしの引き分け', T79: '合計7〜9どうしの引き分け',
  PP: 'PLAYERの最初の2枚が同じ数字・絵柄', BP: 'BANKERの最初の2枚が同じ数字・絵柄',
  PLUS: 'どちらか一方がペア＝4倍／両方が別々のペア＝20倍／両方が同じ数字・絵柄のペア＝100倍',
  S7: 'PLAYERが2枚の合計7で勝ち', B7: 'PLAYERが3枚の合計7で勝ち',
  S6: 'BANKERが2枚の合計6で勝ち', B6: 'BANKERが3枚の合計6で勝ち', L6: 'BANKERが合計6で勝ち（2枚12倍・3枚20倍）',
  DT: 'PLAYER 7 対 BANKER 6 でPLAYERの勝ち。配られた合計枚数で4枚30倍・5枚40倍・6枚100倍',
  P3: 'PLAYERが3枚で勝ち', B3: 'BANKERが3枚で勝ち',
};

// ---------------- 状態 ----------------
const defaults = () => ({ balance: START, settings: { bankerRule: 'even', speed: 'normal', keepBets: false, preDeal: 20 }, stats: { rounds: 0, wagered: 0, net: 0, best: 0 } });
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && typeof d.balance === 'number') return { ...defaults(), ...d, settings: { ...defaults().settings, ...d.settings }, stats: { ...defaults().stats, ...d.stats } };
  } catch { /* 読めなければ初期値 */ }
  return defaults();
}
const saved = load();
const S = {
  balance: saved.balance,
  settings: saved.settings,
  stats: saved.stats,
  bets: {},
  actions: [],
  lastBets: null,
  chip: 10000,
  dealing: false,
  result: null, // 直前のゲームの結果表示（次の操作で消える）
  road: [],
};
let shoe = null;
const PRE_DEAL = [0, 10, 20, 30];
// シュー（残りのカード）と罫線も保存して、再読み込みしても同じ台の続きから遊べるようにする
const enc = (cards) => cards.map((c) => String.fromCharCode(48 + (c.rank - 1) * 4 + c.suit)).join('');
const dec = (str) => [...str].map((ch) => { const k = ch.charCodeAt(0) - 48; return { rank: Math.floor(k / 4) + 1, suit: k % 4 }; });
function save() {
  const data = { balance: S.balance, settings: S.settings, stats: S.stats, road: S.road };
  if (shoe && shoe.cards && shoe.cut) data.shoe = { c: enc(shoe.cards), pos: shoe.pos, cut: shoe.cut };
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* 保存できない環境でも遊べる */ }
}
function restoreShoe() {
  const d = saved.shoe;
  if (!d || typeof d.c !== 'string' || d.c.length !== 416 || !Array.isArray(saved.road)) return false;
  shoe = new Shoe(8);
  shoe.cards = dec(d.c);
  shoe.pos = d.pos;
  shoe.cut = d.cut;
  shoe.shuffled = false;
  S.road = saved.road;
  return true;
}
/** 新しいシュー：シャッフルして、設定の数だけゲームを自動で進める（ベットなし） */
function startShoe() {
  shoe = new Shoe(8);
  S.road = [];
  for (let i = 0; i < S.settings.preDeal; i++) S.road.push(roadEntry(dealRound(shoe)));
  shoe.shuffled = false;
}
const roadEntry = (res) => ({ w: res.winner, pt: res.pt, bt: res.bt, pp: res.p[0].rank === res.p[1].rank, bp: res.b[0].rank === res.b[1].rank });

const fmt = (v) => Math.round(v).toLocaleString('ja-JP');
const short = (v) => (v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1000 ? +(v / 1000).toFixed(1) + 'K' : String(v));
const total = () => Object.values(S.bets).reduce((a, b) => a + b, 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- テーブルの描画 ----------------
function buildTable() {
  // 各マスの位置：縦向き（パンフレット通り）と、それを時計回りに90度回した横向きの両方を CSS 変数で持つ
  for (const el of document.querySelectorAll('[data-a]')) {
    const R = +el.parentElement.dataset.rows;
    const [r1, c1, r2, c2] = el.dataset.a.split('/').map(Number);
    el.style.setProperty('--pr', `${r1} / ${r2}`);
    el.style.setProperty('--pc', `${c1} / ${c2}`);
    el.style.setProperty('--lr', `${c1} / ${c2}`);
    el.style.setProperty('--lc', `${R + 2 - r2} / ${R + 2 - r1}`);
  }
  for (const el of document.querySelectorAll('.spot')) {
    const id = el.dataset.bet;
    const mk = el.querySelector('.mk'); // 丸数字（パンフレットのルール番号）は残す
    const num = id.match(/^[PB]N(\d)$/);
    el.innerHTML = num
      ? `<b class="n">${num[1]}</b><span class="to">${NUMBER_ODDS[num[1]]} to 1</span>${M(id)}`
      : CELL[id]();
    if (mk) el.append(mk);
    el.insertAdjacentHTML('beforeend', '<span class="stack" hidden></span>');
    el.title = `${BET_DEFS[id].name}：${COND[id] || (num ? `${id[0] === 'P' ? 'PLAYER' : 'BANKER'}が合計${num[1]}で勝ち` : '')}（上限 ${fmt(maxOf(id))}ウォン）`;
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
  }
  refreshBankerLabel();
}
function refreshBankerLabel() {
  const el = document.querySelector('.spot[data-bet="B"] .to');
  el.innerHTML = { even: '1 to 1', half6: '1 to 1<small>（6で勝つと1 to 2）</small>', comm5: '1 to 1<small>（手数料5%）</small>' }[S.settings.bankerRule];
}

function chipClass(v) {
  let k = 0;
  CHIPS.forEach((x, i) => { if (v >= x) k = i; });
  return 'k' + k;
}
function renderSpots() {
  const show = S.result ? S.result.bets : S.bets;
  for (const el of document.querySelectorAll('.spot')) {
    const id = el.dataset.bet;
    const v = show[id] || 0;
    const st = el.querySelector('.stack');
    st.hidden = !v;
    if (v) {
      st.className = 'stack ' + chipClass(v);
      st.textContent = short(v);
    }
    el.classList.remove('win', 'lose', 'push', 'hit');
    if (S.result) {
      const m = S.result.mult[id];
      if (v && m !== undefined) el.classList.add(m > 0 ? 'win' : m === 0 ? 'push' : 'lose');
      else if (S.result.hits.has(id)) el.classList.add('hit'); // 賭けていないが当たったエリア
    }
  }
  $('betTotal').textContent = fmt(S.result ? 0 : total());
  $('balance').textContent = fmt(S.balance);
  const busy = S.dealing;
  $('dealBtn').disabled = busy;
  for (const id of ['undoBtn', 'clearBtn', 'doubleBtn']) $(id).disabled = busy || !total();
  $('rebetBtn').disabled = busy || !S.lastBets;
}

// ---------------- ベット操作 ----------------
function clearResult() {
  if (!S.result) return;
  S.result = null;
  document.querySelectorAll('.hand').forEach((h) => h.classList.remove('won'));
}
function place(id, amt = S.chip) {
  if (S.dealing) return;
  clearResult();
  if (total() + amt > S.balance) {
    toast('残高が足りません');
    return renderSpots();
  }
  if ((S.bets[id] || 0) + amt > maxOf(id)) {
    toast(`このエリアの上限は ${fmt(maxOf(id))}ウォンです`);
    return renderSpots();
  }
  S.bets[id] = (S.bets[id] || 0) + amt;
  S.actions.push([id, amt]);
  renderSpots();
}
function removeSpot(id) {
  if (S.dealing) return;
  clearResult();
  if (!S.bets[id]) return renderSpots();
  delete S.bets[id];
  S.actions = S.actions.filter(([x]) => x !== id);
  renderSpots();
}
function undo() {
  if (S.dealing) return;
  clearResult();
  const a = S.actions.pop();
  if (a) {
    S.bets[a[0]] -= a[1];
    if (S.bets[a[0]] <= 0) delete S.bets[a[0]];
  }
  renderSpots();
}
function clearBets() {
  if (S.dealing) return;
  clearResult();
  S.bets = {};
  S.actions = [];
  renderSpots();
}
function rebet() {
  if (S.dealing || !S.lastBets) return;
  clearResult();
  const need = Object.values(S.lastBets).reduce((a, b) => a + b, 0);
  if (need > S.balance) return toast('残高が足りません');
  S.bets = { ...S.lastBets };
  S.actions = Object.entries(S.bets);
  renderSpots();
}
function double() {
  if (S.dealing) return;
  clearResult();
  if (total() * 2 > S.balance) return toast('残高が足りません');
  const over = Object.keys(S.bets).find((k) => S.bets[k] * 2 > maxOf(k));
  if (over) return toast(`${BET_DEFS[over].name} が上限（${fmt(maxOf(over))}ウォン）を超えます`);
  for (const k of Object.keys(S.bets)) {
    S.actions.push([k, S.bets[k]]);
    S.bets[k] *= 2;
  }
  renderSpots();
}

// ---------------- 配札と精算 ----------------
function cardHtml(c, third) {
  const red = c.suit === 1 || c.suit === 2;
  return `<div class="card${third ? ' third' : ''}"><div class="inner"><div class="face ${red ? 'red' : ''}"><span class="r">${RANK_LABEL[c.rank]}</span><span class="s">${SUITS[c.suit]}</span><span class="big">${SUITS[c.suit]}</span></div><div class="back"></div></div></div>`;
}
async function deal() {
  if (S.dealing) return;
  clearResult();
  const bets = { ...S.bets };
  const stake = total();
  if (stake > S.balance) return toast('残高が足りません');
  S.dealing = true;
  S.balance -= stake;
  renderSpots();

  if (shoe.needsShuffle()) {
    startShoe();
    renderRoads();
    toast(S.settings.preDeal ? `新しいシューです。${S.settings.preDeal}ゲーム進めたところから始めます` : 'カードをシャッフルしました（新しいシュー）');
  }
  const res = dealRound(shoe);
  const ms = SPEED[S.settings.speed].ms;
  $('cardsP').innerHTML = '';
  $('cardsB').innerHTML = '';
  $('totalP').textContent = '–';
  $('totalB').textContent = '–';
  setResult('配っています…', '');
  const shown = { P: [], B: [] };
  for (const [side, idx] of res.order) {
    const c = (side === 'P' ? res.p : res.b)[idx];
    const box = $(side === 'P' ? 'cardsP' : 'cardsB');
    box.insertAdjacentHTML('beforeend', cardHtml(c, idx === 2));
    const el = box.lastElementChild;
    if (ms) {
      await sleep(30);
      el.classList.add('dealt');
      await sleep(ms);
    }
    el.classList.add('dealt', 'open');
    shown[side].push(c);
    $(side === 'P' ? 'totalP' : 'totalB').textContent = handTotal(shown[side]);
  }
  if (ms) await sleep(ms / 2);

  // 精算
  const rule = S.settings.bankerRule;
  const s = settle(bets, res, rule);
  S.balance += s.returned;
  const mult = Object.fromEntries(s.lines.map((l) => [l.id, l.mult]));
  const hits = new Set(Object.keys(BET_DEFS).filter((id) => betMultiplier(id, res, rule) > 0));
  S.result = { bets, mult, hits };
  if (res.winner !== 'T') $(res.winner === 'P' ? 'handP' : 'handB').classList.add('won');
  const head = res.winner === 'T' ? `TIE（${res.pt} 対 ${res.bt}）` : `${res.winner === 'P' ? 'PLAYER' : 'BANKER'} の勝ち`;
  const sub = `PLAYER ${res.pt}（${res.p.length}枚）・BANKER ${res.bt}（${res.b.length}枚）` + (stake ? `　収支 <b class="${s.net > 0 ? 'plus' : s.net < 0 ? 'minus' : ''}">${s.net > 0 ? '+' : ''}${fmt(s.net)}</b>` : '');
  setResult(head, sub, res.winner);

  // 罫線・成績・精算の一覧
  S.road.push(roadEntry(res));
  S.stats.rounds++;
  S.stats.wagered += stake;
  S.stats.net += s.net;
  if (s.net > S.stats.best) S.stats.best = s.net;
  renderPayout(s);
  renderRoads();
  renderStats();

  if (stake) S.lastBets = bets;
  if (!S.settings.keepBets) { S.bets = {}; S.actions = []; }
  S.dealing = false;
  save();
  renderSpots();
  if (S.balance < CHIPS[0] && !total()) toast('残高が最低ベット（10,000ウォン）を下回りました。設定から残高を戻せます');
}
function setResult(main, sub, w = '') {
  const r = $('result');
  r.className = 'result ' + (w ? 'w' + w : '');
  r.querySelector('.result-main').textContent = main;
  r.querySelector('.result-sub').innerHTML = sub;
}
function renderPayout(s) {
  const ul = $('payout');
  if (!s.lines.length) { ul.innerHTML = '<li class="muted">ベットなし（見るだけ）</li>'; return; }
  const name = (id) => BET_DEFS[id].name;
  ul.innerHTML = s.lines
    .sort((a, b) => b.win - a.win)
    .map((l) => `<li class="${l.win > 0 ? 'plus' : l.win < 0 ? 'minus' : ''}"><span>${name(l.id)}</span><span class="muted">${fmt(l.stake)}${l.mult > 0 ? ` × ${l.mult}倍` : l.mult === 0 ? '（返金）' : ''}</span><b>${l.win > 0 ? '+' : ''}${fmt(l.win)}</b></li>`)
    .join('') + `<li class="sum"><span>合計</span><span></span><b class="${s.net > 0 ? 'plus' : s.net < 0 ? 'minus' : ''}">${s.net > 0 ? '+' : ''}${fmt(s.net)}</b></li>`;
}

// ---------------- 罫線 ----------------
const ROWS = 6;
/** 6段の表を描く。cells は placeGrid の結果。cls(item) でマスのクラス、inner(item) で中身 */
function fitCols(el, px, fallback) {
  const w = el.clientWidth - 6;
  const cols = w > 0 ? Math.max(8, Math.floor(w / px)) : fallback;
  el.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  el.style.setProperty('--cols', cols);
  return cols;
}
function gridHtml(cells, maxX, cols, cls, inner = () => '') {
  const lastX = Math.max(cols - 1, maxX + 1); // 右端に1列空けて、次の結果の場所を見せる
  const from = Math.max(0, lastX - cols + 1);
  let g = '';
  for (let x = from; x < from + cols; x++)
    for (let y = 0; y < ROWS; y++) {
      const v = cells.get(`${x},${y}`);
      g += `<span class="${v ? cls(v) : ''}" style="grid-column:${x - from + 1};grid-row:${y + 1}">${v ? inner(v) : ''}</span>`;
    }
  return g;
}
const sideName = (s) => (s === 'P' ? 'PLAYER' : s === 'B' ? 'BANKER' : 'TIE');
const DOT = { bigEye: 'ring', small: 'dot', cockroach: 'slash' };

function renderRoads() {
  // 珠盤路（ビーズ）：1ゲーム1マス、上から下・左から右
  const COLS = 12;
  const start = Math.max(0, Math.ceil((S.road.length - COLS * ROWS) / ROWS) * ROWS);
  const recent = S.road.slice(start);
  let html = '';
  for (let i = 0; i < COLS * ROWS; i++) {
    const col = Math.floor(i / ROWS), row = i % ROWS;
    const r = recent[col * ROWS + row];
    html += r
      ? `<span class="bd ${r.w}" style="grid-column:${col + 1};grid-row:${row + 1}">${r.w === 'B' ? '庄' : r.w === 'P' ? '闲' : '和'}${r.pp ? '<i class="pp"></i>' : ''}${r.bp ? '<i class="bpd"></i>' : ''}</span>`
      : `<span class="bd empty" style="grid-column:${col + 1};grid-row:${row + 1}"></span>`;
  }
  $('bead').innerHTML = html;
  const c = { P: 0, B: 0, T: 0, pp: 0, bp: 0 };
  for (const r of S.road) { c[r.w]++; if (r.pp) c.pp++; if (r.bp) c.bp++; }
  const n = S.road.length || 1;
  $('counts').innerHTML = `<span class="ct B">B ${c.B}<small>${Math.round((c.B / n) * 100)}%</small></span><span class="ct P">P ${c.P}<small>${Math.round((c.P / n) * 100)}%</small></span><span class="ct T">T ${c.T}<small>${Math.round((c.T / n) * 100)}%</small></span><span class="ct">Bペア ${c.bp}</span><span class="ct">Pペア ${c.pp}</span>`;
  $('shoeInfo').textContent = `${S.road.length}ゲーム目まで・残り ${shoe.remaining}枚`;

  // 大路（TIEは斜線、ペアは小さな点）
  const R = allRoads(S.road);
  const big = placeGrid(R.cols, ROWS);
  if (R.leadTies && !R.cols.length) big.cells.set('0,0', { w: 'T0', ties: R.leadTies });
  $('bigroad').innerHTML = gridHtml(big.cells, big.maxX, fitCols($('bigroad'), 12, 24), (v) => 'br ' + v.w,
    (v) => `${v.ties ? `<i class="tie">${v.ties > 1 ? v.ties : ''}</i>` : ''}${v.bp ? '<i class="bpd"></i>' : ''}${v.pp ? '<i class="pp"></i>' : ''}`);
  // 下三路
  const draw = (id, seq, cols, kind) => {
    const g = placeGrid(colorColumns(seq), ROWS);
    $(id).innerHTML = gridHtml(g.cells, g.maxX, fitCols($(id), 8, cols), (v) => `dr ${kind} ${v.w}`);
  };
  draw('bigEye', R.bigEye, 40, 'ring');
  draw('smallRoad', R.small, 20, 'dot');
  draw('cockroach', R.cockroach, 20, 'slash');

  // 問路：次が BANKER / PLAYER なら下三路に何色が付くか
  const icon = (kind, col) => (col ? `<i class="dr ${kind} ${col}" title="${col === 'R' ? '赤' : '青'}"></i>` : '<i class="dr none" title="まだ書き始めていない">–</i>');
  $('ask').innerHTML = ['B', 'P'].map((side) => {
    const a = askRoad(S.road, side);
    return `<div class="ask-row ${side}"><b>${side === 'B' ? '庄問路' : '闲問路'}</b><span class="muted">次が${sideName(side)}なら</span>${icon('ring', a.bigEye)}${icon('dot', a.small)}${icon('slash', a.cockroach)}</div>`;
  }).join('');
  renderAdvice();
}

// ---------------- アドバイス ----------------
const pct = (x, d = 1) => (x * 100).toFixed(d) + '%';
const evTxt = (x) => `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;
// 期待値がプラスになる理由が「パンフレットの配当の読み取り」や「配当の設定」によるもの
const CAVEAT = {
  BN4: '⚠ パンフレットの配当（50 to 1）の読み取りが違う可能性あり',
  BN5: '⚠ パンフレットの配当（30 to 1）の読み取りが違う可能性あり',
  B: '⚠ 設定「BANKER勝ちは常に1倍」のとき。実際の台では手数料などがあることが多い',
};
function renderAdvice() {
  const rule = S.settings.bankerRule;
  const fresh = shoe.needsShuffle();
  // 次のゲームが新しいシューになるときは、満杯のシューで計算（参考）
  const counts = fresh ? fullShoeCounts(8) : rankCounts(shoe.cards, shoe.pos);
  const o = nextHandOdds(counts, rule);
  if (!o) { $('advice').innerHTML = '<p class="muted small">残りのカードが少ないため計算できません。</p>'; return; }
  $('adviceInfo').textContent = fresh ? '次は新しいシュー' : `残り${o.n}枚で計算`;

  const main = [['B', o.B], ['P', o.P], ['T', o.T]].sort((x, y) => y[1] - x[1]);
  const top = main[0][0];
  const noTie = o.B + o.P;
  const base = (id) => (id === 'B' ? HOUSE_EDGE.banker[rule] : HOUSE_EDGE.bets[id].ev) / 100;

  // 期待値の高い順（プラス＝有利）
  const ranked = Object.keys(o.ev).map((id) => ({ id, ev: o.ev[id], hit: o.hit[id], diff: o.ev[id] - base(id) })).sort((x, y) => y.ev - x.ev);
  const good = ranked.filter((r) => r.ev > 0);
  const best = good.length ? good : ranked.slice(0, 3);
  // このシューで普段より有利になっているサイドベット（期待値が1%以上上がったもの）
  const up = ranked.filter((r) => !['P', 'B'].includes(r.id) && r.diff > 0.01 && r.ev <= 0).sort((x, y) => y.diff - x.diff).slice(0, 3);

  const pat = readPattern(S.road);
  const followProb = pat.follow ? (pat.follow === 'B' ? o.B : o.P) : null;

  $('advice').innerHTML = `
    <div class="prob3">
      ${['B', 'P', 'T'].map((k) => `<div class="pb ${k}${k === top ? ' best' : ''}"><small>${sideName(k)}</small><b>${pct(o[k])}</b></div>`).join('')}
    </div>
    <div class="bar"><span class="B" style="width:${o.B * 100}%"></span><span class="P" style="width:${o.P * 100}%"></span><span class="T" style="width:${o.T * 100}%"></span></div>
    <p class="adv-main">いちばん来やすいのは <b class="c${top}">${sideName(top)}</b>（TIEを除くと BANKER ${pct(o.B / noTie)}・PLAYER ${pct(o.P / noTie)}）</p>
    <div class="adv-list">
      <div class="adv-h">${good.length ? '期待値がプラス（有利）のベット' : '有利なベットはありません。損が小さい順'}</div>
      ${best.slice(0, 4).map((r) => `<div class="adv-row"><span>${BET_DEFS[r.id].name}${CAVEAT[r.id] ? `<small class="cav">${CAVEAT[r.id]}</small>` : ''}</span><span class="muted">当たる ${pct(r.hit)}</span><b class="${r.ev > 0 ? 'plus' : 'minus'}">${evTxt(r.ev)}</b></div>`).join('')}
      ${up.length ? `<div class="adv-h">このシューでいつもより当たりやすいサイドベット</div>${up.map((r) => `<div class="adv-row"><span>${BET_DEFS[r.id].name}</span><span class="muted">当たる ${pct(r.hit)}</span><b class="minus">${evTxt(r.ev)}<small>（普段 ${evTxt(base(r.id))}）</small></b></div>`).join('')}` : ''}
      <div class="adv-h">ペアの確率</div>
      <div class="adv-row"><span>BANKER PAIR / PLAYER PAIR</span><span></span><b>${pct(o.hit.BP, 2)}</b></div>
    </div>
    <div class="flow">
      <div class="adv-h">流れ（大路）の読み</div>
      <p class="flow-kind"><b>${pat.label}</b></p>
      <p class="small">${pat.desc}</p>
      ${pat.follow ? `<p class="small">流れ派の読み：<b class="c${pat.follow}">${sideName(pat.follow)}</b>（ただし計算上の確率は ${pct(followProb)} のまま）</p>` : ''}
      <p class="small muted">※ 罫線の流れは、次のゲームの確率を変えません。上の％は残りのカードから計算した本当の確率です。流れで選んでも当たる確率は変わりません。</p>
    </div>`;
}

function renderStats() {
  const st = S.stats;
  $('stats').innerHTML = `
    <div><small>ゲーム数</small><b>${fmt(st.rounds)}</b></div>
    <div><small>賭けた合計</small><b>${fmt(st.wagered)}</b></div>
    <div><small>収支</small><b class="${st.net > 0 ? 'plus' : st.net < 0 ? 'minus' : ''}">${st.net > 0 ? '+' : ''}${fmt(st.net)}</b></div>
    <div><small>1ゲームの最大の勝ち</small><b>${st.best > 0 ? '+' + fmt(st.best) : '—'}</b></div>`;
}

// ---------------- ルール画面 ----------------
function renderRules() {
  const he = HOUSE_EDGE;
  const row = (id, name, cond, odds) => {
    const d = id === 'B' ? { ev: he.banker[S.settings.bankerRule], hit: he.bets.B.hit } : he.bets[id];
    const warn = d.ev > 0;
    return `<tr class="${warn ? 'warn' : ''}"><th>${name}</th><td>${cond}</td><td class="num">${odds}</td><td class="num">${d.hit}%</td><td class="num ${d.ev > 0 ? 'plus' : 'minus'}">${d.ev > 0 ? '+' : ''}${d.ev}%${warn ? ' ⚠' : ''}</td></tr>`;
  };
  const ids = ['P', 'B', 'T', 'T03', 'T46', 'T79', 'PP', 'BP', 'PLUS', 'S7', 'B7', 'S6', 'B6', 'L6', 'DT', 'P3', 'B3'];
  const bankerOdds = { even: '1倍', half6: '1倍（6は0.5倍）', comm5: '0.95倍' }[S.settings.bankerRule];
  const rows = ids.map((id) => row(id, BET_DEFS[id].name, COND[id], id === 'B' ? bankerOdds : LABEL[id][1].replace(/<br>/g, '・')));
  for (const side of ['P', 'B']) for (const [n, o] of Object.entries(NUMBER_ODDS)) rows.push(row(`${side}N${n}`, `${side === 'P' ? 'PLAYER' : 'BANKER'} WINS ON ${n}`, `${side === 'P' ? 'PLAYER' : 'BANKER'}が合計${n}で勝ち`, `${o}倍`));
  $('rulesBody').innerHTML = `
    <h3>ゲームの流れ</h3>
    <ol>
      <li>PLAYER・BANKER・サイドベットのエリアにチップを置きます。</li>
      <li>PLAYERとBANKERに2枚ずつカードが配られます。合計の一の位が9に近い方が勝ちです（10・J・Q・Kは0、Aは1）。</li>
      <li>最初の2枚の合計によっては、下のルールで3枚目を引きます。</li>
      <li>当たったエリアには、そのエリアの配当（n倍＝賭け金のn倍の利益＋賭け金）が支払われます。</li>
    </ol>
    <h3>3枚目のルール</h3>
    <ul class="small">
      <li>どちらかが最初の2枚で8か9（ナチュラル）なら、両方とも引かない。</li>
      <li>PLAYER：合計0〜5なら引く、6・7なら引かない。</li>
      <li>BANKER（PLAYERが引かなかったとき）：0〜5なら引く。</li>
      <li>BANKER（PLAYERが引いたとき、PLAYERの3枚目の値で決まる）：0〜2は必ず引く／3は8以外なら引く／4は2〜7なら引く／5は4〜7なら引く／6は6・7なら引く／7は引かない。</li>
    </ul>
    <h3>配当と期待値</h3>
    <p class="small muted">「勝つ確率」と「期待値」は、8デッキで ${he.rounds.toLocaleString()} ゲームをシミュレーションした値です。期待値は賭け金100あたりの平均の損益で、マイナスが大きいほど不利なベットです。</p>
    <div class="tbl-wrap"><table class="rules"><thead><tr><th>ベット</th><th>勝つ条件</th><th>配当</th><th>勝つ確率</th><th>期待値</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
    <p class="small"><b>⚠ について</b>：パンフレットの写真から読み取った配当のままだと、期待値がプラス（プレイヤー有利）になるベットです。BANKER勝ちの1倍は設定で変えられます。「BANKER WINS ON 4・5」は写真の文字が小さいため、読み取りが違っている可能性があります。</p>`;
}

// ---------------- 設定 ----------------
function renderSettings() {
  $('bankerRule').innerHTML = Object.entries(BANKER_RULES).map(([k, v]) => `<label class="radio"><input type="radio" name="bankerRule" value="${k}" ${S.settings.bankerRule === k ? 'checked' : ''}> ${v.label}<small>期待値 ${HOUSE_EDGE.banker[k] > 0 ? '+' : ''}${HOUSE_EDGE.banker[k]}%</small></label>`).join('');
  $('speed').innerHTML = Object.entries(SPEED).map(([k, v]) => `<label class="radio inline"><input type="radio" name="speed" value="${k}" ${S.settings.speed === k ? 'checked' : ''}> ${v.label}</label>`).join('');
  $('preDeal').innerHTML = PRE_DEAL.map((n) => `<label class="radio inline"><input type="radio" name="preDeal" value="${n}" ${S.settings.preDeal === n ? 'checked' : ''}> ${n ? n + 'ゲーム' : '進めない'}</label>`).join('');
  $('keepBets').checked = S.settings.keepBets;
  $('refillAsk').hidden = true;
  $('refillBtn').hidden = false;
}
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.name === 'bankerRule') { S.settings.bankerRule = t.value; refreshBankerLabel(); renderAdvice(); save(); }
  else if (t.name === 'preDeal') { S.settings.preDeal = +t.value; save(); toast('次の新しいシューから反映されます'); }
  else if (t.name === 'speed') { S.settings.speed = t.value; save(); }
  else if (t.id === 'keepBets') { S.settings.keepBets = t.checked; save(); }
});

// ---------------- チップ ----------------
function buildChips() {
  $('chips').innerHTML = CHIPS.map((v, i) => `<button type="button" class="chip k${i}" data-v="${v}" role="radio" aria-checked="${v === S.chip}" title="${fmt(v)}ウォン（${i + 1}）">${short(v)}</button>`).join('');
  $('chips').onclick = (e) => {
    const b = e.target.closest('.chip');
    if (b) selectChip(+b.dataset.v);
  };
}
function selectChip(v) {
  S.chip = v;
  document.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-checked', String(+b.dataset.v === v)));
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------------- イベント ----------------
const table = $('table');
let pressTimer = null, suppressClick = false;
table.addEventListener('click', (e) => {
  const sp = e.target.closest('.spot');
  if (!sp) return;
  if (suppressClick) { suppressClick = false; return; }
  place(sp.dataset.bet);
});
table.addEventListener('contextmenu', (e) => {
  const sp = e.target.closest('.spot');
  if (!sp) return;
  e.preventDefault();
  removeSpot(sp.dataset.bet);
});
table.addEventListener('pointerdown', (e) => {
  const sp = e.target.closest('.spot');
  if (!sp || e.pointerType === 'mouse') return;
  pressTimer = setTimeout(() => { suppressClick = true; removeSpot(sp.dataset.bet); }, 550); // 長押しで戻す
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) table.addEventListener(ev, () => clearTimeout(pressTimer));
table.addEventListener('keydown', (e) => {
  const sp = e.target.closest('.spot');
  if (sp && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); place(sp.dataset.bet); }
});

$('undoBtn').onclick = undo;
$('clearBtn').onclick = clearBets;
$('rebetBtn').onclick = rebet;
$('doubleBtn').onclick = double;
$('dealBtn').onclick = deal;
$('rulesBtn').onclick = () => { renderRules(); $('rulesDlg').showModal(); };
$('settingsBtn').onclick = () => { renderSettings(); $('settingsDlg').showModal(); };
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));
$('refillBtn').onclick = () => { $('refillAsk').hidden = false; $('refillBtn').hidden = true; };
$('refillNo').onclick = () => { $('refillAsk').hidden = true; $('refillBtn').hidden = false; };
$('refillYes').onclick = () => {
  S.balance = START;
  S.stats = defaults().stats;
  S.bets = {}; S.actions = []; S.lastBets = null; S.result = null;
  startShoe();
  save();
  renderSettings(); renderSpots(); renderRoads(); renderStats();
  $('payout').innerHTML = '<li class="muted">まだゲームをしていません</li>';
  toast('残高を 1,000,000ウォンに戻しました');
};

// 画面の向き・大きさが変わったら罫線の列数を合わせ直す
let resizeTimer = null;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(renderRoads, 150); });

window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  // エリアにフォーカスがあるときの Enter / Space は「チップを置く」（エリア側で処理）
  if (e.target.closest('.spot') && (k === ' ' || k === 'enter')) return;
  if (k === ' ' || k === 'enter') { e.preventDefault(); deal(); }
  else if (k === 'z') undo();
  else if (k === 'r') rebet();
  else if (/^[1-5]$/.test(k)) selectChip(CHIPS[+k - 1]);
});

// ---------------- 起動 ----------------
if (!PRE_DEAL.includes(S.settings.preDeal)) S.settings.preDeal = 20;
if (!restoreShoe()) startShoe();
save();
buildTable();
buildChips();
renderSpots();
renderRoads();
renderStats();
window.__bac = { S, get shoe() { return shoe; }, set shoe(v) { shoe = v; }, deal, place, startShoe, renderRoads }; // テスト用
