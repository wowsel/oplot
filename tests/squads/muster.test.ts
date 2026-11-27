import { describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, SQUAD_SLOTS, createGame, createWorld, defaultPost, footprintOf, fromSave, muster, slotPoint, soldierId, squadOf, toSave,
  type ModDef, type UnitState,
} from '../../src/sim';
import { WORLD, at, battle, build, emptyNight, foe, order, run, squad, withMods } from './helpers';

describe('the squad of a barracks', () => {
  it('is four spearmen, three shieldbearers, four bowmen or three crossbowmen, with the numbers of the design', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BI2:shieldbearers', 'BA1:bowmen', 'BA2:crossbowmen']);
    const of = (spotId: string) => squad(s, spotId).map((u) => [u.kind, u.side, u.hp, u.maxHp, u.damage, u.speed]);
    expect(of('BI1')).toEqual(Array(4).fill(['spearman', 'ally', 70, 70, 8, 2.1]));
    expect(of('BI2')).toEqual(Array(3).fill(['shieldbearer', 'ally', 160, 160, 5, 1.8]));
    expect(of('BA1')).toEqual(Array(4).fill(['bowman', 'ally', 30, 30, 6, 2.1]));
    expect(of('BA2')).toEqual(Array(3).fill(['crossbowman', 'ally', 35, 35, 14, 1.9]));
    expect(s.units).toHaveLength(1 + 14);
  });

  it('appears with its barracks, by a post beside it on the side of the lane, each soldier at a place of its own', () => {
    const s = battle();
    expect(s.squads).toEqual({});
    build(s, ['BI1:spearmen']);
    expect(s.squads).toEqual({ BI1: { post: { x: 4.5, y: 8.5 }, mode: 'hold' } });
    expect(squad(s, 'BI1').map(at)).toEqual([[4.15, 8.15], [4.85, 8.15], [4.15, 8.85], [4.85, 8.85]]);
    expect(squad(s, 'BI1')[0]).toMatchObject({
      cooldown: 0, attacking: false, effects: [], enemy: null, soldier: { squad: 'BI1', slot: 0, targetUnit: null },
    });
    // Blades stand between their barracks and the lane, shooters behind theirs.
    build(s, ['BI2:shieldbearers', 'BA1:bowmen', 'BA2:crossbowmen']);
    for (const [spotId, post] of [['BI2', [19.5, 6.5]], ['BA1', [19.5, 10.5]], ['BA2', [4.5, 4.5]]] as const) {
      expect(defaultPost(s, WORLD, spotId)).toEqual({ x: post[0], y: post[1] });
      expect(s.squads[spotId].post).toEqual({ x: post[0], y: post[1] });
    }
  });

  it('has ids below zero that never change and never meet an enemy\'s', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:crossbowmen']);
    const ids = squad(s, 'BI1').map((u) => u.id);
    expect(ids).toEqual([0, 1, 2, 3].map((slot) => soldierId(WORLD, 'BI1', slot)));
    expect(new Set(s.units.map((u) => u.id)).size).toBe(s.units.length);
    expect(Math.max(...s.units.filter((u) => u.soldier).map((u) => u.id))).toBeLessThan(0);
    emptyNight(s);
    expect(foe(s, 'marauder', 'east', 2).id).toBe(1);
    run(s, 1);
    expect(squad(s, 'BI1').map((u) => u.id)).toEqual(ids);
  });

  it('has no id for a spot the land does not have, nor for a place a squad does not have', () => {
    expect(() => soldierId(WORLD, 'nowhere', 0)).toThrow('no soldier 0 at nowhere');
    expect(() => soldierId(WORLD, 'BI1', SQUAD_SLOTS)).toThrow();
    expect(() => soldierId(WORLD, 'BI1', -1)).toThrow();
  });

  it('never stands where something may be built: by a pass, the places in the wall\'s cells are left out', () => {
    const inWall = (p: { x: number; y: number }): boolean => {
      const r = footprintOf(WORLD, 'W2')!;
      return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
    };
    const post = { x: 19.5, y: 8.5 };                     // the cell east of the east pass
    const places = [0, 1, 2, 3, 4, 5, 6].map((slot) => slotPoint(WORLD, post, slot));
    expect(places.some(inWall)).toBe(false);
    expect(new Set(places.map((p) => `${p.x} ${p.y}`)).size).toBe(7);
    // The fifth place would be (18.45, 8.5), in the wall: the soldier takes the next one.
    expect(slotPoint(WORLD, post, 4)).toEqual({ x: 19.5 + 1.5 * 0.7, y: 8.5 });
    // With seven places for eight soldiers the last shares the first one's.
    expect(slotPoint(WORLD, post, 7)).toEqual(slotPoint(WORLD, post, 0));
  });

  it('is mustered again without a change: the post it was given and a soldier on its way stay as they are', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA2:bowmen']);
    s.squads.BI1.post = { x: 9.5, y: 8.5 };
    squad(s, 'BI1')[1].x = 7.25;                          // on its way to the new post
    const before = JSON.parse(JSON.stringify(s));
    muster(s, WORLD);
    expect(s).toEqual(before);
    build(s, [], 2);
    order(s, { type: 'upgrade', spotId: 'BI1' });
    expect(s.squads.BI1.post).toEqual({ x: 9.5, y: 8.5 });
    expect(squad(s, 'BI1')[1].x).toBe(7.25);
    expect(at(squad(s, 'BI1')[4])).toEqual([8.45, 8.5]);  // the new soldier appears by the post the squad has now
  });

  it('leaves alone a soldier that belongs to no barracks', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    const lone: UnitState = { ...JSON.parse(JSON.stringify(squad(s, 'BI1')[0])), id: -1000, soldier: { squad: 'militia', slot: 0, targetUnit: null } };
    s.squads.militia = { post: { x: 12.5, y: 10.5 }, mode: 'hold' };
    s.units.push(lone);
    build(s, ['BA2:bowmen']);
    emptyNight(s);
    expect(s.units.map((u) => u.id)).toContain(-1000);
    expect(squad(s, 'militia')).toEqual([lone]);
    expect(Math.min(...WORLD.land.spots.map((spot) => soldierId(WORLD, spot.id, SQUAD_SLOTS - 1)))).toBeGreaterThan(-1000);
  });

  it('is nobody for a building that is not a barracks', () => {
    const s = battle();
    build(s, ['M1:windmill', 'T1:arrowtower', 'W1:wall', 'R1:goldmine']);
    for (const b of Object.values(s.buildings)) expect(squadOf(s, WORLD, b), b.spotId).toBeNull();
    expect(s.units).toHaveLength(1);
    expect(s.squads).toEqual({});
  });

  it('gains a soldier with every level, and a quarter and a half of health and damage', () => {
    const s = battle();
    build(s, ['BI1:spearmen'], 2);
    expect(squad(s, 'BI1').map((u) => [u.maxHp, u.hp, u.damage])).toEqual(Array(5).fill([88, 88, 10]));
    expect(at(squad(s, 'BI1')[4])).toEqual([3.45, 8.5]);
    build(s, [], 3);
    order(s, { type: 'upgrade', spotId: 'BI1' });
    expect(squad(s, 'BI1').map((u) => [u.maxHp, u.hp, u.damage])).toEqual(Array(6).fill([105, 105, 12]));
    expect(squadOf(s, WORLD, s.buildings.BI1)).toMatchObject({ size: 6, maxHp: 105, damage: 12, speed: 2.1 });
  });

  it('takes what modifiers make of its soldiers', () => {
    const mods: Record<string, ModDef> = {
      bakery: { id: 'bakery', stats: [{ stat: 'unit.maxHp', op: 'mul', value: 1.15, only: { units: ['spearman', 'bowman'] } }] },
    };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: ['bakery'], mutations: [] } });
    s.gold = 999;
    build(s, ['BI1:spearmen', 'BI2:shieldbearers'], 1, world);
    expect(squad(s, 'BI1')[0].maxHp).toBe(81);            // 70 × 1.15, rounded
    expect(squad(s, 'BI2')[0].maxHp).toBe(160);
  });
});

