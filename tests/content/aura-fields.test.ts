/**
 * Two optional fields of an aura, unset in the game: `burnAtMost` — the building burns no more than so
 * many of those inside, the nearest to its walls first, and slows them all — and `slowSpares`, the
 * kinds of enemy its slowing does not take. Kept for the retune of the lands of the march.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  applyCommand, buildingAura, centreOf, createGame, createWorld, footprintOf, spawnEnemy, startNight, step,
  type AuraDef, type Content, type GameState, type UnitState,
} from '../../src/sim';

const withAura = (extra: Partial<AuraDef>): Content => {
  const tower = CONTENT.buildings.tower;
  return { ...CONTENT, buildings: { ...CONTENT.buildings, tower: { ...tower, variants: tower.variants.map((v) => (v.id === 'tartower' ? { ...v, aura: { ...v.aura!, ...extra } } : v)) } } };
};

function field(content: Content) {
  const world = createWorld(content, 'greenford');
  const tower = world.land.spots.filter((x) => x.kind === 'tower')[0].id;
  const s: GameState = createGame(world, { seed: 3, loadout: { perks: ['fortifications'], mutations: [] } });
  s.gold = 9999;
  expect(applyCommand(s, world, { type: 'build', spotId: tower, variantId: 'tartower' })).toEqual({ ok: true });
  startNight(s, world);
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  s.units = s.units.filter((u) => u.kind !== 'king');
  s.king.onField = false;
  s.king.respawnTicks = null;
  const walls = footprintOf(world, tower)!;
  const edge = centreOf(walls).x + walls.w / 2, row = centreOf(walls).y;
  /** An enemy standing so many cells from the walls, a little off the row so that none stands on another. */
  const post = (kind: string, away: number, off = 0): UnitState => {
    const u = spawnEnemy(s, world, kind, 'west');
    Object.assign(u, { x: edge + away + content.units[kind].radius, y: row + off, hp: 100000, maxHp: 100000, speed: 0 });
    return u;
  };
  const steps = (n: number): void => { for (let i = 0; i < n; i += 1) step(s, world); };
  return { s, world, tower, post, steps };
}
const kinds = (u: UnitState): string[] => u.effects.map((e) => e.kind).sort();

describe('the optional fields of an aura', () => {
  it('are set nowhere in the game', () => {
    for (const b of Object.values(CONTENT.buildings)) {
      for (const v of b.variants) {
        expect(v.aura?.burnAtMost, v.id).toBeUndefined();
        expect(v.aura?.slowSpares, v.id).toBeUndefined();
      }
    }
    const f = field(CONTENT);
    const aura = buildingAura(f.s, f.world, f.s.buildings[f.tower])!;
    expect('burnAtMost' in aura).toBe(false);
    expect('slowSpares' in aura).toBe(false);
  });

  it('burnAtMost: the nearest so many burn, and all inside are slowed', () => {
    const f = field(withAura({ burnAtMost: 2 }));
    expect(buildingAura(f.s, f.world, f.s.buildings[f.tower])).toMatchObject({ burnAtMost: 2 });
    const a = f.post('marauder', 0.5), b = f.post('marauder', 1.2, 0.1), c = f.post('marauder', 2.0, -0.1), d = f.post('marauder', 2.6, 0.2);
    f.steps(60);
    expect([a, b, c, d].map(kinds)).toEqual([['burn', 'slow'], ['burn', 'slow'], ['slow'], ['slow']]);
    expect(a.hp).toBeLessThan(100000);
    expect(b.hp).toBeLessThan(100000);
    expect([c.hp, d.hp]).toEqual([100000, 100000]);
  });

  it('burnAtMost: when a burning one is gone, the next nearest takes its place', () => {
    const f = field(withAura({ burnAtMost: 1 }));
    const a = f.post('marauder', 0.5), b = f.post('marauder', 1.5, 0.1);
    f.steps(30);
    expect([kinds(a), kinds(b)]).toEqual([['burn', 'slow'], ['slow']]);
    a.x += 20;
    f.steps(45);
    expect(kinds(a)).toEqual([]);
    expect(kinds(b)).toEqual(['burn', 'slow']);
  });

  it('without burnAtMost everybody inside burns', () => {
    const f = field(CONTENT);
    const all = [f.post('marauder', 0.5), f.post('marauder', 1.2, 0.1), f.post('marauder', 2.0, -0.1), f.post('marauder', 2.6, 0.2)];
    f.steps(60);
    for (const u of all) expect(kinds(u)).toEqual(['burn', 'slow']);
  });

  it('slowSpares: the kinds named burn and are not slowed; the others take both', () => {
    const f = field(withAura({ slowSpares: ['brute'] }));
    expect(buildingAura(f.s, f.world, f.s.buildings[f.tower])).toMatchObject({ slowSpares: ['brute'] });
    const brute = f.post('brute', 1), m = f.post('marauder', 1.5, 1.5);
    f.steps(60);
    expect(kinds(brute)).toEqual(['burn']);
    expect(brute.hp).toBeLessThan(100000);
    expect(kinds(m)).toEqual(['burn', 'slow']);
  });
});
