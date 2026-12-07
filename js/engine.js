// バカラのエンジン：山札・配札（3枚目ルール）・ベットの精算
// UI から独立しているので Node でもそのままテスト・シミュレーションできる。

export const SUITS = ['♠', '♥', '♦', '♣'];
export const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const cardValue = (c) => (c.rank >= 10 ? 0 : c.rank);
export const handTotal = (cards) => cards.reduce((s, c) => s + cardValue(c), 0) % 10;

/** 8デッキの山札。カットカードより後ろに来たら、次のゲームの前にシャッフルする */
export class Shoe {
  constructor(decks = 8, rng = Math.random) {
    this.decks = decks;
    this.rng = rng;
    this.shuffle();
  }
  shuffle() {
    const cards = [];
    for (let d = 0; d < this.decks; d++)
      for (let s = 0; s < 4; s++)
        for (let r = 1; r <= 13; r++) cards.push({ rank: r, suit: s });
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    this.cards = cards;
    this.pos = 0;
    this.cut = cards.length - (60 + Math.floor(this.rng() * 30)); // 残り60〜89枚でシャッフル
    this.shuffled = true;
  }
  get remaining() { return this.cards.length - this.pos; }
  needsShuffle() { return this.pos >= this.cut; }
  draw() { return this.cards[this.pos++]; }
}

/**
 * 1ゲーム配る（標準の3枚目ルール）。
 * order は配られた順番（P1, B1, P2, B2, [P3], [B3]）で、演出に使う。
 */
export function dealRound(shoe) {
  if (shoe.needsShuffle()) shoe.shuffle();
  else shoe.shuffled = false;
  const p = [shoe.draw()], b = [shoe.draw()];
  p.push(shoe.draw());
  b.push(shoe.draw());
  const order = [['P', 0], ['B', 0], ['P', 1], ['B', 1]];
  let pt = handTotal(p), bt = handTotal(b);
  const natural = pt >= 8 || bt >= 8;
  let p3 = null;
  if (!natural) {
    if (pt <= 5) {
      p3 = shoe.draw();
      p.push(p3);
      order.push(['P', 2]);
    }
    if (bankerDraws(bt, p3 ? cardValue(p3) : null)) {
      b.push(shoe.draw());
      order.push(['B', 2]);
    }
  }
  pt = handTotal(p);
  bt = handTotal(b);
  return { p, b, pt, bt, winner: pt > bt ? 'P' : bt > pt ? 'B' : 'T', natural, order, shuffled: shoe.shuffled };
}

/** バンカーの3枚目ルール。p3 はプレイヤーの3枚目の値（引いていなければ null） */
export function bankerDraws(bt, p3) {
  if (p3 === null) return bt <= 5;
  if (bt <= 2) return true;
  if (bt === 3) return p3 !== 8;
  if (bt === 4) return p3 >= 2 && p3 <= 7;
  if (bt === 5) return p3 >= 4 && p3 <= 7;
  if (bt === 6) return p3 === 6 || p3 === 7;
  return false;
}

// ---------------------------------------------------------------------
// ベットの種類と配当（パンフレット記載の値。「n倍」= n to 1、勝つと賭け金＋賭け金×n が戻る）
// ---------------------------------------------------------------------
export const NUMBER_ODDS = { 1: 150, 2: 80, 3: 50, 4: 50, 5: 30, 6: 11, 8: 6, 9: 5 };

export const BET_DEFS = (() => {
  const d = {
    P: { name: 'PLAYER', short: 'P', odds: '1倍', group: 'main' },
    B: { name: 'BANKER', short: 'B', odds: '1倍', group: 'main' },
    T: { name: 'TIE', short: 'TIE', odds: '8倍', group: 'tie' },
    T03: { name: 'TIE 0〜3', odds: '40倍', group: 'tie' },
    T46: { name: 'TIE 4〜6', odds: '20倍', group: 'tie' },
    T79: { name: 'TIE 7〜9', odds: '17倍', group: 'tie' },
    PP: { name: 'PLAYER PAIR', odds: '11倍', group: 'pair' },
    BP: { name: 'BANKER PAIR', odds: '11倍', group: 'pair' },
    PLUS: { name: 'PAIR PLUS', odds: '4・20・100倍', group: 'pair' },
    S7: { name: 'SMALL 7', odds: '15倍', group: 'seven' },
    B7: { name: 'BIG 7', odds: '30倍', group: 'seven' },
    S6: { name: 'SMALL 6', odds: '22倍', group: 'six' },
    B6: { name: 'BIG 6', odds: '50倍', group: 'six' },
    L6: { name: 'LUCKY 6', odds: '12・20倍', group: 'six' },
    DT: { name: 'DRAGON TIGER', odds: '30・40・100倍', group: 'seven' },
    P3: { name: 'PLAYER 3 CARDS WIN', odds: '4倍', group: 'cards' },
    B3: { name: 'BANKER 3 CARDS WIN', odds: '5倍', group: 'cards' },
  };
  for (const [n, o] of Object.entries(NUMBER_ODDS)) {
    d['PN' + n] = { name: `PLAYER ${n} で勝ち`, odds: `${o}倍`, group: 'pnum' };
    d['BN' + n] = { name: `BANKER ${n} で勝ち`, odds: `${o}倍`, group: 'bnum' };
  }
  return d;
})();

