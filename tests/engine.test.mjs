// エンジンのテスト： node tests/engine.test.mjs
import assert from 'node:assert/strict';
import { Shoe, dealRound, bankerDraws, betMultiplier, settle, handTotal, BET_DEFS } from '../js/engine.js';
import { bigRoadColumns, placeGrid, derivedRoad, allRoads, askRoad, readPattern } from '../js/roads.js';
import { nextHandOdds, fullShoeCounts, rankCounts } from '../js/odds.js';
import { HOUSE_EDGE } from '../js/house-edge.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('✓', name); };

// 指定したカードの順番で配る山札（P1, B1, P2, B2, P3, B3 の順）
function rigged(ranks) {
  const s = new Shoe(1, () => 0.5);
  s.cards = ranks.concat([10, 10, 10]).map((r, i) => ({ rank: r, suit: i % 4 })); // 足りないときは0のカードを補う
  s.pos = 0;
  s.cut = 9999;
  return s;
}
const deal = (...ranks) => dealRound(rigged(ranks));
const M = (id, res, rule) => betMultiplier(id, res, rule);

test('山札は8デッキ416枚', () => {
  const s = new Shoe(8);
  assert.equal(s.cards.length, 416);
  assert.ok(s.cut >= 416 - 89 && s.cut <= 416 - 60);
});

test('合計は下1桁（10・J・Q・K は0）', () => {
  assert.equal(handTotal([{ rank: 7 }, { rank: 8 }]), 5);
  assert.equal(handTotal([{ rank: 13 }, { rank: 9 }]), 9);
  assert.equal(handTotal([{ rank: 10 }, { rank: 12 }]), 0);
});

test('ナチュラル（8・9）なら3枚目を引かない', () => {
  const r = deal(4, 3, 4, 3, 9, 9); // P=8, B=6
  assert.equal(r.p.length, 2);
  assert.equal(r.b.length, 2);
  assert.equal(r.winner, 'P');
});

test('プレイヤーは0〜5で引き、6・7で止まる', () => {
  assert.equal(deal(2, 10, 3, 10, 1, 1).p.length, 3); // P=5
  assert.equal(deal(3, 10, 3, 10, 1, 1).p.length, 2); // P=6
});

test('プレイヤーが止まったら、バンカーは0〜5で引く', () => {
  const r = deal(3, 2, 3, 3, 4); // P=6 停止、B=5 → 引く
  assert.equal(r.b.length, 3);
  const r2 = deal(3, 3, 3, 3); // P=6、B=6 → 引かない
  assert.equal(r2.b.length, 2);
});

test('バンカーの3枚目ルール（表どおり）', () => {
  // [バンカー合計, プレイヤー3枚目, 引くか]
  const table = [[2, 8, true], [3, 8, false], [3, 9, true], [4, 1, false], [4, 2, true], [4, 7, true], [4, 8, false],
    [5, 3, false], [5, 4, true], [5, 7, true], [6, 5, false], [6, 6, true], [6, 7, true], [6, 8, false], [7, 6, false]];
  for (const [bt, p3, ok] of table) assert.equal(bankerDraws(bt, p3), ok, `B=${bt}, P3=${p3}`);
});

test('PLAYER / BANKER は1倍、タイは返金', () => {
  const pw = deal(10, 10, 9, 7); // P=9, B=7
  assert.equal(M('P', pw), 1); assert.equal(M('B', pw), -1);
  const tie = deal(10, 10, 8, 8);
  assert.equal(M('P', tie), 0); assert.equal(M('B', tie), 0);
});

test('BANKERの配当ルール3種', () => {
  const b6 = deal(3, 3, 3, 3); // P=6, B=6 → タイ。別の例：
  void b6;
  const bw6 = deal(10, 3, 5, 3, 10); // P=5 → 3枚目10 で P=5、B=6 は p3=0 → 引かない → B=6で勝ち
  assert.equal(bw6.winner, 'B'); assert.equal(bw6.bt, 6);
  assert.equal(M('B', bw6, 'even'), 1);
  assert.equal(M('B', bw6, 'half6'), 0.5);
  assert.equal(M('B', bw6, 'comm5'), 0.95);
});

test('TIE と TIE MAX（0〜3 / 4〜6 / 7〜9）', () => {
  const t2 = deal(10, 10, 2, 2, 10, 10); // 2対2 → 両方3枚目10 → 2対2
  assert.equal(t2.winner, 'T'); assert.equal(t2.pt, 2);
  assert.equal(M('T', t2), 8); assert.equal(M('T03', t2), 40); assert.equal(M('T46', t2), -1);
  const t6 = deal(3, 3, 3, 3);
  assert.equal(M('T46', t6), 20); assert.equal(M('T79', t6), -1);
  const t8 = deal(4, 4, 4, 4);
  assert.equal(M('T79', t8), 17);
});

