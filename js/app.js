// 画面の制御：ベット・配札演出・精算・罫線・設定
import { Shoe, dealRound, settle, betMultiplier, handTotal, NUMBER_ODDS, RANK_LABEL, SUITS, BANKER_RULES, BET_DEFS } from './engine.js?v=202612071240';
import { HOUSE_EDGE } from './house-edge.js?v=202612071240';

const $ = (id) => document.getElementById(id);
const KEY = 'baccarat-sim-v1';
const START = 100000;
const CHIPS = [100, 500, 1000, 5000, 10000];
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
const defaults = () => ({ balance: START, settings: { bankerRule: 'even', speed: 'normal', keepBets: false }, stats: { rounds: 0, wagered: 0, net: 0, best: 0 } });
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
  chip: 1000,
  dealing: false,
  result: null, // 直前のゲームの結果表示（次の操作で消える）
  road: [],
};
let shoe = new Shoe(8);
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ balance: S.balance, settings: S.settings, stats: S.stats })); } catch { /* 保存できない環境でも遊べる */ }
}

const fmt = (v) => Math.round(v).toLocaleString('ja-JP');
const short = (v) => (v >= 1e6 ? +(v / 1e6).toFixed(1) + 'M' : v >= 1000 ? +(v / 1000).toFixed(1) + 'K' : String(v));
const total = () => Object.values(S.bets).reduce((a, b) => a + b, 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------- テーブルの描画 ----------------
function buildTable() {
  for (const box of document.querySelectorAll('.nums')) {
    const side = box.dataset.side;
    box.innerHTML = Object.entries(NUMBER_ODDS).map(([n, o]) => `<div class="spot num" data-bet="${side}N${n}"><b class="n">${n}</b><span class="odds">${o}倍</span></div>`).join('');
  }
  for (const el of document.querySelectorAll('.spot')) {
    const id = el.dataset.bet;
    if (!el.classList.contains('num')) {
      const [name, odds] = LABEL[id];
      el.innerHTML = `<span class="name">${name}</span><span class="odds">${odds}</span>`;
    }
    el.insertAdjacentHTML('beforeend', '<span class="stack" hidden></span>');
    el.title = `${BET_DEFS[id].name}：${COND[id] || (id[1] === 'N' ? `${id[0] === 'P' ? 'PLAYER' : 'BANKER'}が合計${id.slice(2)}で勝ち` : '')}`;
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
  }
  refreshBankerLabel();
}
function refreshBankerLabel() {
  const odds = { even: '1倍', half6: '1倍（6で勝つと0.5倍）', comm5: '0.95倍（手数料5%）' }[S.settings.bankerRule];
  document.querySelector('.spot[data-bet="B"] .odds').textContent = odds;
}

function chipClass(v) {
  let c = CHIPS[0];
  for (const x of CHIPS) if (v >= x) c = x;
  return 'c' + c;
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

  const res = dealRound(shoe);
  if (res.shuffled && S.road.length) {
    S.road = [];
    toast('カードをシャッフルしました（新しいシュー）');
  }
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
  S.road.push({ w: res.winner, pt: res.pt, bt: res.bt, pp: res.p[0].rank === res.p[1].rank, bp: res.b[0].rank === res.b[1].rank });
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
  if (S.balance < CHIPS[0] && !total()) toast('残高がなくなりました。設定から残高を戻せます');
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
function renderRoads() {
  const COLS = 12, ROWS = 6;
  // 列（6個ずつ）がずれないように、表示しきれない古い分は6の倍数単位で捨てる
  const start = Math.max(0, Math.ceil((S.road.length - COLS * ROWS) / ROWS) * ROWS);
  const recent = S.road.slice(start);
  let html = '';
  for (let i = 0; i < COLS * ROWS; i++) {
    const col = Math.floor(i / ROWS), row = i % ROWS;
    const r = recent[col * ROWS + row];
    html += r
      ? `<span class="bd ${r.w}" style="grid-column:${col + 1};grid-row:${row + 1}">${r.w === 'T' ? r.pt : r.w === 'P' ? r.pt : r.bt}${r.pp ? '<i class="pp"></i>' : ''}${r.bp ? '<i class="bpd"></i>' : ''}</span>`
      : `<span class="bd empty" style="grid-column:${col + 1};grid-row:${row + 1}"></span>`;
  }
  $('bead').innerHTML = html;
  const c = { P: 0, B: 0, T: 0, pp: 0, bp: 0 };
  for (const r of S.road) { c[r.w]++; if (r.pp) c.pp++; if (r.bp) c.bp++; }
  const n = S.road.length || 1;
  $('counts').innerHTML = `<span class="ct P">P ${c.P}<small>${Math.round((c.P / n) * 100)}%</small></span><span class="ct B">B ${c.B}<small>${Math.round((c.B / n) * 100)}%</small></span><span class="ct T">T ${c.T}<small>${Math.round((c.T / n) * 100)}%</small></span><span class="ct">Pペア ${c.pp}</span><span class="ct">Bペア ${c.bp}</span>`;
  $('shoeInfo').textContent = `このシュー ${S.road.length}ゲーム・残り ${shoe.remaining}枚`;

  // 大路：同じ側の連続を縦に並べ、6段を超えたら右へ曲げる（ドラゴンテール）
  const cells = new Map();
  let col = -1, row = 0, startCol = -1, prev = null, last = null, pendingTies = 0;
  for (const r of S.road) {
    if (r.w === 'T') {
      if (last) last.ties++;
      else pendingTies++;
      continue;
    }
    if (r.w !== prev) {
      startCol++;
      while (cells.has(`${startCol},0`)) startCol++;
      col = startCol; row = 0;
    } else if (row + 1 < ROWS && !cells.has(`${col},${row + 1}`)) row++;
    else col++;
    last = { w: r.w, ties: pendingTies, pp: r.pp, bp: r.bp };
    pendingTies = 0;
    cells.set(`${col},${row}`, last);
    prev = r.w;
  }
  const maxCol = Math.max(19, ...[...cells.keys()].map((k) => +k.split(',')[0]));
  const from = Math.max(0, maxCol - 19);
  let g = '';
  for (let x = from; x <= maxCol; x++) {
    for (let y = 0; y < ROWS; y++) {
      const v = cells.get(`${x},${y}`);
      g += `<span class="br ${v ? v.w : ''}" style="grid-column:${x - from + 1};grid-row:${y + 1}">${v && v.ties ? `<i class="tie">${v.ties > 1 ? v.ties : ''}</i>` : ''}</span>`;
    }
  }
  $('bigroad').innerHTML = g;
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
  $('keepBets').checked = S.settings.keepBets;
  $('refillAsk').hidden = true;
  $('refillBtn').hidden = false;
}
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.name === 'bankerRule') { S.settings.bankerRule = t.value; refreshBankerLabel(); save(); }
  else if (t.name === 'speed') { S.settings.speed = t.value; save(); }
  else if (t.id === 'keepBets') { S.settings.keepBets = t.checked; save(); }
});

// ---------------- チップ ----------------
function buildChips() {
  $('chips').innerHTML = CHIPS.map((v, i) => `<button type="button" class="chip c${v}" data-v="${v}" role="radio" aria-checked="${v === S.chip}" title="${fmt(v)}（${i + 1}）">${short(v)}</button>`).join('');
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
  S.road = [];
  S.bets = {}; S.actions = []; S.lastBets = null; S.result = null;
  shoe = new Shoe(8);
  save();
  renderSettings(); renderSpots(); renderRoads(); renderStats();
  $('payout').innerHTML = '<li class="muted">まだゲームをしていません</li>';
  toast('残高を 100,000 に戻しました');
};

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
buildTable();
buildChips();
renderSpots();
renderRoads();
renderStats();
window.__bac = { S, get shoe() { return shoe; }, set shoe(v) { shoe = v; }, deal, place }; // テスト用