describe('the morning', () => {
  it('brings the fallen back to their places and heals the rest where they stand', () => {
    const s = battle();
    build(s, ['BI1:spearmen']);
    emptyNight(s);
    const [a, b, c] = squad(s, 'BI1');
    a.hp = 0;                                             // falls
    b.hp = 12;
    c.x = 5.5; c.y = 7.5;
    s.spawns = [];
    const m = foe(s, 'marauder', 'east', 1);
    m.hp = 0;                                             // the night ends on the next step
    run(s, 1 / 30);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    const now = squad(s, 'BI1');
    expect(now.map((u) => u.hp)).toEqual([70, 70, 70, 70]);
    expect(at(now[0])).toEqual([4.15, 8.15]);             // back at its place
    expect(Math.hypot(now[2].x - 5.5, now[2].y - 7.5)).toBeLessThan(0.2);   // where the night left it: it walks home by itself
    expect(s.units.map((u) => u.id)).toEqual([0, -81, -82, -83, -84]);
  });

  it('leaves a squad off the field while its barracks lies in ruins, and has it back after the repair', () => {
    const mods: Record<string, ModDef> = { harsh: { id: 'harsh', flags: ['allBuildingsRuin'] } };
    const world = createWorld(withMods(mods), 'greenford');
    const s = createGame(world, { seed: 1, loadout: { perks: [], mutations: ['harsh'] } });
    s.gold = 999;
    build(s, ['BI1:spearmen'], 1, world);
    emptyNight(s, world);
    s.buildings.BI1.hp = 0;
    s.buildings.BI1.destroyedTonight = true;
    expect(squad(s, 'BI1')).toHaveLength(4);              // the squad fights on through the night
    s.spawns = [];
    foe(s, 'marauder', 'east', 1, world).hp = 0;
    run(s, 1 / 30, world);
    expect(s.buildings.BI1.ruined).toBe(true);
    expect(squad(s, 'BI1')).toEqual([]);
    order(s, { type: 'repair', spotId: 'BI1' }, world);
    expect(squad(s, 'BI1')).toHaveLength(4);
  });
});

