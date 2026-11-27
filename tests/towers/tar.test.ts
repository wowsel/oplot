/**
 * Plan 33, step 1: what the sim needs for a tar tower that slows and does not kill. The aura's form on
 * a land of the march (`AuraDef.march`), the slowing by the building's level, «covered in tar»
 * (`exposePct`, the `tarred` effect) and the way of those that fly (`LaneDef.flight`). The numbers
 * are this file's own: nothing of the game's content has them yet.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  CASTLE_SPOT, applyCommand, buildingAttack, buildingAura, centreOf, createGame, createWorld, damageUnit, distanceToPolyline, footprintOf, launch, shotOf, spawnEnemy, startNight, step, tar,
  type AuraDef, type Content, type DotEffect, type GameState, type UnitState, type World,
} from '../../src/sim';

const MARCH: AuraDef['march'] = { radius: 2.5, slowMul: [0.6, 0.55, 0.5], burnDps: [1, 1, 1], exposePct: [25, 35, 50] };
const withAura = (extra: Partial<AuraDef>, lands: Content['lands'] = CONTENT.lands): Content => {
  const tower = CONTENT.buildings.tower;
  return { ...CONTENT, lands, buildings: { ...CONTENT.buildings, tower: { ...tower, variants: tower.variants.map((v) => (v.id === 'tartower' ? { ...v, aura: { ...v.aura!, ...extra } } : v)) } } };
};

/** A night nobody comes to, with a tar tower of this level on the land's first tower spot and the king away. */
function field(content: Content, landId: string, level = 1) {
  const world = createWorld(content, landId);
  const tower = world.land.spots.filter((x) => x.kind === 'tower')[0].id;
  const s: GameState = createGame(world, { seed: 3, loadout: { perks: ['fortifications'], mutations: [] } });
  s.gold = 9999;
  expect(applyCommand(s, world, { type: 'build', spotId: tower, variantId: 'tartower' })).toEqual({ ok: true });
  // The level as it would stand after the upgrades: the castle's level is not this file's matter.
  s.buildings[tower].level = level as 1 | 2 | 3;
  startNight(s, world);
  const gate = world.land.gates[0].id;
  s.spawns = [{ atTick: 1_000_000, gateId: gate, enemy: 'marauder' }];
  s.units = s.units.filter((u) => u.kind !== 'king');
  s.king.onField = false;
  s.king.respawnTicks = null;
  const walls = footprintOf(world, tower)!;
  const edge = centreOf(walls).x + walls.w / 2, row = centreOf(walls).y;
  const post = (kind: string, away: number, off = 0): UnitState => {
    const u = spawnEnemy(s, world, kind, gate);
    Object.assign(u, { x: edge + away + content.units[kind].radius, y: row + off, hp: 100000, maxHp: 100000, speed: 0 });
    return u;
  };
  const steps = (n: number): void => { for (let i = 0; i < n; i += 1) step(s, world); };
  return { s, world, tower, post, steps };
}
const kinds = (u: UnitState): string[] => u.effects.map((e) => e.kind).sort();

describe('the aura\'s form on a land of the march', () => {
  it('takes the place of the aura\'s own numbers there and nowhere else; the slowing may be written by level', () => {
    const content = withAura({ march: MARCH });
    const plain = field(content, 'greenford', 2), march = field(content, 'serpentine', 2);
    expect(buildingAura(plain.s, plain.world, plain.s.buildings[plain.tower])).toEqual(buildingAura(field(CONTENT, 'greenford', 2).s, plain.world, plain.s.buildings[plain.tower]));
    expect(buildingAura(march.s, march.world, march.s.buildings[march.tower])).toMatchObject({ radius: 2.5, slowMul: 0.55, dps: 1, exposePct: 35 });
    const third = field(content, 'serpentine', 3);
    expect(buildingAura(third.s, third.world, third.s.buildings[third.tower])).toMatchObject({ slowMul: 0.5, exposePct: 50 });
    // The linger is the aura's own: the form did not name it.
    expect(buildingAura(march.s, march.world, march.s.buildings[march.tower])!.lingerTicks).toBe(buildingAura(plain.s, plain.world, plain.s.buildings[plain.tower])!.lingerTicks);
  });

  it('the game\'s own tar tower has no «covered in tar» on a land with walls', () => {
    const f = field(CONTENT, 'greenford');
    expect('exposePct' in buildingAura(f.s, f.world, f.s.buildings[f.tower])!).toBe(false);
    const a = f.post('marauder', 1);
    f.steps(30);
    expect(kinds(a)).toEqual(['burn', 'slow']);
  });
});

