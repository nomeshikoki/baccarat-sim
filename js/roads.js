// カジノの罫線（ビッグロード・ビッグアイボーイ・スモールロード・コックローチロード）と予測表示、流れの形の判定
// UI から独立した純粋な関数なので Node でテストできる。
//
// road の要素は { w: 'P' | 'B' | 'T', pp, bp } 。TIE は大路では直前の丸に斜線で付ける。

/** 大路の「列」：同じ側が続く間は同じ列。TIE は直前の丸に数える */
export function bigRoadColumns(road) {
  const cols = [];
  let leadTies = 0;
  for (const r of road) {
    if (r.w === 'T') {
      const col = cols[cols.length - 1];
      if (col) col.items[col.items.length - 1].ties++;
      else leadTies++;
      continue;
    }
    const item = { w: r.w, ties: leadTies, pp: !!r.pp, bp: !!r.bp };
    leadTies = 0;
    const last = cols[cols.length - 1];
    if (last && last.w === r.w) last.items.push(item);
    else cols.push({ w: r.w, items: [item] });
  }
  return { cols, leadTies };
}

/**
 * 列のならびを 6 段の表に置く。6 段を超えるか下が埋まっていたら右へ曲げる（ドラゴンテール）。
 * cols: [{ items: [...] }]  →  Map('x,y' → item), 最大の x
 */
export function placeGrid(cols, rows = 6) {
  const cells = new Map();
  let startCol = -1, maxX = -1;
  for (const col of cols) {
    startCol++;
    while (cells.has(`${startCol},0`)) startCol++;
    let x = startCol, y = 0;
    col.items.forEach((item, i) => {
      if (i > 0) {
        if (y + 1 < rows && !cells.has(`${x},${y + 1}`)) y++;
        else x++;
      }
      cells.set(`${x},${y}`, item);
      if (x > maxX) maxX = x;
    });
  }
  return { cells, maxX };
}

/**
 * 下三路（大眼仔 k=1・小路 k=2・曱甴路 k=3）の色のならび。'R'（赤）/ 'B'（青）
 * 大路の各マス（列 c・段 r、ドラゴンテールは曲げない論理位置）について：
 *   r = 0（新しい列）：1つ前の列と、そこから k+1 列前の列の長さが同じなら赤、違えば青
 *   r ≥ 1：k 列前の列の r 段目にマスがあれば赤。なければ、r-1 段目もなければ赤、あれば青
 * 書き始めは「k 列目の 2 段目」か「k+1 列目の 1 段目」のどちらか早い方。
 */
export function derivedRoad(cols, k) {
  const len = cols.map((c) => c.items.length);
  const out = [];
  for (let c = 0; c < len.length; c++) {
    for (let r = 0; r < len[c]; r++) {
      const color = derivedColor(len, c, r, k);
      if (color) out.push(color);
    }
  }
  return out;
}
function derivedColor(len, c, r, k) {
  if (r === 0) {
    if (c < k + 1) return null;
    return len[c - 1] === len[c - 1 - k] ? 'R' : 'B';
  }
  if (c < k) return null;
  const ref = len[c - k];
  if (ref > r) return 'R';        // 同じ段にマスがある
  if (ref === r) return 'B';      // 1つ上まではある（ここで途切れる）
  return 'R';                     // 2段続けてない
}

/** 色のならびを列にまとめる（下三路の表示用） */
export function colorColumns(seq) {
  const cols = [];
  for (const c of seq) {
    const last = cols[cols.length - 1];
    if (last && last.w === c) last.items.push({ w: c });
    else cols.push({ w: c, items: [{ w: c }] });
  }
  return cols;
}

/** 3つの下三路をまとめて返す */
export function allRoads(road) {
  const { cols, leadTies } = bigRoadColumns(road);
  return {
    cols,
    leadTies,
    bigEye: derivedRoad(cols, 1),
    small: derivedRoad(cols, 2),
    cockroach: derivedRoad(cols, 3),
  };
}

/** 問路：次が side（'P' / 'B'）だったら、下三路にそれぞれ何色が付くか（まだ書き始めていなければ null） */
export function askRoad(road, side) {
  const { cols } = bigRoadColumns(road);
  const len = cols.map((c) => c.items.length);
  let c, r;
  if (cols.length && cols[cols.length - 1].w === side) {
    c = cols.length - 1;
    r = len[c];
    len[c]++;
  } else {
    c = cols.length;
    r = 0;
    len.push(1);
  }
  return { bigEye: derivedColor(len, c, r, 1), small: derivedColor(len, c, r, 2), cockroach: derivedColor(len, c, r, 3) };
}

/**
 * 大路の形を判定する（カジノでよく使われる呼び方）
 * 返り値：{ kind, label, streakSide, streakLen, follow, desc }
 *   follow：流れに乗る人が選ぶ側（P / B）。はっきりした形がなければ null
 */
export function readPattern(road) {
  const { cols } = bigRoadColumns(road);
  if (!cols.length) return { kind: 'none', label: 'まだ結果がありません', streakSide: null, streakLen: 0, follow: null, desc: '' };
  const last = cols[cols.length - 1];
  const side = last.w, n = last.items.length;
  const other = side === 'P' ? 'B' : 'P';
  const lens = cols.map((c) => c.items.length);
  const tail = (k) => lens.slice(-k);

  if (n >= 4) {
    return { kind: 'dragon', label: 'ドラゴン（長い連）', streakSide: side, streakLen: n, follow: side, desc: `${name(side)}が${n}回続いています。流れに乗る人は「まだ続く」と見て${name(side)}に賭けます。` };
  }
  // ピンポン：1回ずつ交互（直近4列以上が長さ1）
  if (cols.length >= 4 && tail(4).every((x) => x === 1)) {
    let k = 0;
    for (let i = lens.length - 1; i >= 0 && lens[i] === 1; i--) k++;
    return { kind: 'pingpong', label: 'ピンポン（1回ずつ交互）', streakSide: side, streakLen: n, follow: other, desc: `PLAYERとBANKERが${k}回交互に出ています。流れに乗る人は次は${name(other)}と見ます。` };
  }
  // ツーカット：2回ずつ交互（今の列より前の3列が長さ2）
  if (cols.length >= 4 && lens.slice(-4, -1).every((x) => x === 2) && n <= 2) {
    const f = n === 1 ? side : other;
    return { kind: 'double', label: 'ツーカット（2回ずつ交互）', streakSide: side, streakLen: n, follow: f, desc: `2回ずつ交互の形です。今の${name(side)}は${n}回目なので、流れに乗る人は次は${name(f)}と見ます。` };
  }
  // 片側だけ長い（ワンルーム・ツールームなど）：BANKER（PLAYER）が毎回2回以上・反対は1回ずつ
  if (cols.length >= 5) {
    const t = cols.slice(-5);
    const sideLong = (s) => t.every((c) => (c.w === s ? c.items.length >= 2 : c.items.length === 1));
    for (const s of ['B', 'P']) {
      if (sideLong(s)) {
        return { kind: 'onesided', label: `${name(s)}が強い形`, streakSide: side, streakLen: n, follow: s, desc: `${name(s)}は毎回2回以上続き、反対側は1回で終わる形が続いています。流れに乗る人は次も${name(s)}と見ます。` };
      }
    }
  }
  return { kind: 'mixed', label: 'はっきりした形なし', streakSide: side, streakLen: n, follow: null, desc: `今は${name(side)}が${n}回続いています。決まった形は出ていません。` };
}
const name = (s) => (s === 'P' ? 'PLAYER' : 'BANKER');
