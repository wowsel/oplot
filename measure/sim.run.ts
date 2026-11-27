/**
 * How many units the rules alone can step, without a screen: the last night of «Зелёный брод» against
 * the defence the sensible bot has built by then, with N enemies kept alive on the field (the night's
 * own kinds, at its own gates; whoever falls is replaced), the castle and the king kept standing.
 * A step is a thirtieth of a second of the game: at the game's own pace there are 33.3 ms for it, and
 * a frame at 60 a second has 16.7 ms for everything. The profile names where the time goes.
 */
import { writeFileSync } from 'node:fs';
import { Session } from 'node:inspector';
import { test } from 'vitest';
import { CONTENT } from '../src/content';
import { playGame, LIMITS } from '../src/balance/play';
import { SENSIBLE } from '../src/balance/strategies';
import { CASTLE_SPOT, createWorld, drainEvents, maxHp, step, type GameState, type Spawn } from '../src/sim';

const SEED = 20260101;
const q = (sorted: number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

class Reached extends Error {}

function lastNight(): { state: GameState; kinds: Spawn[] } {
  const world = createWorld(CONTENT, 'greenford');
  let got: GameState | null = null;
  try {
    playGame(world, SENSIBLE, SEED, { ...LIMITS, watch: (state) => {
      if (state.phase === 'night' && state.day >= 10) { got = structuredClone(state); throw new Reached(); }
    } });
  } catch (e) { if (!(e instanceof Reached)) throw e; }
  if (!got) throw new Error('the bot did not reach the last night');
  const state = got as GameState;
  return { state, kinds: state.spawns.map((s) => ({ ...s })) };
}

function measure(n: number, profile: boolean): string {
  const world = createWorld(CONTENT, 'greenford');
  const { state, kinds } = lastNight();
  state.spawns = [];
  let next = 0;
  const refill = (): number => {
    const foes = state.units.reduce((a, u) => a + (u.side === 'enemy' ? 1 : 0), 0);
    for (let i = foes + state.spawns.length; i < n; i += 1) { const k = kinds[next % kinds.length]; next += 1; state.spawns.push({ ...k, atTick: state.tick + 1 + (i % 15) }); }
    state.spawns.sort((a, b) => a.atTick - b.atTick);
    return foes;
  };
  const keep = (): void => {
    const castle = state.buildings[CASTLE_SPOT];
    castle.hp = maxHp(state, world, castle);
    // The defence is kept whole as well: a thousand enemies would otherwise leave nothing of it to step.
    for (const b of Object.values(state.buildings)) b.hp = maxHp(state, world, b);
    for (const u of state.units) if (u.side !== 'enemy') u.hp = u.maxHp;
    drainEvents(state);
  };
  // The field fills and the first of them reach the walls.
  for (let i = 0; i < 900 && state.phase === 'night'; i += 1) { refill(); step(state, world); keep(); }
  const session = new Session();
  let top = '';
  if (profile) { session.connect(); session.post('Profiler.enable'); session.post('Profiler.start'); }
  const times: number[] = [];
  let foes = 0, units = 0, shots = 0;
  const ours = state.units.filter((u) => u.side !== 'enemy').length, built = Object.keys(state.buildings).length;
  for (let i = 0; i < 600 && state.phase === 'night'; i += 1) {
    foes += refill();
    units += state.units.length;
    shots += state.projectiles.length;
    const t0 = performance.now();
    step(state, world);
    times.push(performance.now() - t0);
    keep();
  }
  if (profile) {
    session.post('Profiler.stop', (_err, res) => {
      const self = new Map<string, number>();
      const { nodes, samples = [], timeDeltas = [] } = res.profile;
      const byId = new Map(nodes.map((nd) => [nd.id, nd]));
      let all = 0;
      samples.forEach((id, i) => {
        const nd = byId.get(id);
        if (!nd) return;
        const file = nd.callFrame.url.split('/').slice(-2).join('/');
        const name = `${nd.callFrame.functionName || '(anonymous)'} ${file}:${nd.callFrame.lineNumber + 1}`;
        self.set(name, (self.get(name) ?? 0) + (timeDeltas[i] ?? 0));
        all += timeDeltas[i] ?? 0;
      });
      top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, t]) => `      ${((t / all) * 100).toFixed(1)}%  ${name}`).join('\n');
    });
    session.disconnect();
  }
  const sorted = [...times].sort((a, b) => a - b);
  const k = Math.max(1, times.length);
  const line = `  ${String(n).padStart(4)} asked: ${Math.round(foes / k)} enemies and ${Math.round(units / k)} units in all on the field, ${Math.round(shots / k)} shots in the air; `
    + `a step ${q(sorted, 0.5).toFixed(2)} ms median, ${q(sorted, 0.95).toFixed(2)} at the 95th, ${sorted.at(-1)?.toFixed(2)} worst (${times.length} steps; ${ours} of the player's units and ${built} buildings${state.phase === 'night' ? '' : `, the battle ended: ${state.phase}`})`;
  return top ? `${line}\n    where the time goes (own time of a function):\n${top}` : line;
}

test('the rules alone: steps with N enemies on the field', () => {
  measure(200, false); // the engine warms up
  const out = [200, 400, 800, 1600].map((n) => measure(n, n === 800 || n === 1600));
  const text = `${out.join('\n')}\n`;
  console.log(`\n${text}`);
  if (process.env.OUT) writeFileSync(process.env.OUT, text);
});