describe('covered in tar', () => {
  it('is on everybody on the ground within the aura and a second after, by the radius of the form; one that flies is not slowed, does not burn and is not covered', () => {
    const f = field(withAura({ march: MARCH }), 'serpentine');
    const near = f.post('marauder', 2.3), far = f.post('marauder', 2.8, 0.1), bat = f.post('bat', 1, 0.2);
    f.steps(30);
    expect([kinds(near), kinds(far), kinds(bat)]).toEqual([['burn', 'slow', 'tarred'], [], []]);
    expect(bat.hp).toBe(100000);
    near.x += 20;
    f.steps(29);
    expect(kinds(near)).toContain('tarred');
    f.steps(3);
    expect(kinds(near)).toEqual([]);
  });

  it('adds its share to the shots of buildings — a tower\'s, the castle\'s — and to nothing else: not the burning, a perk, a soldier or the king', () => {
    const f = field(withAura({}), 'serpentine');
    const taken = (source: Parameters<typeof damageUnit>[5], covered: boolean): number => {
      const u = f.post('marauder', 8);
      if (covered) tar(u, 30, 35);
      return damageUnit(f.s, f.world, u.id, 100, 'normal', source);
    };
    const plain = taken({ spotId: f.tower, via: 'attack' }, false);
    expect(taken({ spotId: f.tower, via: 'attack' }, true)).toBeCloseTo(plain * 1.35, 9);
    expect(taken({ spotId: CASTLE_SPOT, via: 'attack' }, true)).toBeCloseTo(plain * 1.35, 9);
    for (const source of [{ spotId: f.tower, via: 'effect' }, { modId: 'stakes', via: 'effect' }, { unitId: -1, via: 'attack' }, { unitId: 0, via: 'attack' }, { unitId: 0, via: 'ability' }] as const) {
      expect(taken(source, true), JSON.stringify(source)).toBe(plain);
    }
  });

  it('does not add up: the greater share is the one that counts, an equal one lengthens the time, a lesser does nothing', () => {
    const f = field(withAura({}), 'serpentine');
    const u = f.post('marauder', 8);
    tar(u, 30, 35);
    tar(u, 10, 25);
    expect(u.effects).toEqual([{ kind: 'tarred', ticksLeft: 30, pct: 35 }]);
    tar(u, 40, 35);
    expect(u.effects).toEqual([{ kind: 'tarred', ticksLeft: 40, pct: 35 }]);
    tar(u, 5, 50);
    expect(u.effects).toEqual([{ kind: 'tarred', ticksLeft: 5, pct: 50 }]);
  });

  it('one stone of a catapult takes more off the covered than off the one beside it in the same circle', () => {
    const f = field(withAura({}), 'serpentine');
    const a = f.post('marauder', 8), b = f.post('marauder', 8.4, 0.1);
    tar(a, 300, 35);
    const stone = CONTENT.buildings.tower.variants.find((v) => v.id === 'catapult')!.attack!;
    expect(launch(f.s, f.world, { ...stone, source: { spotId: f.tower, via: 'attack' }, from: { x: a.x - 4, y: a.y } }, a)).not.toBeNull();
    f.steps(60);
    const lostA = 100000 - a.hp, lostB = 100000 - b.hp;
    expect(lostB).toBeGreaterThan(0);
    expect(lostA).toBeCloseTo(lostB * 1.35, 6);
  });
});

