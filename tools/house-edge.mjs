// 各ベットの期待値（ハウスエッジ）をシミュレーションで求めて js/house-edge.js に書き出す
//   node tools/house-edge.mjs 20000000
import fs from 'node:fs';
import { Shoe, dealRound, betMultiplier, BET_DEFS } from '../js/engine.js';

const N = Number(process.argv[2] || 2000000);
let seed = 20261207;
const rng = () => { // 再現できるように固定シードの乱数（xorshift）
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
  return (seed >>> 0) / 4294967296;
};
const shoe = new Shoe(8, rng);
const ids = Object.keys(BET_DEFS);
const sum = Object.fromEntries(ids.map((id) => [id, 0]));
const wins = Object.fromEntries(ids.map((id) => [id, 0]));
const bank = { even: 0, half6: 0, comm5: 0 };
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const r = dealRound(shoe);
  for (const id of ids) {
    const m = betMultiplier(id, r, 'even');
    sum[id] += m > 0 ? m : m === 0 ? 0 : -1;
    if (m > 0) wins[id]++;
  }
  for (const k of Object.keys(bank)) {
    const m = betMultiplier('B', r, k);
    bank[k] += m > 0 ? m : m === 0 ? 0 : -1;
  }
}
const out = {
  rounds: N,
  bets: Object.fromEntries(ids.map((id) => [id, { ev: +(sum[id] / N * 100).toFixed(2), hit: +(wins[id] / N * 100).toFixed(3) }])),
  banker: Object.fromEntries(Object.entries(bank).map(([k, v]) => [k, +(v / N * 100).toFixed(2)])),
};
fs.writeFileSync(new URL('../js/house-edge.js', import.meta.url),
  `// tools/house-edge.mjs で ${N.toLocaleString()} ゲームをシミュレーションした結果（8デッキ）\n// ev：賭け金100あたりの平均損益（%）、hit：そのベットが勝つ確率（%）\nexport const HOUSE_EDGE = ${JSON.stringify(out, null, 2)};\n`);
console.log(`${N.toLocaleString()} rounds in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
for (const id of ids) console.log(id.padEnd(5), String(out.bets[id].ev).padStart(7) + '%', ' hit', out.bets[id].hit + '%');
console.log('banker rules', out.banker);
