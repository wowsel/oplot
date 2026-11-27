/** Plan 16, the army and the fort: the arsenal, the tar tower, the knights and the infiltrators (design 11.6). */
import { describe, expect, it } from 'vitest';
import { CONTENT, STR } from '../../src/content';
import {
  CASTLE_SPOT, addEffect, applyCommand, buildingAttack, buildingAura, centreOf, createGame, createWorld, damageBuilding, defaultPost, dist, drainEvents,
  footprintOf, fromSave, kingOf, soldiersOf, spawnEnemy, squadOf, startNight, step, toSave,
  type Content, type GameEvent, type GameState, type ModDef, type UnitState,
} from '../../src/sim';

/** The arsenal is opened by no perk of the game; the tests open it with one of their own. */
const KEY: ModDef = { id: 'arsenalKey', kind: 'perk', flags: ['unlock.arsenal'] };
const OPEN: Content = { ...CONTENT, mods: { ...CONTENT.mods, [KEY.id]: KEY } };
const WORLD = createWorld(OPEN, 'greenford');
const game = (perks: string[]): GameState => {
  const s = createGame(WORLD, { seed: 3, loadout: { perks, mutations: [] } });
  s.gold = 9999;
  return s;
};
const tell = (s: GameState, cmd: Parameters<typeof applyCommand>[2]): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };
const spotOf = (kind: string, n = 0): string => WORLD.land.spots.filter((x) => x.kind === kind)[n].id;
/** A night nobody comes to by himself. */
function quiet(s: GameState): GameState {
  startNight(s, WORLD);
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  return s;
}
/** An enemy that stands where it is put. */
function post(s: GameState, kind: string, x: number, y: number, hp = 100000): UnitState {
  const u = spawnEnemy(s, WORLD, kind, 'west');
  Object.assign(u, { x, y, hp, maxHp: hp, speed: 0 });
  return u;
}
const steps = (s: GameState, n: number): void => { for (let i = 0; i < n; i += 1) step(s, WORLD); };
const kingAway = (s: GameState): void => { s.units = s.units.filter((u) => u.kind !== 'king'); s.king.onField = false; s.king.respawnTicks = null; };

describe('the locked variants of the army and the fort', () => {
  it('are there, locked, with their texts, each opened by its perk', () => {
    const third = (kind: 'castle' | 'tower' | 'archers' | 'infantry') => CONTENT.buildings[kind].variants[2];
    expect([third('castle'), third('tower'), third('archers'), third('infantry')].map((v) => [v.id, v.locked])).toEqual([['arsenal', true], ['tartower', true], ['infiltrators', true], ['knights', true]]);
    for (const id of ['arsenal', 'tartower', 'infiltrators', 'knights']) {
      expect(STR[`variant.${id}.name`], id).toMatch(/\S/);
      expect(STR[`variant.${id}.desc`], id).toMatch(/\S/);
    }
    expect(CONTENT.mods.army).toMatchObject({ kind: 'perk', group: 'army', flags: ['unlock.infiltrators', 'unlock.knights'] });
    expect(CONTENT.mods.fortifications).toMatchObject({ kind: 'perk', group: 'fort', flags: ['unlock.tartower'] });
    expect(STR['perk.fortifications.desc']).not.toContain('Арсенал');
    expect(Object.values(CONTENT.mods).some((m) => m.flags?.includes('unlock.arsenal'))).toBe(false);
    for (const id of ['knight', 'infiltrator']) {
      expect(STR[`unit.${id}`], id).toMatch(/\S/);
      expect(CONTENT.units[CONTENT.units[id].base!].side, id).toBe('ally');
    }
  });

  it('are refused without the perk — the castle\'s choice too — and taken with it; a save without the perk is refused', () => {
    const plain = game([]);
    for (const [spotId, variantId] of [[spotOf('tower'), 'tartower'], [spotOf('archers'), 'infiltrators'], [spotOf('infantry'), 'knights']]) {
      expect(applyCommand(plain, WORLD, { type: 'build', spotId, variantId })).toEqual({ ok: false, reason: 'unknown-variant' });
    }
    expect(applyCommand(plain, WORLD, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'arsenal' })).toEqual({ ok: false, reason: 'unknown-variant' });
    // «Укрепления» alone do not open the arsenal.
    expect(applyCommand(game(['fortifications']), WORLD, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'arsenal' })).toEqual({ ok: false, reason: 'unknown-variant' });
    const s = game(['army', 'fortifications', 'arsenalKey']);
    tell(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'arsenal' });
    tell(s, { type: 'build', spotId: spotOf('tower'), variantId: 'tartower' });
    tell(s, { type: 'build', spotId: spotOf('archers'), variantId: 'infiltrators' });
    tell(s, { type: 'build', spotId: spotOf('infantry'), variantId: 'knights' });
    const save = JSON.parse(JSON.stringify(toSave(s, WORLD)));
    expect(JSON.parse(JSON.stringify(toSave(fromSave(save, OPEN)!, WORLD)))).toEqual(save);
    expect(fromSave({ ...save, loadout: { perks: ['army'], mutations: [] } }, OPEN)).toBeNull();
    expect(fromSave({ ...save, loadout: { perks: ['fortifications'], mutations: [] } }, OPEN)).toBeNull();
    expect(fromSave({ ...save, loadout: { perks: ['army', 'fortifications'], mutations: [] } }, OPEN)).toBeNull();
  });
});

