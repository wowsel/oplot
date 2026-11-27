/**
 * The statistics of a balance run. Two rows are always compared in pairs — the same seeds played by
 * both — and every share is printed with its standard error.
 */

/** Two rows on the same seeds: how their shares of wins differ, and how sure that is. */
export interface Paired {
  /** Pairs compared. */
  n: number;
  /** Pairs only the first won, and pairs only the second won. */
  n10: number;
  n01: number;
  /** The first row's share of wins less the second's. */
  delta: number;
  /** The standard error of `delta`, from the pairs that came out differently. */
  se: number;
}

/**
 * The difference between two rows played on the same seeds, game by game in the same order.
 * `SE = sqrt(n10 + n01 − (n10 − n01)² / n) / n`.
 */
export function paired(first: readonly boolean[], second: readonly boolean[]): Paired {
  if (first.length !== second.length) throw new Error(`paired: ${first.length} games against ${second.length}`);
  const n = first.length;
  let n10 = 0, n01 = 0;
  for (let i = 0; i < n; i += 1) {
    if (first[i] && !second[i]) n10 += 1;
    else if (!first[i] && second[i]) n01 += 1;
  }
  if (n === 0) return { n, n10, n01, delta: 0, se: 0 };
  return { n, n10, n01, delta: (n10 - n01) / n, se: Math.sqrt(Math.max(0, n10 + n01 - ((n10 - n01) ** 2) / n)) / n };
}

/** The mean of the differences of two rows of numbers taken in pairs, and its standard error. */
export function pairedMeans(first: readonly number[], second: readonly number[]): { n: number; delta: number; se: number } {
  if (first.length !== second.length) throw new Error(`pairedMeans: ${first.length} games against ${second.length}`);
  const n = first.length;
  if (n === 0) return { n, delta: 0, se: 0 };
  let sum = 0, squares = 0;
  for (let i = 0; i < n; i += 1) { const d = first[i] - second[i]; sum += d; squares += d * d; }
  const delta = sum / n;
  return { n, delta, se: n < 2 ? 0 : Math.sqrt(Math.max(0, squares - n * delta * delta) / (n - 1) / n) };
}

/** The standard error of a share `p` seen in `n` trials: `sqrt(p(1 − p) / n)`; zero when there were none. */
export function shareSe(p: number, n: number): number {
  return n <= 0 ? 0 : Math.sqrt(Math.max(0, p * (1 - p)) / n);
}

/**
 * `met`: the estimate is on the right side of the threshold. `edge`: on the wrong side, but no further
 * than two standard errors — played again on a fresh block of seeds of the same size. `missed`: further.
 */
export type Verdict = 'met' | 'edge' | 'missed';

export function verdict(estimate: number, se: number, threshold: number, wants: 'atMost' | 'atLeast'): Verdict {
  const over = wants === 'atMost' ? estimate - threshold : threshold - estimate;
  if (over <= 0) return 'met';
  return over <= 2 * se ? 'edge' : 'missed';
}