describe('stones of fire', () => {
  const stone = CONTENT.buildings.tower.variants.find((v) => v.id === 'catapult')!.attack!;
  const withFire = (ignite: NonNullable<typeof stone.ignite>): Content => {
    const tower = CONTENT.buildings.tower;
    return { ...CONTENT, buildings: { ...CONTENT.buildings, tower: { ...tower, variants: tower.variants.map((v) => (v.id === 'catapult' ? { ...v, attack: { ...v.attack!, ignite, march: undefined } } : v)) } } };
  };
  /** A night with a catapult of this level on the first tower spot, and a stone thrown from it at `a`. */
  function thrown(content: Content, level: number) {
    const world = createWorld(content, 'serpentine');
    const spot = world.land.spots.filter((x) => x.kind === 'tower')[0].id;
    const s: GameState = createGame(world, { seed: 3 });
    s.gold = 9999;
    expect(applyCommand(s, world, { type: 'build', spotId: spot, variantId: 'catapult' })).toEqual({ ok: true });
    s.buildings[spot].level = level as 1 | 2 | 3;
    startNight(s, world);
    const gate = world.land.gates[0].id;
    s.spawns = [{ atTick: 1_000_000, gateId: gate, enemy: 'marauder' }];
    s.units = s.units.filter((u) => u.kind !== 'king');
    s.king.onField = false;
    s.king.respawnTicks = null;
    // Far from the catapult: it throws nothing of its own in this test.
    const post = (kind: string, x: number, y: number): UnitState => Object.assign(spawnEnemy(s, world, kind, gate), { x, y, hp: 100000, maxHp: 100000, speed: 0 });
    const loose = (at: UnitState): void => { expect(launch(s, world, { ...stone, source: { spotId: spot, via: 'attack' }, from: { x: at.x - 4, y: at.y } }, at)).not.toBeNull(); };
    const steps = (n: number): void => { for (let i = 0; i < n; i += 1) step(s, world); };
    return { s, world, spot, post, loose, steps };
  }
  const burning = (u: UnitState): DotEffect | undefined => u.effects.find((e): e is DotEffect => e.kind === 'burn');
  const FIRE = { dps: [0, 10, 16] as const, sec: 4, damageType: 'normal' as const };

  it('the game\'s catapult throws them from its second level, and nothing is tarred on a land with walls', () => {
    // Its own shot has no fire; the form for a land of the march has: none at the first level, then more — and it goes through armour.
    expect(stone.ignite).toBeUndefined();
    expect(stone.march).toEqual({ damage: 10, ignite: { dps: [0, 10, 16], sec: 4, damageType: 'piercing', spread: 0.8 } });
    const aura = CONTENT.buildings.tower.variants.find((v) => v.id === 'tartower')!.aura!;
    expect([aura.tarSec, aura.exposePct]).toEqual([undefined, undefined]);
    expect(aura.march).toEqual({ radius: 2.5, slowMul: [0.6, 0.55, 0.5], burnDps: [0, 0, 0], tarSec: 2.5 });
  });

  it('set alight every tarred enemy the stone hits, for so many seconds, by the catapult\'s level; the one not tarred takes the stone and no fire', () => {
    for (const [level, dps] of [[1, 0], [2, 10], [3, 16]] as const) {
      const f = thrown(withFire(FIRE), level);
      const a = f.post('marauder', 20, 16), b = f.post('marauder', 20.5, 16.1), far = f.post('marauder', 23, 16);
      tar(a, 300, 0);
      tar(far, 300, 0);
      f.loose(a);
      f.steps(40);
      expect([burning(a)?.dps, burning(b)?.dps, burning(far)?.dps], `level ${level}`).toEqual([dps > 0 ? dps : undefined, undefined, undefined]);
      if (dps > 0) expect(burning(a)).toMatchObject({ damageType: 'normal', source: { spotId: f.spot, via: 'effect' } });
      // Both took the stone itself; the one alight loses more as it burns.
      expect(100000 - b.hp).toBeGreaterThan(0);
      f.steps(120);
      expect(burning(a)).toBeUndefined();
      if (dps > 0) expect((100000 - a.hp) - (100000 - b.hp)).toBeCloseTo(dps * 4, -1);
    }
  });

  it('a second stone renews the fire and does not add to it', () => {
    const f = thrown(withFire(FIRE), 2);
    const a = f.post('marauder', 20, 16);
    tar(a, 3000, 0);
    f.loose(a);
    f.steps(40);
    f.loose(a);
    f.steps(40);
    expect(a.effects.filter((e) => e.kind === 'burn')).toHaveLength(1);
    expect(burning(a)!.dps).toBe(10);
  });

  it('with a spread the fire goes from one alight to the tarred beside it and on from them, and never to one that is not tarred or that flies', () => {
    const f = thrown(withFire({ ...FIRE, spread: 0.8 }), 2);
    const a = f.post('marauder', 20, 16), next = f.post('marauder', 21.4, 16), on = f.post('marauder', 22.1, 16), clean = f.post('marauder', 22.8, 16), apart = f.post('marauder', 25, 16);
    const hop = f.post('marauder', 20.7, 16.1);
    for (const u of [a, hop, next, on, apart]) tar(u, 300, 0);
    f.loose(a);
    f.steps(40);
    // The stone's own circle is 1.2: `next` and `on` are outside it and are lit by the spread, hop by hop.
    expect([a, hop, next, on, clean, apart].map((u) => burning(u) !== undefined)).toEqual([true, true, true, true, false, false]);
    const none = thrown(withFire(FIRE), 2);
    const x = none.post('marauder', 20, 16), y = none.post('marauder', 21.5, 16);
    tar(x, 300, 0); tar(y, 300, 0);
    none.loose(x);
    none.steps(40);
    expect([burning(x) !== undefined, burning(y) !== undefined]).toEqual([true, false]);
  });

  it('a catapult aims where its stone does the most: with fire, at the tarred pack; without, at the fullest burst; of equals, at the one nearest to the castle', () => {
    // The owner, 2026-10-09: «камнемёты всегда должны выбирать в приоритет цель под смолой, желательно по зоне поражения».
    // The game's own catapult on T1 of the serpentine, whose walls are the cell (14, 0); the road runs east along y = 2.5.
    const aimed = (level: number, tarredPack: boolean) => {
      const f = thrown(CONTENT, level);
      const length = f.world.lanes.get(f.world.land.gates[0].id)!.track.length;
      const at = (x: number, y: number, left: number): UnitState => { const u = f.post('marauder', x, y); u.enemy!.progress = length - left; return u; };
      // Two behind, tarred; three ahead of them, clean, nearer to the castle; all within the catapult's range and beyond its least distance.
      const pack = [at(10.5, 2.5, 50), at(11, 2.6, 49.5)];
      const clean = [at(17.5, 2.5, 43), at(18, 2.6, 42.5), at(18.3, 2.4, 42.2)];
      if (tarredPack) for (const u of pack) tar(u, 3000, 0);
      f.s.events = [];
      f.steps(1);
      const shot = f.s.events.filter((e) => e.type === 'buildingShot');
      expect(shot).toHaveLength(1);
      const id = (shot[0] as { targetId: number }).targetId;
      return { id, pack: pack.map((u) => u.id), clean: clean.map((u) => u.id) };
    };
    // Stones of fire and somebody tarred: the tarred pack, though three stand in the other burst and nearer to the castle.
    for (const level of [2, 3]) { const r = aimed(level, true); expect(r.pack, `level ${level}`).toContain(r.id); }
    // The first level throws no fire: the fullest burst, tarred or not.
    for (const tarred of [true, false]) { const r = aimed(1, tarred); expect(r.clean, `level 1, tarred ${tarred}`).toContain(r.id); }
    // With fire and nobody tarred, the fullest burst as well.
    { const r = aimed(2, false); expect(r.clean).toContain(r.id); }
    // Of equals — one and one — the one nearest to the castle.
    const f = thrown(CONTENT, 1);
    const length = f.world.lanes.get(f.world.land.gates[0].id)!.track.length;
    const back = f.post('marauder', 11, 2.5), front = f.post('marauder', 18, 2.5);
    back.enemy!.progress = length - 50; front.enemy!.progress = length - 42;
    f.s.events = [];
    f.steps(1);
    expect(f.s.events.filter((e) => e.type === 'buildingShot')).toMatchObject([{ targetId: front.id }]);
  });

  it('an aura that says how long its tar stays covers the enemies inside for that long after they leave, with or without the share for shots', () => {
    const f = field(withAura({ march: { ...MARCH, exposePct: undefined, burnDps: [0, 0, 0], tarSec: 3 } }), 'serpentine');
    const a = f.post('marauder', 1);
    f.steps(10);
    expect(a.effects.find((e) => e.kind === 'tarred')).toMatchObject({ pct: 0 });
    expect(kinds(a)).toEqual(['slow', 'tarred']);
    a.x += 20;
    f.steps(60);
    expect(kinds(a)).toEqual(['tarred']);
    f.steps(40);
    expect(kinds(a)).toEqual([]);
  });
});