describe('the arsenal', () => {
  it('makes the towers shoot 1.35 times as hard and the king strike 1.4 times as hard at the castle\'s second level; 1.6 and 1.7 at the third', () => {
    const tower = spotOf('tower');
    const numbers = (variantId: string, level: 2 | 3): [number, number] => {
      const s = game(['arsenalKey']);
      tell(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId });
      if (level === 3) tell(s, { type: 'upgrade', spotId: CASTLE_SPOT });
      tell(s, { type: 'build', spotId: tower, variantId: 'arrowtower' });
      startNight(s, WORLD);
      return [buildingAttack(s, WORLD, s.buildings[tower])!.damage, kingOf(s)!.damage];
    };
    const [shot, blade] = numbers('citadel', 2);
    const [shot2, blade2] = numbers('arsenal', 2), [shot3, blade3] = numbers('arsenal', 3);
    expect(shot2).toBeCloseTo(shot * 1.35, 9);
    expect(blade2).toBeCloseTo(blade * 1.4, 9);
    expect(shot3).toBeCloseTo(shot * 1.6, 9);
    expect(blade3).toBeCloseTo(blade * 1.7, 9);
  });
});

describe('the tar tower', () => {
  const tower = spotOf('tower');
  const built = (perks = ['fortifications', 'arsenalKey']): GameState => {
    const s = game(perks);
    tell(s, { type: 'build', spotId: tower, variantId: 'tartower' });
    return s;
  };
  const walls = footprintOf(WORLD, tower)!;
  const edge = centreOf(walls).x + walls.w / 2;
  const row = centreOf(walls).y;
  const R = CONTENT.units.marauder.radius;

  it('does not shoot; its aura is three cells, a slow of four tenths and a burning of 8, 13 and 20 a second', () => {
    const s = built();
    expect(buildingAttack(s, WORLD, s.buildings[tower])).toBeNull();
    for (const level of [1, 2, 3] as const) {
      s.buildings[tower].level = level;
      expect(buildingAura(s, WORLD, s.buildings[tower])).toMatchObject({ radius: 3, slowMul: 0.6, dps: [8, 13, 20][level - 1], damageType: 'normal', lingerTicks: 30 });
    }
  });

  it('slows and burns an enemy whose edge is within three cells of its walls, and not one beyond', () => {
    const s = quiet(built());
    kingAway(s);
    const near = post(s, 'marauder', edge + 2.9 + R, row), far = post(s, 'marauder', edge + 3.2 + R, row);
    steps(s, 60);
    expect(near.effects.map((e) => e.kind).sort()).toEqual(['burn', 'slow']);
    expect(far.effects).toEqual([]);
    // Two seconds of burning at eight a second, in bites of four.
    expect(100000 - near.hp).toBeGreaterThanOrEqual(12);
    expect(100000 - near.hp).toBeLessThanOrEqual(16);
    expect((100000 - near.hp) % 4).toBeCloseTo(0, 9);
    expect(far.hp).toBe(100000);
  });

  it('lets its effects wear off a second after the enemy has left; a fallen tower puts none on', () => {
    const s = quiet(built());
    kingAway(s);
    const m = post(s, 'marauder', edge + 1 + R, row);
    steps(s, 10);
    expect(m.effects).toHaveLength(2);
    m.x += 10;
    steps(s, 29);
    expect(m.effects.length).toBeGreaterThan(0);
    steps(s, 2);
    expect(m.effects).toEqual([]);
    m.x -= 10;
    damageBuilding(s, WORLD, tower, 1e9, { via: 'effect' });
    steps(s, 40);
    expect(m.effects).toEqual([]);
  });

  it('kills by its own name, and turns no hound on anybody', () => {
    const s = quiet(built());
    kingAway(s);
    const h = post(s, 'hound', edge + 1 + R, row, 2);
    drainEvents(s);
    let died: GameEvent | undefined;
    for (let i = 0; i < 40 && !died; i += 1) {
      expect(h.enemy!.provokedBy).toBeNull();
      step(s, WORLD);
      died = drainEvents(s).find((e) => e.type === 'unitDied');
    }
    expect(died).toMatchObject({ type: 'unitDied', kind: 'hound', source: { spotId: tower, via: 'effect' } });
  });

  it('burns hotter under an arsenal, as the towers shoot harder', () => {
    const s = built();
    tell(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'arsenal' });
    expect(buildingAura(s, WORLD, s.buildings[tower])!.dps).toBeCloseTo(8 * 1.35, 9);
  });

  it('puts one slow and one burning on an enemy: the stronger stays, an equal one is renewed in place', () => {
    const s = quiet(built());
    const m = post(s, 'marauder', 2, 2);
    const burn = (dps: number, ticksLeft: number) => addEffect(m, { kind: 'burn', ticksLeft, dps, damageType: 'normal', source: { spotId: tower, via: 'effect' } });
    burn(3, 30);
    const first = m.effects[0];
    burn(3, 60);
    burn(2, 900);
    expect(m.effects).toEqual([{ kind: 'burn', ticksLeft: 60, dps: 3, damageType: 'normal', source: { spotId: tower, via: 'effect' } }]);
    expect(m.effects[0]).toBe(first);
    burn(5, 10);
    expect(m.effects).toMatchObject([{ kind: 'burn', dps: 5, ticksLeft: 10 }]);
    addEffect(m, { kind: 'poison', ticksLeft: 30, dps: 1, damageType: 'piercing', source: { unitId: -1, via: 'effect' } });
    expect(m.effects.map((e) => e.kind)).toEqual(['burn', 'poison']);
  });
});

