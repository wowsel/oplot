/**
 * Blades in a fight, on the real first land: they spread round the enemy instead of queueing behind
 * the first of them, nobody stands and watches an enemy that can be reached, and nobody stands on
 * top of his neighbour.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, soldiersOf, spawnEnemy, step, type Command, type GameState, type UnitState } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const SQUAD = 'BI2';

function tell(s: GameState, cmd: Command): void {
  expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true });
}

/** A night with nobody in it but one squad of blades at a post on the east road and the enemies put there by hand. */
function fight(variant: 'spearmen' | 'shieldbearers', postX: number, foes: readonly [string, number, number][], more: readonly [string, string][] = []): { s: GameState; foes: UnitState[] } {
  const s = createGame(WORLD, { seed: 5 });
  s.gold = 1000;
  tell(s, { type: 'build', spotId: SQUAD, variantId: variant });
  for (const [spotId, variantId] of more) tell(s, { type: 'build', spotId, variantId });
  step(s, WORLD);
  tell(s, { type: 'squadHold', squads: [SQUAD], x: postX, y: 9.5 });
  for (let i = 0; i < 30 * 15; i += 1) step(s, WORLD);
  tell(s, { type: 'startNight' });
  s.spawns = [];
  const placed = foes.map(([kind, x, y]) => { const u = spawnEnemy(s, WORLD, kind, 'east'); u.x = x; u.y = y; return u; });
  return { s, foes: placed };
}

interface Watch { idle: number; near: number; allAt: number | null; closest: number }

/** Plays the fight for some seconds and counts what the blades did while an enemy was within three cells of them. */
function watch(s: GameState, seconds: number): Watch {
  const out: Watch = { idle: 0, near: 0, allAt: null, closest: Infinity };
  for (let t = 1; t <= seconds * 30 && s.phase === 'night'; t += 1) {
    const before = new Map(soldiersOf(s, SQUAD).map((u) => [u.id, { x: u.x, y: u.y }]));
    step(s, WORLD);
    if (s.phase !== 'night') break;
    const blades = soldiersOf(s, SQUAD), enemies = s.units.filter((u) => u.side === 'enemy');
    for (const u of blades) {
      if (!enemies.some((e) => Math.hypot(e.x - u.x, e.y - u.y) <= 3)) continue;
      out.near += 1;
      const was = before.get(u.id)!;
      // Idle: not striking, and not getting anywhere either — less than a quarter of its step, whatever it pushed against.
      if (!u.attacking && Math.hypot(u.x - was.x, u.y - was.y) < (u.speed / 30) * 0.25) out.idle += 1;
    }
    if (out.allAt === null && blades.length > 0 && enemies.length > 0 && blades.every((u) => u.attacking)) out.allAt = t / 30;
    for (let i = 0; i < blades.length; i += 1) {
      for (let j = i + 1; j < blades.length; j += 1) out.closest = Math.min(out.closest, Math.hypot(blades[i].x - blades[j].x, blades[i].y - blades[j].y));
    }
  }
  return out;
}

const share = (w: Watch): number => (w.near === 0 ? 0 : w.idle / w.near);

/** An enemy that only stands: the fight is about how the blades get to it. */
const still = (foes: UnitState[]): void => { for (const f of foes) { f.speed = 0; f.cooldown = 1e9; f.hp = 1e6; f.maxHp = 1e6; } };

describe('blades in a fight', () => {
  it('four spearmen and one enemy: all four strike within two seconds, and nobody stands and watches', () => {
    const { s, foes } = fight('spearmen', 24.5, [['armored', 26.6, 9.5]]);
    still(foes);
    const w = watch(s, 8);
    expect(w.allAt).not.toBeNull();
    expect(w.allAt!).toBeLessThanOrEqual(2);
    expect(share(w)).toBeLessThan(0.05);
  });

  it('three shieldbearers, whose reach is short, and one enemy: all three strike within three seconds', () => {
    const { s, foes } = fight('shieldbearers', 24.5, [['armored', 26.6, 9.5]]);
    still(foes);
    const w = watch(s, 8);
    expect(w.allAt).not.toBeNull();
    expect(w.allAt!).toBeLessThanOrEqual(3);
    expect(share(w)).toBeLessThan(0.05);
  });

  it('four spearmen and three armoured raiders in a row on the open road: all four are in melee within two seconds', () => {
    // The owner's picture: the four stood in one clump behind the first of them, with open grass on both sides.
    const { s, foes } = fight('spearmen', 24.5, [['armored', 26.6, 8.9], ['armored', 26.6, 9.5], ['armored', 26.6, 10.1]]);
    still(foes);
    const w = watch(s, 8);
    expect(w.allAt).not.toBeNull();
    expect(w.allAt!).toBeLessThanOrEqual(2);
    expect(share(w)).toBeLessThan(0.05);
    // They spread over the enemies: nobody is left without a blade on him.
    const taken = new Set(soldiersOf(s, SQUAD).map((u) => u.soldier!.targetUnit));
    expect(taken.size).toBe(3);
  });

  it('three shieldbearers, whose reach is short, and three raiders who fight back: every one of them strikes within three seconds', () => {
    const { s } = fight('shieldbearers', 24.5, [['armored', 26.6, 8.9], ['armored', 26.6, 9.5], ['armored', 26.6, 10.1]]);
    const w = watch(s, 6);
    expect(w.allAt).not.toBeNull();
    expect(w.allAt!).toBeLessThanOrEqual(3);
    expect(share(w)).toBeLessThan(0.05);
  });

  it('in the passage between the two barracks, one cell wide: whoever can reach strikes, the rest wait right behind and nobody leaves', () => {
    const { s, foes } = fight('spearmen', 17.5, [['armored', 20.0, 9.5]], [['BA1', 'bowmen']]);
    still(foes);
    const w = watch(s, 8);
    const blades = soldiersOf(s, SQUAD);
    expect(blades.filter((u) => u.attacking).length).toBeGreaterThanOrEqual(1);
    for (const u of blades) expect(Math.hypot(u.x - foes[0].x, u.y - foes[0].y)).toBeLessThan(3.2);
  });

  it('keep a visible distance from each other: half a cell between any two, standing or fighting', () => {
    for (const foes of [[['armored', 26.6, 9.5]], [['armored', 26.6, 8.9], ['armored', 26.6, 9.5], ['armored', 26.6, 10.1]]] as [string, number, number][][]) {
      const f = fight('spearmen', 24.5, foes);
      still(f.foes);
      watch(f.s, 4);
      // Once they have taken their places.
      const w = watch(f.s, 4);
      expect(w.closest).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('do not jitter: once all strike, nobody moves', () => {
    const { s, foes } = fight('spearmen', 24.5, [['armored', 26.6, 8.9], ['armored', 26.6, 9.5], ['armored', 26.6, 10.1]]);
    still(foes);
    watch(s, 5);
    const at = soldiersOf(s, SQUAD).map((u) => [u.x, u.y, u.soldier!.targetUnit]);
    watch(s, 3);
    expect(soldiersOf(s, SQUAD).map((u) => [u.x, u.y, u.soldier!.targetUnit])).toEqual(at);
  });

  it('play the same way twice', () => {
    const run = (): GameState => { const { s } = fight('shieldbearers', 24.5, [['armored', 26.6, 8.9], ['armored', 26.6, 9.5], ['armored', 26.6, 10.1]]); watch(s, 6); return s; };
    expect(run()).toEqual(run());
  });
});
