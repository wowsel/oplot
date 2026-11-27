/**
 * The owner, 2026-10-09: «чтобы армия и башни всегда старались атаковать того кто ближе всего к замку.
 * А то у меня часто были ситуации что враги бьют замок а лучники стреляют вообще хз по кому».
 * Of the enemies a defender can strike now it takes the one with the least left to the castle. The
 * tower's own case is in tests/towers/shots.test.ts; here are the squads and a land of the march.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT as GAME } from '../../src/content';
import {
  applyCommand, castleDistance, createGame, createWorld, drainEvents, spawnEnemy, step,
  type GameEvent, type GameState, type UnitState,
} from '../../src/sim';
import { WORLD, nightWith, post, run, shots, squad } from './helpers';

const unitShots = (events: GameEvent[]) => events.filter((e) => e.type === 'unitShot') as Extract<GameEvent, { type: 'unitShot' }>[];

describe('the one nearest to the castle is struck first', () => {
  // The frozen land: the castle takes the cells (12..13, 7..8), east of everything here.
  it('bowmen shoot the one by the castle\'s side of their range, not the one at their feet; and leave it only for one a cell nearer', () => {
    const s = nightWith(['BA2:bowmen']);
    const [a] = squad(s, 'BA2');
    const atFeet = post(s, 'ram', a.x - 1.5, a.y);
    const ahead = post(s, 'ram', a.x + 3, a.y + 1);
    const first = unitShots(run(s, 1 / 30));
    expect(first.length).toBeGreaterThan(0);
    expect(first.every((e) => e.targetId === ahead.id)).toBe(true);
    // Half a cell nearer to the castle is not worth leaving it for; two cells are.
    const beside = post(s, 'ram', a.x + 3.5, a.y + 1);
    expect(unitShots(run(s, 2)).every((e) => e.targetId === ahead.id)).toBe(true);
    const nearer = post(s, 'ram', a.x + 4.4, a.y + 2);
    const then = unitShots(run(s, 2));
    expect(then.at(-1)!.targetId).toBe(nearer.id);
    expect(then.some((e) => e.targetId === atFeet.id || e.targetId === beside.id)).toBe(false);
  });

  it('a blade takes the one nearest to the castle of those it senses, and looks no further than it did', () => {
    const s = nightWith(['BI1:spearmen']);
    const [a, ...others] = squad(s, 'BI1');
    s.units = s.units.filter((u) => !others.includes(u));
    post(s, 'marauder', a.x - 0.75, a.y);                 // at his elbow, on the far side from the castle
    const ahead = post(s, 'marauder', a.x + 1.85, a.y);   // within his sense of three cells
    post(s, 'marauder', a.x + 3.75, a.y);                 // nearer to the castle than both, and beyond his sense
    step(s, WORLD);
    expect(a.soldier!.targetUnit).toBe(ahead.id);
  });

  it('on a land of the march the road left is what counts: a tower shoots the one on the last stretch, not the one that passes near the castle a loop earlier', () => {
    const world = createWorld(GAME, 'serpentine');
    const s: GameState = createGame(world, { seed: 3, loadout: { perks: [], mutations: [] } });
    s.gold = 999;
    expect(applyCommand(s, world, { type: 'build', spotId: 'T4', variantId: 'arrowtower' })).toEqual({ ok: true });
    expect(applyCommand(s, world, { type: 'startNight' })).toEqual({ ok: true });
    s.spawns = [{ atTick: 1_000_000, gateId: 'northwest', enemy: 'marauder' }];
    const length = world.lanes.get('northwest')!.track.length;
    const place = (x: number, y: number, left: number): UnitState => {
      const u = spawnEnemy(s, world, 'ram', 'northwest');
      Object.assign(u, { x, y, speed: 0 });
      u.enemy!.progress = length - left;
      return u;
    };
    // The road goes west along y = 6.5, down at x = 5.5 and east along y = 10.5 to the castle.
    const loop = place(10.5, 6.5, 18), last = place(7.5, 10.5, 7);
    expect(Math.hypot(loop.x - 14.5, loop.y - 10.5)).toBeLessThan(Math.hypot(last.x - 14.5, last.y - 10.5));
    expect(castleDistance(world, last)).toBeLessThan(castleDistance(world, loop));
    drainEvents(s);
    const events: GameEvent[] = [];
    for (let i = 0; i < 30; i += 1) { step(s, world); events.push(...drainEvents(s)); }
    expect(shots(events).length).toBeGreaterThan(0);
    expect(shots(events).every((e) => e.targetId === last.id)).toBe(true);
  });
});