test('PLAYER PAIR / BANKER PAIR は最初の2枚が同じ数字・絵柄', () => {
  const r = deal(12, 5, 12, 6); // P: Q,Q / B: 5,6
  assert.equal(M('PP', r), 11); assert.equal(M('BP', r), -1);
  const r2 = deal(12, 5, 13, 6); // Q と K は別の絵柄 → ペアではない
  assert.equal(M('PP', r2), -1);
});

test('PAIR PLUS：シングル4倍・ダブル20倍・ツインズ100倍', () => {
  assert.equal(M('PLUS', deal(4, 9, 4, 10)), 4);   // P だけペア
  assert.equal(M('PLUS', deal(4, 9, 4, 9)), 20);   // 両方ペア（4と9）
  assert.equal(M('PLUS', deal(4, 4, 4, 4)), 100);  // 両方とも4のペア
  assert.equal(M('PLUS', deal(4, 9, 5, 10)), -1);
});

test('SMALL 7（2枚）15倍 / BIG 7（3枚）30倍', () => {
  const s7 = deal(3, 10, 4, 6); // P=7(2枚) vs B=6
  assert.equal(s7.winner, 'P');
  assert.equal(M('S7', s7), 15); assert.equal(M('B7', s7), -1);
  const b7 = deal(1, 10, 1, 10, 5, 10); // P: 1+1+5=7（3枚）, B: 0 → p3=5 → 引く → 0
  assert.equal(b7.p.length, 3); assert.equal(b7.pt, 7); assert.equal(b7.winner, 'P');
  assert.equal(M('B7', b7), 30); assert.equal(M('S7', b7), -1);
});

test('SMALL 6（2枚）22倍 / BIG 6（3枚）50倍 / LUCKY 6（12倍・20倍）', () => {
  const s6 = deal(10, 3, 5, 3, 10); // B=6（2枚）で勝ち
  assert.equal(M('S6', s6), 22); assert.equal(M('L6', s6), 12); assert.equal(M('B6', s6), -1);
  const b6 = deal(10, 1, 10, 1, 2, 4); // P=0→引く2で P=2、B=2→引く4で B=6（3枚）
  assert.equal(b6.b.length, 3); assert.equal(b6.bt, 6); assert.equal(b6.winner, 'B');
  assert.equal(M('B6', b6), 50); assert.equal(M('L6', b6), 20); assert.equal(M('S6', b6), -1);
});

test('DRAGON TIGER：P7 対 B6 でPの勝ち、合計枚数で30・40・100倍', () => {
  assert.equal(M('DT', deal(3, 3, 4, 3)), 30); // 4枚：P7(2) B6(2)
  const five = deal(10, 3, 2, 3, 5); // P=2→5を引いて7（3枚）、B=6 p3=5 → 引かない → 5枚
  assert.equal(five.pt, 7); assert.equal(five.bt, 6); assert.equal(five.p.length + five.b.length, 5);
  assert.equal(M('DT', five), 40);
  const six = deal(10, 10, 1, 1, 6, 5); // P=1→6で7、B=1→5で6 → 6枚
  assert.equal(six.pt, 7); assert.equal(six.bt, 6); assert.equal(six.p.length + six.b.length, 6);
  assert.equal(M('DT', six), 100);
});

test('3 CARDS WIN：PLAYER 4倍・BANKER 5倍', () => {
  const b7 = deal(1, 10, 1, 10, 5, 10);
  assert.equal(M('P3', b7), 4);
  const b6 = deal(10, 1, 10, 1, 2, 4);
  assert.equal(M('B3', b6), 5); assert.equal(M('P3', b6), -1);
});

test('数字当て（PLAYER / BANKER が n で勝ち）', () => {
  const r = deal(10, 10, 9, 7); // P=9で勝ち
  assert.equal(M('PN9', r), 5); assert.equal(M('PN8', r), -1); assert.equal(M('BN7' in BET_DEFS ? 'BN7' : 'BN8', r), -1);
  const b1 = deal(10, 10, 10, 1, 10, 10); // P=0, B=1 → Pは引く(10)→0、Bは p3=0 → B=1で引く(10)→1 → B=1で勝ち
  assert.equal(b1.winner, 'B'); assert.equal(b1.bt, 1);
  assert.equal(M('BN1', b1), 150);
  assert.ok(!('PN7' in BET_DEFS), '7 は SMALL/BIG 7 があるので数字当てにはない');
});

test('精算：賭け金と払い戻し', () => {
  const r = deal(10, 10, 9, 7); // P=9 で勝ち
  const s = settle({ P: 1000, B: 500, PN9: 100 }, r);
  assert.equal(s.net, 1000 - 500 + 500);
  assert.equal(s.returned, 2000 + 0 + 600);
});

test('大量に配ったときの勝率が理論値に近い（P 44.6% / B 45.9% / T 9.5%）', () => {
  const shoe = new Shoe(8);
  const n = 400000;
  const c = { P: 0, B: 0, T: 0 };
  for (let i = 0; i < n; i++) c[dealRound(shoe).winner]++;
  const pct = (k) => (c[k] / n) * 100;
  assert.ok(Math.abs(pct('P') - 44.62) < 0.4, `P ${pct('P')}`);
  assert.ok(Math.abs(pct('B') - 45.86) < 0.4, `B ${pct('B')}`);
  assert.ok(Math.abs(pct('T') - 9.52) < 0.3, `T ${pct('T')}`);
});

