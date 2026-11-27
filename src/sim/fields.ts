/**
 * Distance fields: for a set of goal cells, how far every cell of the grid is from the nearest goal.
 * A unit walks to a goal by stepping to the neighbour with the smaller number. One field serves every
 * unit with the same goal, and no unit has to store a path.
 */

const SQRT2 = Math.SQRT2;
/** Neighbours: four straight, then four diagonal. */
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

/**
 * `cost[i]` is the price of entering cell `i`: 1 for open ground, more for cells better avoided,
 * Infinity for cells that cannot be entered. Goals may be blocked cells (the cells of a building to
 * walk up to): distances spread from them to the open cells around.
 * Steps are straight or diagonal; a diagonal step never cuts a blocked corner.
 */
export function distanceField(w: number, h: number, cost: Float32Array, goals: readonly number[]): Float64Array {
  // Full precision: a rounded distance would compare unequal to the one it was rounded from.
  const field = new Float64Array(w * h).fill(Infinity);
  // A binary heap of [distance, cell], kept as two parallel arrays.
  const heapD: number[] = [], heapC: number[] = [];
  const push = (d: number, c: number) => {
    let i = heapD.length;
    heapD.push(d); heapC.push(c);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapD[p] < d || (heapD[p] === d && heapC[p] <= c)) break;
      heapD[i] = heapD[p]; heapC[i] = heapC[p];
      i = p;
    }
    heapD[i] = d; heapC[i] = c;
  };
  const pop = (): [number, number] => {
    const top: [number, number] = [heapD[0], heapC[0]];
    const d = heapD.pop()!, c = heapC.pop()!;
    const n = heapD.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= n) break;
        if (k + 1 < n && (heapD[k + 1] < heapD[k] || (heapD[k + 1] === heapD[k] && heapC[k + 1] < heapC[k]))) k += 1;
        if (d < heapD[k] || (d === heapD[k] && c <= heapC[k])) break;
        heapD[i] = heapD[k]; heapC[i] = heapC[k];
        i = k;
      }
      heapD[i] = d; heapC[i] = c;
    }
    return top;
  };

  for (const g of goals) {
    if (field[g] !== 0) { field[g] = 0; push(0, g); }
  }
  while (heapD.length > 0) {
    const [d, c] = pop();
    if (d > field[c]) continue;
    const x = c % w, y = (c - x) / w;
    for (let k = 0; k < 8; k += 1) {
      const nx = x + DX[k], ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (cost[n] === Infinity) continue;
      if (k >= 4 && (cost[y * w + nx] === Infinity || cost[ny * w + x] === Infinity)) continue;
      const nd = d + cost[n] * (k >= 4 ? SQRT2 : 1);
      if (nd < field[n]) { field[n] = nd; push(nd, n); }
    }
  }
  return field;
}

/**
 * The neighbour of `cell` that is nearer to the goal, or -1 when there is none (the cell is a goal,
 * or cannot reach one). Among equals the first in the fixed neighbour order wins.
 */
export function downhill(w: number, h: number, cost: Float32Array, field: Float64Array, cell: number): number {
  const x = cell % w, y = (cell - x) / w;
  let best = -1, bestD = field[cell];
  for (let k = 0; k < 8; k += 1) {
    const nx = x + DX[k], ny = y + DY[k];
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const n = ny * w + nx;
    if (cost[n] === Infinity && field[n] !== 0) continue;
    if (k >= 4 && (cost[y * w + nx] === Infinity || cost[ny * w + x] === Infinity)) continue;
    if (field[n] < bestD) { bestD = field[n]; best = n; }
  }
  return best;
}