export const BANKER_RULES = {
  even: { label: 'パンフレット通り（BANKER勝ちは常に1倍）' },
  half6: { label: 'BANKERが「6」で勝ったときは半額（0.5倍）' },
  comm5: { label: 'BANKER勝ちから5%の手数料（0.95倍）' },
};

const isPair = (cards) => cards[0].rank === cards[1].rank;

/**
 * ベットごとの「倍率」を返す。
 *   n > 0 : 勝ち（賭け金 × n の利益）
 *   0     : 引き分けで返金（PLAYER/BANKER がタイのとき）
 *   -1    : 負け
 */
export function betMultiplier(id, res, bankerRule = 'even') {
  const { p, b, pt, bt, winner } = res;
  const pc = p.length, bc = b.length;
  switch (id) {
    case 'P': return winner === 'P' ? 1 : winner === 'T' ? 0 : -1;
    case 'B':
      if (winner === 'T') return 0;
      if (winner !== 'B') return -1;
      if (bankerRule === 'half6' && bt === 6) return 0.5;
      if (bankerRule === 'comm5') return 0.95;
      return 1;
    case 'T': return winner === 'T' ? 8 : -1;
    case 'T03': return winner === 'T' && pt <= 3 ? 40 : -1;
    case 'T46': return winner === 'T' && pt >= 4 && pt <= 6 ? 20 : -1;
    case 'T79': return winner === 'T' && pt >= 7 ? 17 : -1;
    case 'PP': return isPair(p) ? 11 : -1;
    case 'BP': return isPair(b) ? 11 : -1;
    case 'PLUS': {
      const a = isPair(p), c = isPair(b);
      if (a && c) return p[0].rank === b[0].rank ? 100 : 20;
      return a || c ? 4 : -1;
    }
    case 'S7': return winner === 'P' && pt === 7 && pc === 2 ? 15 : -1;
    case 'B7': return winner === 'P' && pt === 7 && pc === 3 ? 30 : -1;
    case 'S6': return winner === 'B' && bt === 6 && bc === 2 ? 22 : -1;
    case 'B6': return winner === 'B' && bt === 6 && bc === 3 ? 50 : -1;
    case 'L6': return winner === 'B' && bt === 6 ? (bc === 2 ? 12 : 20) : -1;
    case 'DT': {
      if (!(winner === 'P' && pt === 7 && bt === 6)) return -1;
      return { 4: 30, 5: 40, 6: 100 }[pc + bc];
    }
    case 'P3': return winner === 'P' && pc === 3 ? 4 : -1;
    case 'B3': return winner === 'B' && bc === 3 ? 5 : -1;
    default: {
      const m = id.match(/^([PB])N(\d)$/);
      if (m) {
        const side = m[1], n = +m[2];
        const total = side === 'P' ? pt : bt;
        return winner === side && total === n ? NUMBER_ODDS[n] : -1;
      }
      throw new Error('unknown bet ' + id);
    }
  }
}

/** ベット一式を精算する。bets: { id: 賭け金 } → { lines: [...], net, returned } */
export function settle(bets, res, bankerRule = 'even') {
  const lines = [];
  let net = 0, returned = 0;
  for (const [id, stake] of Object.entries(bets)) {
    if (!stake) continue;
    const m = betMultiplier(id, res, bankerRule);
    const win = m > 0 ? Math.floor(stake * m) : m === 0 ? 0 : -stake;
    const back = m >= 0 ? stake + Math.max(0, win) : 0;
    net += win;
    returned += back;
    lines.push({ id, stake, mult: m, win, back });
  }
  return { lines, net, returned };
}

/** ベットの結果を説明する短い文（「BANKERが6（2枚）で勝ち → 12倍」など） */
export function describe(res) {
  const side = { P: 'PLAYER', B: 'BANKER', T: 'TIE' }[res.winner];
  if (res.winner === 'T') return `TIE（${res.pt} 対 ${res.bt}）`;
  const t = res.winner === 'P' ? res.pt : res.bt;
  const n = res.winner === 'P' ? res.p.length : res.b.length;
  return `${side} の勝ち（${res.pt} 対 ${res.bt}・勝った側は${n}枚）`;
}