describe('a shot\'s form on a land of the march', () => {
  it('takes the place of the shot\'s own numbers there and nowhere else, and the fire named in it is thrown there', () => {
    const tower = CONTENT.buildings.tower;
    const fire = { dps: [0, 10, 16] as const, sec: 4, damageType: 'piercing' as const, spread: 0.8 };
    const content: Content = { ...CONTENT, buildings: { ...CONTENT.buildings, tower: { ...tower, variants: tower.variants.map((v) => (v.id === 'catapult' ? { ...v, attack: { ...v.attack!, ignite: undefined, march: { damage: 10, ignite: fire } } } : v)) } } };
    const own = CONTENT.buildings.tower.variants.find((v) => v.id === 'catapult')!.attack!;
    const shot = (landId: string, level: 1 | 2 | 3) => {
      const world = createWorld(content, landId);
      const spot = world.land.spots.filter((x) => x.kind === 'tower')[0].id;
      const s = createGame(world, { seed: 3 });
      s.gold = 9999;
      expect(applyCommand(s, world, { type: 'build', spotId: spot, variantId: 'catapult' })).toEqual({ ok: true });
      s.buildings[spot].level = level;
      return { attack: buildingAttack(s, world, s.buildings[spot])!, form: shotOf(world, s.buildings[spot])! };
    };
    const by = CONTENT.combat.shotDamageByLevel;
    expect(shot('greenford', 2).attack.damage).toBeCloseTo(own.damage * by[1], 9);
    expect(shot('greenford', 2).form.ignite).toBeUndefined();
    expect(shot('serpentine', 2).attack.damage).toBeCloseTo(10 * by[1], 9);
    expect(shot('serpentine', 2).form).toMatchObject({ damage: 10, ignite: fire, splash: own.splash, range: own.range, ground: true });
    expect('march' in shot('serpentine', 2).form).toBe(false);
  });
});

