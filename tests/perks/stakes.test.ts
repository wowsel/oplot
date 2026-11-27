/** Plan 15: «Колья» — the wall hurts whoever strikes it. */
import { describe, expect, it } from 'vitest';
import { STR } from '../../src/content';
import { STAKES } from '../../src/content/perks/stakes';
import { PERKS } from '../../src/content/perks';
import {
  CASTLE_SPOT, applyCommand, createGame, createWorld, drainEvents, hitBuilding, spawnEnemy, step,
  type GameEvent, type GameState, type ModDef, type UnitState,
} from '../../src/sim';
import { CONTENT } from '../fixture';
import { WORLD, battle, foe, quiet } from './fixtures';

const BUILT: [string, string][] = [['W1', 'wall'], ['T1', 'arrowtower'], ['M1', 'windmill']];
const blow = (s: GameState, u: UnitState, spotId: string): void => hitBuilding(s, WORLD, spotId, 10, 'normal', { unitId: u.id, via: 'attack' });
/** A night with the wall at the level asked for. */
function at(level: number, perks = ['stakes']): GameState {
  const s = battle(perks, BUILT);
  // The level is set by hand: an upgrade would ask for the castle's.
  s.buildings.W1.level = level as 1 | 2 | 3;
  return quiet(s);
}

describe('«Колья»', () => {
  it('take two, three and four health off a marauder that strikes a wall of the first, second and third level', () => {
    for (const [level, lost] of [[1, 2], [2, 3], [3, 4]] as const) {
      const s = at(level);
      const m = foe(s, 'marauder', 6, 7, 30);
      blow(s, m, 'W1');
      expect(m.hp, `level ${level}`).toBe(30 - lost);
    }
  });

  it('pierce: heavy armour takes thirteen tenths of it', () => {
    const s = at(1);
    const a = foe(s, 'armored', 6, 7, 100);
    blow(s, a, 'W1');
    expect(a.hp).toBeCloseTo(100 - 2.6, 9);
  });

  it('leave the blow on the wall as it was', () => {
    const plain = at(1, []), s = at(1);
    blow(plain, foe(plain, 'marauder', 6, 7), 'W1');
    blow(s, foe(s, 'marauder', 6, 7), 'W1');
    expect(s.buildings.W1.hp).toBe(plain.buildings.W1.hp);
    expect(s.buildings.W1.hp).toBe(295);
  });

  it('are on walls only: a blow on a tower, a mill or the castle hurts nobody', () => {
    const s = at(1);
    const m = foe(s, 'marauder', 6, 7, 30);
    for (const spotId of ['T1', 'M1', CASTLE_SPOT]) blow(s, m, spotId);
    expect(m.hp).toBe(30);
  });

  it('kill a marauder with two health left: the death names the perk and is told of once', () => {
    const told: string[] = [];
    const spy: ModDef = { id: 'spy', kind: 'perk', onUnitDied: (_ctx, unit, source) => { told.push(`${unit.kind}:${source.modId}:${source.via}`); } };
    const world = createWorld({ ...CONTENT, mods: { ...PERKS, spy } }, 'greenford');
    const s = createGame(world, { seed: 5, loadout: { perks: ['stakes', 'spy'], mutations: [] } });
    s.gold = 9999;
    expect(applyCommand(s, world, { type: 'build', spotId: 'W1', variantId: 'wall' })).toEqual({ ok: true });
    expect(applyCommand(s, world, { type: 'startNight' })).toEqual({ ok: true });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    const m = spawnEnemy(s, world, 'marauder', 'west');
    m.x = 6; m.y = 7; m.hp = 2;
    drainEvents(s);
    hitBuilding(s, world, 'W1', 10, 'normal', { unitId: m.id, via: 'attack' });
    expect(m.hp).toBe(0);
    const died = (events: GameEvent[]) => events.filter((e) => e.type === 'unitDied');
    expect(died(drainEvents(s))).toEqual([{ type: 'unitDied', unitId: m.id, kind: 'marauder', x: 6, y: 7, source: { modId: 'stakes', via: 'effect' } }]);
    // A second blow of the dead one hurts nobody and tells nothing.
    hitBuilding(s, world, 'W1', 10, 'normal', { unitId: m.id, via: 'attack' });
    expect(died(drainEvents(s))).toEqual([]);
    step(s, world);
    expect(told).toEqual(['marauder:stakes:effect']);
    expect(s.units.find((u) => u.id === m.id)).toBeUndefined();
  });

  it('let a blow that names no unit through as it is', () => {
    const s = at(1);
    const m = foe(s, 'marauder', 6, 7, 30);
    hitBuilding(s, WORLD, 'W1', 10, 'normal', { via: 'effect' });
    hitBuilding(s, WORLD, 'W1', 10, 'normal', { spotId: 'T1', via: 'attack' });
    expect(m.hp).toBe(30);
    expect(s.buildings.W1.hp).toBe(290);
  });

  it('do not turn a hound on anybody', () => {
    const s = at(1);
    const h = foe(s, 'hound', 6, 7, 18);
    blow(s, h, 'W1');
    expect(h.hp).toBe(16);
    expect(h.enemy!.provokedBy).toBeNull();
  });

  it('do nothing without the perk', () => {
    const s = at(1, []);
    const m = foe(s, 'marauder', 6, 7, 30);
    blow(s, m, 'W1');
    expect(m.hp).toBe(30);
  });

  it('wear down marauders that really come and strike the wall in a night', () => {
    const s = at(1);
    s.units = s.units.filter((u) => u.side === 'enemy');
    s.king.onField = false; s.king.respawnTicks = null;
    const m = foe(s, 'marauder', 5.5, 7.5, 1000);
    let hurt = 0;
    for (let i = 0; i < 600; i += 1) {
      step(s, WORLD);
      for (const e of drainEvents(s)) if (e.type === 'unitHit' && e.unitId === m.id && e.source.modId === 'stakes') hurt += e.amount;
    }
    expect(hurt).toBeGreaterThanOrEqual(2 * 5);
    expect(m.hp).toBe(1000 - hurt);
  });

  it('say their numbers to the player', () => {
    const [a, b, c] = STAKES.damage;
    expect(STR['perk.stakes.desc']).toContain(`${a} пробивных урона (${b} и ${c} на уровнях 2 и 3)`);
  });
});
