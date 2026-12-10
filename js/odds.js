// 残りのカードから「次の1ゲーム」の確率と各ベットの期待値をきっちり計算する
// （乱数のシミュレーションではなく、残りカードのすべての出方を数え上げる）。
import { bankerDraws, betMultiplier, BET_DEFS } from './engine.js?v=202612100036';

/** 残りのカードを数字（1〜13）ごとに数える。counts[rank] */
export function rankCounts(cards, pos = 0) {
  const c = new Array(14).fill(0);
  for (let i = pos; i < cards.length; i++) c[cards[i].rank]++;
  return c;
}
/** n デッキが丸ごと残っているときの数 */
export function fullShoeCounts(decks = 8) {
  const c = new Array(14).fill(4 * decks);
  c[0] = 0;
  return c;
}

const PAIR_IDS = new Set(['PP', 'BP', 'PLUS']);
const ALL_IDS = Object.keys(BET_DEFS);

/**
 * 次のゲームの確率。
 * 返り値：{ n, P, B, T, hit: { id: 勝つ確率 }, ev: { id: 期待値（賭け金1あたり） } }
 */
export function nextHandOdds(counts, bankerRule = 'even') {
  const N = counts.reduce((a, b) => a + b, 0);
  if (N < 12) return null; // 残りが少なすぎると1ゲーム分を確実に配れない
  // 数字（0〜9）ごとの枚数。10・J・Q・K は 0
  const v = new Array(10).fill(0);
  for (let r = 1; r <= 13; r++) v[r >= 10 ? 0 : r] += counts[r];

  // 結果の種類（P合計・B合計・Pの枚数・Bの枚数）ごとの確率
  const out = new Float64Array(10 * 10 * 4);
  const rec = (pt, bt, np, nb, pr) => { out[pt * 40 + bt * 4 + (np - 2) * 2 + (nb - 2)] += pr; };

  for (let a = 0; a < 10; a++) {            // P 1枚目
    if (!v[a]) continue;
    const pa = v[a] / N; v[a]--;
    for (let b = 0; b < 10; b++) {          // B 1枚目
      if (!v[b]) continue;
      const pb = pa * v[b] / (N - 1); v[b]--;
      for (let c = 0; c < 10; c++) {        // P 2枚目
        if (!v[c]) continue;
        const pc = pb * v[c] / (N - 2); v[c]--;
        for (let d = 0; d < 10; d++) {      // B 2枚目
          if (!v[d]) continue;
          const pd = pc * v[d] / (N - 3); v[d]--;
          const pt = (a + c) % 10, bt = (b + d) % 10;
          if (pt >= 8 || bt >= 8) rec(pt, bt, 2, 2, pd);
          else if (pt <= 5) {
            for (let e = 0; e < 10; e++) {  // P 3枚目
              if (!v[e]) continue;
              const pe = pd * v[e] / (N - 4); v[e]--;
              const pt3 = (pt + e) % 10;
              if (bankerDraws(bt, e)) {
                for (let f = 0; f < 10; f++) {
                  if (!v[f]) continue;
                  rec(pt3, (bt + f) % 10, 3, 3, pe * v[f] / (N - 5));
                }
              } else rec(pt3, bt, 3, 2, pe);
              v[e]++;
            }
          } else if (bt <= 5) {
            for (let f = 0; f < 10; f++) {
              if (!v[f]) continue;
              rec(pt, (bt + f) % 10, 2, 3, pd * v[f] / (N - 4));
            }
          } else rec(pt, bt, 2, 2, pd);
          v[d]++;
        }
        v[c]++;
      }
      v[b]++;
    }
    v[a]++;
  }

  const hit = {}, ev = {};
  for (const id of ALL_IDS) { hit[id] = 0; ev[id] = 0; }
  // ペア以外のベット：合計と枚数だけで決まる。ペアにならないダミーのカードで判定する
  const dummy = (n) => [{ rank: 1 }, { rank: 2 }, { rank: 3 }].slice(0, n);
  for (let pt = 0; pt < 10; pt++)
    for (let bt = 0; bt < 10; bt++)
      for (let np = 2; np <= 3; np++)
        for (let nb = 2; nb <= 3; nb++) {
          const pr = out[pt * 40 + bt * 4 + (np - 2) * 2 + (nb - 2)];
          if (!pr) continue;
          const res = { p: dummy(np), b: dummy(nb), pt, bt, winner: pt > bt ? 'P' : bt > pt ? 'B' : 'T' };
          for (const id of ALL_IDS) {
            if (PAIR_IDS.has(id)) continue;
            const m = betMultiplier(id, res, bankerRule);
            ev[id] += pr * m;
            if (m > 0) hit[id] += pr;
          }
        }
  // P/B/T の確率
  let P = 0, B = 0, T = 0;
  for (let pt = 0; pt < 10; pt++)
    for (let bt = 0; bt < 10; bt++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += out[pt * 40 + bt * 4 + k];
      if (pt > bt) P += s; else if (bt > pt) B += s; else T += s;
    }

  // ペア：最初の2枚ずつだけで決まる（数字1〜13で同じかどうか）
  const f2 = N * (N - 1), f4 = f2 * (N - 2) * (N - 3);
  let single = 0, same = 0, diff = 0;
  for (let r = 1; r <= 13; r++) {
    const n = counts[r];
    single += n * (n - 1);
    same += n * (n - 1) * (n - 2) * (n - 3);
    for (let s = 1; s <= 13; s++) if (s !== r) diff += n * (n - 1) * counts[s] * (counts[s] - 1);
  }
  const pPair = single / f2;          // PLAYER（BANKER）がペアになる確率
  const pSame = same / f4;            // 両方が同じ数字のペア
  const pDiff = diff / f4;            // 両方が別の数字のペア
  const pOne = 2 * pPair - 2 * (pSame + pDiff); // どちらか一方だけ
  hit.PP = hit.BP = pPair;
  ev.PP = ev.BP = pPair * 11 - (1 - pPair);
  hit.PLUS = pOne + pSame + pDiff;
  ev.PLUS = pOne * 4 + pDiff * 20 + pSame * 100 - (1 - hit.PLUS);

  return { n: N, P, B, T, hit, ev };
}