describe('the way of those that fly', () => {
  /** The serpentine with a straight line from its first gate to the castle for what flies, and a mine beside that line. */
  const lands = (flight: boolean): Content['lands'] => {
    const land = CONTENT.lands.serpentine;
    const castle = { x: land.castle.x + land.castle.w / 2, y: land.castle.y + land.castle.h / 2 };
    const first = land.lanes[0];
    return { ...CONTENT.lands, serpentine: { ...land, lanes: [flight ? { ...first, flight: [first.points[0], castle] } : first, ...land.lanes.slice(1)] } };
  };
  const flown = (world: World): { off: number; farm: boolean; bit: boolean } => {
    const s = createGame(world, { seed: 5 });
    s.gold = 9999;
    for (const spot of world.land.spots) if (world.content.buildings[spot.kind].economic) expect(applyCommand(s, world, { type: 'build', spotId: spot.id, variantId: world.content.buildings[spot.kind].variants[0].id })).toEqual({ ok: true });
    startNight(s, world);
    const gate = world.land.gates[0].id;
    s.spawns = [{ atTick: 1_000_000, gateId: gate, enemy: 'marauder' }];
    const bat = spawnEnemy(s, world, 'bat', gate);
    const line = world.land.lanes[0].flight ?? world.land.lanes[0].points;
    let off = 0, farm = false, bit = false;
    for (let i = 0; i < 40 * 30 && bat.hp > 0 && !bat.enemy!.raid?.leaving; i += 1) {
      step(s, world);
      off = Math.max(off, distanceToPolyline(line, bat));
      farm ||= bat.enemy!.targetSpot !== null && bat.enemy!.targetSpot !== CASTLE_SPOT;
      bit ||= bat.attacking && bat.enemy!.targetSpot === CASTLE_SPOT;
    }
    return { off, farm, bit };
  };

  it('is the straight line a lane names for them, not the road; and on a land of the march it goes by the farms to the castle', () => {
    const straight = flown(createWorld({ ...CONTENT, lands: lands(true) }, 'serpentine'));
    expect(straight.off).toBeLessThan(1.5);
    expect([straight.farm, straight.bit]).toEqual([false, true]);
    // Without a way of its own it flies over the road, as before — and by the farms too.
    const road = flown(createWorld({ ...CONTENT, lands: lands(false) }, 'serpentine'));
    expect(road.off).toBeLessThan(1.5);
    expect([road.farm, road.bit]).toEqual([false, true]);
  });

  it('walkers keep to the road whatever the flight is', () => {
    const world = createWorld({ ...CONTENT, lands: lands(true) }, 'serpentine');
    const s = createGame(world, { seed: 5 });
    startNight(s, world);
    const m = spawnEnemy(s, world, 'marauder', world.land.gates[0].id);
    let off = 0;
    for (let i = 0; i < 20 * 30; i += 1) { step(s, world); off = Math.max(off, distanceToPolyline(world.land.lanes[0].points, m)); }
    expect(off).toBeLessThan(1.5);
  });
});
