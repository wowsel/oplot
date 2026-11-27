/**
 * The restless: soldiers who walk with nothing to walk for. A soldier's step is counted while he
 * lives, his squad's order has not changed since the step before (the same post, the same mode), he
 * strikes nobody, goes for nobody, and no enemy is within the soldiers' notice of him. Of such steps:
 * the cells he walked, the cells he walked after he had first come within a cell of his place under
 * the order, and the times he turned back on his own last move. A squad that stands walks nothing and
 * never turns; one that twitches at its post turns many times a second.
 */
import { KING_ID, TICKS_PER_SECOND, dist, slotPoint, type GameState, type World } from '../sim';

export interface Restless {
  squad: string;
  slot: number;
  kind: string;
  /** Seconds counted. */
  sec: number;
  walked: number;
  /** Walked after arriving: once within a cell of his place under the order in force. */
  walkedArrived: number;
  reversals: number;
  /** What was at his place while he was off it, by seconds: `own:<slot>`, `squad:<spot>`, `king`, `nobody`. */
  at: Record<string, number>;
}

interface Track { x: number; y: number; dx: number; dy: number; post: string; arrived: boolean; row: Restless }

/** A move shorter than this is no move: a soldier settling by a hair is not walking. */
const MOVED = 1e-4;
/** Off his place by more than this, he is not on it. */
const OFF = 0.05;

export interface RestWatch {
  /** Call after every step of the stretch that is measured. */
  step(state: GameState): void;
  /** What was counted so far, the most restless first. */
  rows(): Restless[];
}

export function watchRest(world: World): RestWatch {
  const tracks = new Map<number, Track>();
  const { combat, units } = world.content;
  return {
    step(state) {
      const enemies = state.units.filter((u) => u.side === 'enemy' && u.hp > 0);
      const allies = state.units.filter((u) => u.side === 'ally' && u.hp > 0);
      for (const u of allies) {
        const m = u.soldier;
        if (!m || !Object.hasOwn(state.squads, m.squad)) continue;
        const squad = state.squads[m.squad];
        const post = `${squad.mode} ${squad.post.x} ${squad.post.y} ${squad.sortie ? 'sortie' : ''}`;
        let t = tracks.get(u.id);
        if (!t) {
          t = { x: u.x, y: u.y, dx: 0, dy: 0, post, arrived: false, row: { squad: m.squad, slot: m.slot, kind: u.kind, sec: 0, walked: 0, walkedArrived: 0, reversals: 0, at: {} } };
          tracks.set(u.id, t);
        }
        const dx = u.x - t.x, dy = u.y - t.y;
        const place = slotPoint(world, squad.post, m.slot);
        const quiet = t.post === post && !u.attacking && m.targetUnit === null && !enemies.some((e) => dist(u, e) <= combat.soldierSense);
        if (t.post !== post) t.arrived = false;
        if (quiet) {
          const moved = Math.hypot(dx, dy);
          t.row.sec += 1 / TICKS_PER_SECOND;
          if (moved > MOVED) {
            t.row.walked += moved;
            if (t.arrived) t.row.walkedArrived += moved;
            if (dx * t.dx + dy * t.dy < 0) t.row.reversals += 1;
          }
          if (t.arrived && dist(u, place) > OFF) {
            // Who stands where he should: the nearest body that reaches into his place.
            let who = 'nobody', best = Infinity;
            for (const p of allies) {
              if (p.id === u.id) continue;
              const d = dist(p, place);
              if (d >= units[u.kind].radius + units[p.kind].radius || d >= best) continue;
              best = d;
              who = p.id === KING_ID ? 'king' : p.soldier?.squad === m.squad ? `own:${p.soldier.slot}` : `squad:${p.soldier?.squad ?? p.kind}`;
            }
            t.row.at[who] = (t.row.at[who] ?? 0) + 1 / TICKS_PER_SECOND;
          }
        }
        if (dist(u, place) <= 1) t.arrived = true;
        if (Math.hypot(dx, dy) > MOVED) { t.dx = dx; t.dy = dy; }
        t.x = u.x; t.y = u.y; t.post = post;
      }
    },
    rows: () => [...tracks.values()].map((t) => t.row).sort((a, b) => b.reversals - a.reversals || b.walkedArrived - a.walkedArrived),
  };
}

/** The sums of a list of the restless: seconds, cells walked, cells walked after arriving, reversals. */
export function restSum(rows: readonly Restless[]): { soldiers: number; sec: number; walked: number; walkedArrived: number; reversals: number } {
  return rows.reduce((a, r) => ({ soldiers: a.soldiers + 1, sec: a.sec + r.sec, walked: a.walked + r.walked, walkedArrived: a.walkedArrived + r.walkedArrived, reversals: a.reversals + r.reversals }),
    { soldiers: 0, sec: 0, walked: 0, walkedArrived: 0, reversals: 0 });
}