// ---------------- 罫線 ----------------
const road = (str) => [...str].map((w) => ({ w }));

test('大路：同じ側の連続は同じ列、TIEは直前の丸に付く', () => {
  const { cols } = bigRoadColumns(road('BBTPPPB'));
  assert.deepEqual(cols.map((c) => [c.w, c.items.length]), [['B', 2], ['P', 3], ['B', 1]]);
  assert.equal(cols[0].items[1].ties, 1);
});

test('大路：7連続は6段目から右へ曲がる（ドラゴンテール）', () => {
  const { cells, maxX } = placeGrid(bigRoadColumns(road('BBBBBBBP')).cols);
  assert.ok(cells.has('0,5') && cells.has('1,5'));
  assert.equal(maxX, 1);
  assert.ok(cells.has('1,0')); // 次の P は2列目の1段目
});

test('大眼仔：ピンポン（交互）はすべて赤', () => {
  assert.deepEqual(derivedRoad(bigRoadColumns(road('BPBPBPBP')).cols, 1), ['R', 'R', 'R', 'R', 'R', 'R']);
});

test('大眼仔：BBPPPB は 赤・青・青（教科書どおり）', () => {
  assert.deepEqual(allRoads(road('BBPPPB')).bigEye, ['R', 'B', 'B']);
});

test('小路・曱甴路は2列・3列ずらして比べる', () => {
  const r = allRoads(road('BPBPBPBP'));
  assert.equal(r.small.length, 5);      // 3列目の2段目がないので4列目から
  assert.equal(r.cockroach.length, 4);
  assert.ok([...r.small, ...r.cockroach].every((c) => c === 'R'));
});

test('問路：次がBかPかで付く色が分かる', () => {
  const a = askRoad(road('BBPP'), 'P'); // P列が3段目へ：B列（1つ前）に3段目がない・2段目はある → 青
  assert.equal(a.bigEye, 'B');
  const b = askRoad(road('BBPP'), 'B'); // 新しい列：P列とB列の長さが同じ → 赤
  assert.equal(b.bigEye, 'R');
  assert.equal(askRoad(road('B'), 'P').bigEye, null); // まだ書き始めない
});

test('流れの形の判定', () => {
  assert.equal(readPattern(road('PBBBBB')).kind, 'dragon');
  assert.equal(readPattern(road('PBBBBB')).follow, 'B');
  assert.equal(readPattern(road('BPBPB')).kind, 'pingpong');
  assert.equal(readPattern(road('BPBPB')).follow, 'P');
  assert.equal(readPattern(road('BBPPBBP')).kind, 'double');
  assert.equal(readPattern(road('BBPPBBP')).follow, 'P');
  assert.equal(readPattern([]).follow, null);
});

// ---------------- 残りカードからの確率 ----------------
test('満杯の8デッキ：P 44.62%・B 45.86%・T 9.52%（理論値）', () => {
  const o = nextHandOdds(fullShoeCounts(8));
  assert.ok(Math.abs(o.P - 0.446247) < 1e-5);
  assert.ok(Math.abs(o.B - 0.458597) < 1e-5);
  assert.ok(Math.abs(o.T - 0.095156) < 1e-5);
  assert.ok(Math.abs(o.P + o.B + o.T - 1) < 1e-9);
  assert.ok(Math.abs(o.hit.PP - 0.074699) < 1e-5);
});

test('期待値は5,000万ゲームのシミュレーションとほぼ一致', () => {
  const o = nextHandOdds(fullShoeCounts(8));
  for (const [id, d] of Object.entries(HOUSE_EDGE.bets)) assert.ok(Math.abs(o.ev[id] * 100 - d.ev) < 0.3, `${id} ${o.ev[id] * 100} vs ${d.ev}`);
});

test('残りカードで確率が変わる（6・7が減るとTIEが減り、8・9が減るとLUCKY 6が有利に近づく）', () => {
  const base = nextHandOdds(fullShoeCounts(8));
  const c1 = fullShoeCounts(8); c1[6] -= 20; c1[7] -= 20;
  assert.ok(nextHandOdds(c1).T < base.T - 0.003);
  const c2 = fullShoeCounts(8); c2[8] -= 20; c2[9] -= 20;
  assert.ok(nextHandOdds(c2).ev.L6 > base.ev.L6 + 0.1);
});

test('実際のシューの残りでも確率の合計は1', () => {
  const s = new Shoe(8);
  for (let i = 0; i < 30; i++) dealRound(s);
  const o = nextHandOdds(rankCounts(s.cards, s.pos));
  assert.equal(o.n, s.remaining);
  assert.ok(Math.abs(o.P + o.B + o.T - 1) < 1e-9);
  assert.equal(nextHandOdds([0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]), null); // 残り6枚では計算しない
});

console.log(`\n${passed} 件のテストに合格しました`);