describe('the knights', () => {
  const home = spotOf('infantry');

  it('are two, two and three, in heavy armour, as fast as the king', () => {
    const s = game(['army']);
    tell(s, { type: 'build', spotId: home, variantId: 'knights' });
    const sizes = [1, 2, 3].map((level) => { s.buildings[home].level = level as 1 | 2 | 3; return squadOf(s, WORLD, s.buildings[home])!.size; });
    expect(sizes).toEqual([2, 2, 3]);
    expect(CONTENT.units.knight).toMatchObject({ armor: 'heavy', speed: CONTENT.units.king.speed, hp: 200 });
  });

  it('follow the king from the moment they are raised, and obey an order to go home', () => {
    const s = game(['army']);
    tell(s, { type: 'build', spotId: home, variantId: 'knights' });
    expect(s.squads[home].mode).toBe('follow');
    expect(dist(s.squads[home].post, kingOf(s)!)).toBeLessThan(2.5);
    expect(soldiersOf(s, home)).toHaveLength(2);
    tell(s, { type: 'squadHome', squads: [home] });
    expect(s.squads[home]).toEqual({ mode: 'hold', post: defaultPost(s, WORLD, home) });
    // Another squad begins as it always did.
    const other = spotOf('infantry', 1);
    tell(s, { type: 'build', spotId: other, variantId: 'spearmen' });
    expect(s.squads[other].mode).toBe('hold');
  });

  it('keep their mode through a save and a load', () => {
    const s = game(['army']);
    tell(s, { type: 'build', spotId: home, variantId: 'knights' });
    const loaded = fromSave(JSON.parse(JSON.stringify(toSave(s, WORLD))), CONTENT)!;
    expect(loaded.squads[home].mode).toBe('follow');
  });
});

