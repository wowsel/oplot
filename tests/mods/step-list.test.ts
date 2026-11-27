/** Plan 14, part A: the list of the modifiers in force is built once a step of the night and handed down. */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, activeMods, applyCommand, buildingAttack, createGame, createWorld, damageBuilding, damageUnit, inForce, interceptBuildingDamage, kingOf,
  kingWeapon, maxHp, spawnEnemy, stat, statIn, step, unitStats,
  type Content, type GameState, type ModDef, type World,
} from '../../src/sim';

/** A perk cut from the banner and the masons: it has a say in numbers and in every blow. */
const WATCH: ModDef = {
  id: 'watch',
  kind: 'perk',
  stats: [{ stat: 'building.maxHp', op: 'mul', value: 1.4, only: { kinds: ['wall', 'tower'] } }, { stat: 'unit.damage', op: 'mul', value: 1.1, only: { side: 'ally' } }],
  beforeUnitDamage: (_ctx, hit) => hit.amount,
  beforeBuildingDamage: (_ctx, hit) => hit.amount,
};

/** The content with its modifiers behind a counter of how often the perk is looked up. */
function counted(): { content: Content; reads: () => number; reset: () => void } {
  let reads = 0;
  const mods = new Proxy<Record<string, ModDef>>({ watch: WATCH }, { get: (target, key, receiver) => { if (key === 'watch') reads += 1; return Reflect.get(target, key, receiver) as unknown; } });
  return { content: { ...CONTENT, mods }, reads: () => reads, reset: () => { reads = 0; } };
}

/** A night with `enemies` marauders around the king and a squad beside him, no more to come. */
function fight(content: Content, enemies: number): { s: GameState; world: World } {
  const world = createWorld(content, 'greenford');
  const s = createGame(world, { seed: 3, loadout: { perks: ['watch'], mutations: [] } });
  s.gold = 999;
  for (const cmd of [{ type: 'build', spotId: 'BI1', variantId: 'spearmen' }, { type: 'build', spotId: 'T2', variantId: 'arrowtower' }, { type: 'startNight' }] as const) {
    expect(applyCommand(s, world, cmd)).toEqual({ ok: true });
  }
  s.spawns = [];
  const king = kingOf(s)!;
  for (let i = 0; i < enemies; i += 1) {
    const u = spawnEnemy(s, world, 'marauder', 'west');
    u.x = king.x - 2 + (i % 10) * 0.4; u.y = king.y - 1 + Math.floor(i / 10) * 0.4;
    u.maxHp = 100000; u.hp = 100000;
  }
  return { s, world };
}

describe('the list of a step', () => {
  it('is built once a step, however many units fight', () => {
    const perStep = (enemies: number): number => {
      const { content, reads, reset } = counted();
      const { s, world } = fight(content, enemies);
      // The first steps bring everyone to blows; then thirty steps of fighting are counted.
      for (let i = 0; i < 30; i += 1) step(s, world);
      expect(s.phase).toBe('night');
      reset();
      for (let i = 0; i < 30; i += 1) step(s, world);
      expect(s.phase).toBe('night');
      return reads() / 30;
    };
    const few = perStep(5), many = perStep(50);
    expect(few).toBe(1);
    expect(many).toBe(1);
  });

  it('gives the same answers as a list built for the question', () => {
    const { content } = counted();
    const { s, world } = fight(content, 5);
    const mods = activeMods(s, world);
    const tower = s.buildings.T2, castle = s.buildings[CASTLE_SPOT];
    expect(maxHp(s, world, tower, mods)).toBe(maxHp(s, world, tower));
    expect(maxHp(s, world, tower)).toBe(Math.round(CONTENT.buildings.tower.hp[0] * 1.4));
    expect(maxHp(s, world, castle, mods)).toBe(maxHp(s, world, castle));
    expect(buildingAttack(s, world, tower, mods)).toEqual(buildingAttack(s, world, tower));
    const spearman = CONTENT.units.spearman;
    expect(unitStats(s, world, spearman, spearman.attack, mods)).toEqual(unitStats(s, world, spearman));
    expect(kingWeapon(s, world, CONTENT.king!, mods)).toEqual(kingWeapon(s, world, CONTENT.king!));
    expect(statIn(mods, 'building.maxHp', 100, tower)).toBe(stat(s, world, 'building.maxHp', 100, tower));
    // A blow through the step's list and one through a list of its own take the same.
    const [a, b] = s.units.filter((u) => u.side === 'enemy');
    damageUnit(s, world, a.id, 7, 'normal', { via: 'effect' }, mods);
    damageUnit(s, world, b.id, 7, 'normal', { via: 'effect' });
    expect(a.hp).toBe(b.hp);
    expect(interceptBuildingDamage(s, world, { building: tower, amount: 9, source: { via: 'effect' } }, mods)).toBe(9);
  });

  it('gives every modifier one context, with its id and the list itself', () => {
    const { content } = counted();
    const { s, world } = fight(content, 1);
    const mods = activeMods(s, world);
    expect(mods[0].ctx).toMatchObject({ modId: 'watch', owner: null });
    expect(mods[0].ctx!.mods).toBe(mods);
    expect(mods[0].ctx!.state).toBe(s);
  });
});

describe('the variant of a building that fell after the list was built', () => {
  // A mill whose variant halves every blow on a building and adds to the walls' health while it stands.
  const SHRINE: ModDef = {
    id: 'variant.shrine',
    stats: [{ stat: 'building.maxHp', op: 'add', value: 50, only: { kinds: ['wall'] } }],
    flags: ['unlock.bakery'],
    beforeBuildingDamage: (_ctx, hit) => hit.amount / 2,
  };
  const mill = CONTENT.buildings.mill;
  const content: Content = { ...CONTENT, buildings: { ...CONTENT.buildings, mill: { ...mill, variants: [...mill.variants, { id: 'shrine', mod: SHRINE }] } } };
  const world = createWorld(content, 'greenford');

  it('has no say later in the same step: its hook is not asked and its numbers do not count', () => {
    const s = createGame(world, { seed: 1 });
    s.gold = 999;
    for (const cmd of [{ type: 'build', spotId: 'M1', variantId: 'shrine' }, { type: 'build', spotId: 'W1', variantId: 'wall' }, { type: 'startNight' }] as const) {
      expect(applyCommand(s, world, cmd)).toEqual({ ok: true });
    }
    const mods = activeMods(s, world);
    const wall = s.buildings.W1, shrine = s.buildings.M1;
    expect([...inForce(mods)].map((m) => m.def.id)).toContain('variant.shrine');
    const full = wall.hp;
    expect(maxHp(s, world, wall, mods)).toBe(CONTENT.buildings.wall.hp[0] + 50);
    // While the shrine stands a blow of 20 takes 10.
    damageBuilding(s, world, 'W1', 20, { via: 'effect' }, mods);
    expect(wall.hp).toBe(full - 10);
    // The shrine falls; the list is the same one.
    shrine.hp = 0;
    expect([...inForce(mods)].map((m) => m.def.id)).not.toContain('variant.shrine');
    damageBuilding(s, world, 'W1', 20, { via: 'effect' }, mods);
    expect(wall.hp).toBe(full - 30);
    expect(maxHp(s, world, wall, mods)).toBe(CONTENT.buildings.wall.hp[0]);
    expect(maxHp(s, world, wall, mods)).toBe(maxHp(s, world, wall));
    // The list was not rebuilt: the fallen one is still in it, only passed over.
    expect(mods.map((m) => m.def.id)).toContain('variant.shrine');
  });
});