describe('a loaded battle', () => {
  it('finds every squad at its post, in full number', () => {
    const s = battle();
    build(s, ['BI1:spearmen', 'BA1:bowmen'], 2);
    squad(s, 'BI1')[0].x = 9.5;
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), CONTENT)!;
    expect(squad(loaded, 'BI1').map(at)).toEqual([[4.15, 8.15], [4.85, 8.15], [4.15, 8.85], [4.85, 8.85], [3.45, 8.5]]);
    expect(squad(loaded, 'BA1')).toHaveLength(5);
    expect(loaded.squads).toEqual(s.squads);
    expect(loaded.buildings[CASTLE_SPOT].level).toBe(2);
  });
});

describe('the data of the squads', () => {
  it('names soldiers that exist, are the player\'s, and fit into the places a squad has', () => {
    const fastest = Math.max(...Object.values(CONTENT.units).filter((u) => u.side === 'enemy').map((u) => u.speed));
    for (const kind of ['archers', 'infantry'] as const) {
      for (const v of CONTENT.buildings[kind].variants.filter((x) => !x.locked)) {
        const unit = CONTENT.units[v.squad!.unit];
        expect(unit, v.id).toBeDefined();
        expect([unit.side, unit.behaviour], v.id).toEqual(['ally', undefined]);
        expect(v.squad!.size + 2, v.id).toBeLessThanOrEqual(SQUAD_SLOTS);
        // A shooter's arrow must not fall behind the fastest enemy.
        if (kind === 'archers') expect(unit.attack.projectileSpeed!, v.id).toBeGreaterThan(fastest);
        else expect(unit.attack.projectileSpeed, v.id).toBeUndefined();
      }
    }
  });

  it('gives squads to barracks only', () => {
    for (const def of Object.values(CONTENT.buildings)) {
      if (def.kind !== 'archers' && def.kind !== 'infantry') for (const v of def.variants) expect(v.squad, v.id).toBeUndefined();
    }
  });

  it('marks the hound as fast and the ram as a siege engine', () => {
    expect(CONTENT.units.hound.traits).toEqual(['fast']);
    expect(CONTENT.units.ram.traits).toEqual(['siege']);
    expect(CONTENT.units.shieldbearer.taunt).toBe(2.5);
  });
});