describe('the infiltrators', () => {
  const home = spotOf('archers');
  const raised = (): GameState => {
    const s = game(['army']);
    tell(s, { type: 'build', spotId: home, variantId: 'infiltrators' });
    quiet(s);
    kingAway(s);
    return s;
  };
  /** The numbers of the leap, as the game has them: the tests below are about what it does, not how hard. */
  const LEAP = CONTENT.units.infiltrator.attack;
  const STAB = LEAP.damage, EVERY = Math.round(LEAP.intervalSec * 30), POISON = LEAP.leap!.poison!;
  type Leap = Extract<GameEvent, { type: 'unitLeapt' }>;
  const leaps = (events: GameEvent[]): Leap[] => events.filter((e): e is Leap => e.type === 'unitLeapt');

  it('are two, three and three, with a bowman\'s health and no arrow', () => {
    const s = game(['army']);
    tell(s, { type: 'build', spotId: home, variantId: 'infiltrators' });
    const sizes = [1, 2, 3].map((level) => { s.buildings[home].level = level as 1 | 2 | 3; return squadOf(s, WORLD, s.buildings[home])!.size; });
    expect(sizes).toEqual([2, 3, 3]);
    expect(CONTENT.units.infiltrator.hp).toBe(CONTENT.units.bowman.hp);
    expect(CONTENT.units.infiltrator.attack.projectileSpeed).toBeUndefined();
    expect(CONTENT.units.infiltrator.attack.intervalSec).toBeGreaterThanOrEqual(0.6);
  });

  it('leap at the enemy with the most health within six cells of the post, stab it, poison it and are back where they stood', () => {
    const s = raised();
    const at = s.squads[home].post;
    const fat = post(s, 'armored', at.x + 5, at.y, 5000), thin = post(s, 'marauder', at.x + 2, at.y, 1000);
    const where = soldiersOf(s, home).map((u) => [u.x, u.y]);
    drainEvents(s);
    step(s, WORLD);
    const events = drainEvents(s);
    // The first takes the one with the most health; the second, another one: two do not leap at one
    // enemy while there is another in reach (the owner's first word on them).
    expect(leaps(events).map((e) => e.targetId)).toEqual([fat.id, thin.id]);
    expect(leaps(events)[0]).toMatchObject({ x: fat.x, y: fat.y });
    // Piercing: thirteen tenths of the stab through heavy armour.
    expect(5000 - fat.hp).toBeCloseTo(STAB * 1.3, 6);
    expect(1000 - thin.hp).toBeCloseTo(STAB, 6);
    expect(fat.effects.filter((e) => e.kind === 'poison')).toMatchObject([{ kind: 'poison', dps: POISON.dps, damageType: 'piercing' }]);
    expect(thin.effects.filter((e) => e.kind === 'poison').length).toBe(1);
    expect(soldiersOf(s, home).map((u) => [u.x, u.y])).toEqual(where);
  });

  it('both leap at the one enemy in reach when he is alone, and leave one poison on him', () => {
    const s = raised();
    const at = s.squads[home].post;
    const chief = post(s, 'chief', at.x + 4, at.y, 5000);
    drainEvents(s);
    step(s, WORLD);
    expect(leaps(drainEvents(s)).map((e) => e.targetId)).toEqual([chief.id, chief.id]);
    expect(5000 - chief.hp).toBeCloseTo(2 * STAB * 1.3, 6);
    expect(chief.effects.filter((e) => e.kind === 'poison').length).toBe(1);
  });

  it('two of them and three armoured enemies: the first two leaps at two of them, and all three poisoned before one is struck twice', () => {
    const s = raised();
    const at = s.squads[home].post;
    const three = [post(s, 'armored', at.x + 3, at.y - 1, 5000), post(s, 'armored', at.x + 4, at.y, 5000), post(s, 'armored', at.x + 3, at.y + 1, 5000)];
    drainEvents(s);
    const order: number[] = [];
    let poisonedAtSecondBlow: number | null = null;
    for (let i = 0; i < EVERY * 2 + 20; i += 1) {
      step(s, WORLD);
      for (const e of leaps(drainEvents(s))) {
        if (order.includes(e.targetId) && poisonedAtSecondBlow === null) poisonedAtSecondBlow = three.filter((u) => u.effects.some((x) => x.kind === 'poison')).length;
        order.push(e.targetId);
      }
    }
    expect(order.length).toBeGreaterThanOrEqual(4);
    expect(order[0]).not.toBe(order[1]);
    expect(new Set(order.slice(0, 3)).size).toBe(3);
    expect(poisonedAtSecondBlow).toBe(3);
  });

  it('take the heaviest first: the chief and the ram before the armoured, the armoured before the rest', () => {
    const s = raised();
    const at = s.squads[home].post;
    // Health as the game gives it; the nearest are the lightest.
    const stand = (kind: string, dx: number, dy: number): UnitState => { const u = spawnEnemy(s, WORLD, kind, 'west'); Object.assign(u, { x: at.x + dx, y: at.y + dy, speed: 0 }); return u; };
    const hound = stand('hound', 1, 0), marauder = stand('marauder', 2, 0), armored = stand('armored', 3, 1), ram = stand('ram', 4, -1), chief = stand('chief', 5, 0);
    for (const u of [hound, marauder, armored, ram, chief]) { u.hp = 100000; }
    drainEvents(s);
    const order: number[] = [];
    for (let i = 0; i < EVERY * 2 + 20 && order.length < 6; i += 1) { step(s, WORLD); order.push(...leaps(drainEvents(s)).map((e) => e.targetId)); }
    // By the third pair of leaps the chief's and the ram's poison has run out: they come before the hound again.
    expect(order).toEqual([chief.id, ram.id, armored.id, marauder.id, chief.id, ram.id]);
    void hound;
  });

  it('come back to a poisoned enemy when his poison will have run out by the next leap', () => {
    const s = raised();
    const at = s.squads[home].post;
    const fat = post(s, 'armored', at.x + 4, at.y, 5000), thin = post(s, 'marauder', at.x + 2, at.y, 5000);
    drainEvents(s);
    const order: number[] = [];
    for (let i = 0; i < EVERY * 13; i += 1) { step(s, WORLD); order.push(...leaps(drainEvents(s)).map((e) => e.targetId)); }
    // Neither is ever left without a poison for long, and neither is forgotten.
    expect(order.filter((id) => id === fat.id).length).toBeGreaterThanOrEqual(4);
    expect(order.filter((id) => id === thin.id).length).toBeGreaterThanOrEqual(4);
    expect(fat.effects.some((e) => e.kind === 'poison')).toBe(true);
    expect(thin.effects.some((e) => e.kind === 'poison')).toBe(true);
  });

  it('are slow and heavy: a leap in eight seconds, ninety-five a stab, and a poison that outlasts the leap', () => {
    expect([STAB, LEAP.intervalSec, POISON.dps, POISON.sec]).toEqual([95, 8, 5, 12]);
    expect(POISON.sec).toBeGreaterThan(LEAP.intervalSec);
  });

  it('leap once in their interval, and the poison takes its damage a second for its seconds', () => {
    const s = raised();
    const at = s.squads[home].post;
    const fat = post(s, 'marauder', at.x + 5, at.y, 5000);
    drainEvents(s);
    let count = 0;
    for (let i = 0; i < EVERY - 1; i += 1) { step(s, WORLD); count += leaps(drainEvents(s)).length; }
    expect(count).toBe(2);
    step(s, WORLD); step(s, WORLD);
    expect(leaps(drainEvents(s)).length).toBe(2);
    // Let the poison run out with nobody to renew it.
    const s2 = raised();
    const at2 = s2.squads[home].post;
    const m = post(s2, 'marauder', at2.x + 5, at2.y, 5000);
    step(s2, WORLD);
    // The men are taken off the field: nobody leaps again.
    s2.units = s2.units.filter((u) => u.soldier === null);
    const after = m.hp;
    steps(s2, Math.round(POISON.sec * 30) + 20);
    expect(after - m.hp).toBeCloseTo(POISON.dps * POISON.sec, 6);
    expect(m.effects).toEqual([]);
    void fat;
  });

  it('leave alone an enemy more than six cells from the post', () => {
    const s = raised();
    const at = s.squads[home].post;
    const m = post(s, 'marauder', at.x + 6.5, at.y, 5000);
    drainEvents(s);
    steps(s, 30);
    expect(leaps(drainEvents(s))).toEqual([]);
    expect(m.hp).toBe(5000);
  });

  it('have their kills by poison counted as their own', () => {
    const s = raised();
    const at = s.squads[home].post;
    // The two stabs leave him a point of health: the poison takes it.
    const m = post(s, 'marauder', at.x + 5, at.y, 2 * STAB + 1);
    drainEvents(s);
    let died: GameEvent | undefined;
    for (let i = 0; i < 60 && !died; i += 1) { step(s, WORLD); died = drainEvents(s).find((e) => e.type === 'unitDied'); }
    expect(m.hp).toBe(0);
    expect(died).toMatchObject({ source: { via: 'effect' } });
    expect((died as Extract<GameEvent, { type: 'unitDied' }>).source.unitId).toBeLessThan(0);
  });
});
