/**
 * Plan 14, part A: what happens in a battle is told to the modifiers — a step of the night, the fallen
 * of a step, the morning. The perks here exist only in this file; they are cut from the trophies, the
 * whirlwind and the reserve of stage 3.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, addTimer, applyCommand, createGame, createWorld, damageBuilding, damageUnit, drainEvents, kingOf, spawnEnemy, step,
  type Command, type Content, type DamageSource, type GameState, type ModCtx, type ModDef, type UnitState,
} from '../../src/sim';

/** What the handlers saw, in the order they were called. */
let seen: string[] = [];
let ctxs: ModCtx[] = [];
let sources: DamageSource[] = [];

const scribe = (id: string): ModDef => ({
  id,
  kind: 'perk',
  onStep(ctx) { seen.push(`${id}:step:${ctx.state.phase}:${ctx.state.tick}`); ctxs.push(ctx); },
  onUnitDied(ctx, unit, source) {
    seen.push(`${id}:died:${unit.id}:${ctx.state.units.includes(unit as UnitState) && unit.hp <= 0 ? 'on the field' : 'gone'}`);
    sources.push(source);
    ctxs.push(ctx);
  },
  onTimer(ctx, timer) { seen.push(`${id}:timer:${String(timer.data)}`); ctxs.push(ctx); },
  onMorning(ctx) {
    const mill = ctx.state.buildings.M1;
    seen.push(`${id}:morning:${ctx.state.phase}:day ${ctx.state.day}:gold ${ctx.state.gold}:mill ${mill ? mill.hp : '-'}`);
    ctxs.push(ctx);
  },
});

const MODS: Record<string, ModDef> = {
  first: scribe('first'),
  second: scribe('second'),
  // Whoever falls takes the next enemy with it: a chain as long as the field.
  chain: {
    id: 'chain', kind: 'perk',
    onUnitDied({ state, world, mods }, unit) {
      seen.push(`chain:died:${unit.id}`);
      const next = state.units.find((u) => u.side === 'enemy' && u.hp > 0);
      if (next) damageUnit(state, world, next.id, 1e9, 'normal', { via: 'effect' }, mods);
    },
  },
  // Starts a timer for every fallen unit.
  late: {
    id: 'late', kind: 'perk',
    onUnitDied({ state, modId }) { seen.push('late:died'); addTimer(state, modId, 5, 'late'); },
    onTimer() { seen.push('late:timer'); },
  },
  badTimer: { id: 'badTimer', kind: 'perk', onMorning({ state, modId }) { addTimer(state, modId, 5); } },
  badUnit: { id: 'badUnit', kind: 'perk', onMorning({ state, world }) { spawnEnemy(state, world, 'marauder', 'west'); } },
};

const mill = CONTENT.buildings.mill;
const TEST: Content = {
  ...CONTENT,
  mods: MODS,
  buildings: { ...CONTENT.buildings, mill: { ...mill, variants: [...mill.variants, { id: 'chapel', mod: { id: 'variant.chapel', onStep(ctx) { seen.push(`chapel:step:${ctx.owner?.spotId}`); ctxs.push(ctx); } } }] } },
};
const WORLD = createWorld(TEST, 'greenford');
const tell = (s: GameState, cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };

/** A night nobody comes to by himself; it does not end while the far-off one is still to come. */
function night(perks: string[], build: [string, string][] = []): GameState {
  const s = createGame(WORLD, { seed: 5, loadout: { perks, mutations: [] } });
  s.gold = 999;
  for (const [spotId, variantId] of build) tell(s, { type: 'build', spotId, variantId });
  tell(s, { type: 'startNight' });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  return s;
}

function foe(s: GameState, x: number, y: number, hp = 1): UnitState {
  const u = spawnEnemy(s, WORLD, 'marauder', 'west');
  u.x = x; u.y = y; u.hp = hp; u.maxHp = Math.max(hp, 1);
  return u;
}

beforeEach(() => { seen = []; ctxs = []; sources = []; });

describe('a step of the night', () => {
  it('is told to every modifier after the timers, in the order of the list, and never by day', () => {
    const s = createGame(WORLD, { seed: 5, loadout: { perks: ['second', 'first'], mutations: [] } });
    for (let i = 0; i < 5; i += 1) step(s, WORLD);
    expect(seen).toEqual([]);
    tell(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    addTimer(s, 'second', 1, 'due');
    step(s, WORLD);
    step(s, WORLD);
    // The loadout stands in the order of the game's data: first, then second.
    expect(seen).toEqual(['second:timer:due', 'first:step:night:1', 'second:step:night:1', 'first:step:night:2', 'second:step:night:2']);
  });

  it('is told to the variant of a standing building, with its owner, and no longer once the building has fallen', () => {
    const s = night([], [['M1', 'chapel']]);
    step(s, WORLD);
    expect(seen).toEqual(['chapel:step:M1']);
    expect(ctxs[0].owner).toBe(s.buildings.M1);
    damageBuilding(s, WORLD, 'M1', 1e9, { via: 'effect' });
    step(s, WORLD);
    expect(seen).toEqual(['chapel:step:M1']);
  });

  it('gives a modifier one context a step, with its own id and the step\'s list, in every handler', () => {
    const s = night(['first', 'second']);
    foe(s, 2, 2);
    addTimer(s, 'first', 1, 'x');
    damageUnit(s, WORLD, s.units.find((u) => u.side === 'enemy')!.id, 5, 'normal', { via: 'effect' });
    step(s, WORLD);
    expect(seen).toEqual(['first:timer:x', 'first:step:night:1', 'second:step:night:1', expect.stringMatching(/^first:died/), expect.stringMatching(/^second:died/)]);
    const [timer, stepFirst, stepSecond, diedFirst, diedSecond] = ctxs;
    expect(timer).toBe(stepFirst);
    expect(diedFirst).toBe(stepFirst);
    expect(diedSecond).toBe(stepSecond);
    expect(stepFirst).not.toBe(stepSecond);
    expect(stepFirst).toMatchObject({ modId: 'first', owner: null });
    expect(stepSecond.modId).toBe('second');
    expect(stepFirst.mods).toBe(stepSecond.mods);
    expect(stepFirst.mods.map((m) => m.def.id)).toEqual(['first', 'second']);
    // The next step has a list of its own.
    seen = []; ctxs = [];
    step(s, WORLD);
    expect(ctxs[0]).not.toBe(stepFirst);
  });
});

describe('the fallen of a step', () => {
  it('are told once each, still on the field, in the order of the units and then of the modifiers', () => {
    const s = night(['first', 'second']);
    const a = foe(s, 2, 2), b = foe(s, 3, 2), c = foe(s, 2, 3, 50);
    damageUnit(s, WORLD, b.id, 5, 'normal', { via: 'effect' });
    damageUnit(s, WORLD, a.id, 5, 'normal', { via: 'effect' });
    step(s, WORLD);
    const died = seen.filter((x) => x.includes(':died:'));
    expect(died).toEqual([`first:died:${a.id}:on the field`, `second:died:${a.id}:on the field`, `first:died:${b.id}:on the field`, `second:died:${b.id}:on the field`]);
    expect(s.units.some((u) => u.id === a.id || u.id === b.id)).toBe(false);
    expect(s.units).toContain(c);
    seen = [];
    step(s, WORLD);
    expect(seen.filter((x) => x.includes(':died:'))).toEqual([]);
  });

  it('come with what felled them: a soldier\'s blow, a tower\'s shot, the king\'s rush', () => {
    // A soldier's blow.
    let s = night(['first'], [['BI1', 'spearmen']]);
    const soldier = s.units.find((u) => u.soldier)!;
    foe(s, soldier.x + 0.6, soldier.y);
    for (let i = 0; i < 60 && sources.length === 0; i += 1) step(s, WORLD);
    expect(sources[0]).toMatchObject({ via: 'attack' });
    expect(sources[0].unitId).toBeLessThan(0);
    // A tower's shot.
    sources = [];
    s = night(['first'], [['T2', 'arrowtower']]);
    foe(s, 9.5, 12.5);
    for (let i = 0; i < 90 && sources.length === 0; i += 1) step(s, WORLD);
    expect(sources[0]).toEqual({ spotId: 'T2', via: 'attack' });
    // The king's rush.
    sources = [];
    s = night(['first']);
    const king = kingOf(s)!;
    s.king.faceX = 1; s.king.faceY = 0;
    foe(s, king.x + 3.5, king.y);
    tell(s, { type: 'ability' });
    for (let i = 0; i < 10 && sources.length === 0; i += 1) step(s, WORLD);
    expect(sources[0]).toEqual({ unitId: king.id, via: 'ability' });
    // No living unit carries the mark, and no state at the end of a step.
    expect(s.units.every((u) => !('felledBy' in u))).toBe(true);
  });

  it('are told in the same step when a handler fells them, in a round of their own and once', () => {
    const s = night(['chain']);
    const [a, b, c] = [foe(s, 2, 2), foe(s, 3, 2), foe(s, 4, 2)];
    damageUnit(s, WORLD, a.id, 5, 'normal', { via: 'effect' });
    step(s, WORLD);
    expect(seen).toEqual([`chain:died:${a.id}`, `chain:died:${b.id}`, `chain:died:${c.id}`]);
    expect(s.units.some((u) => u.side === 'enemy')).toBe(false);
  });

  it('stop a handler that never stops killing', () => {
    const s = night(['chain']);
    const all = Array.from({ length: 12 }, (_, i) => foe(s, 2 + i * 0.5, 2));
    damageUnit(s, WORLD, all[0].id, 5, 'normal', { via: 'effect' });
    expect(() => step(s, WORLD)).toThrow(/more than 8 rounds/);
  });

  it('are told before the night ends with the last of the enemy; a timer started then is wiped and never answered', () => {
    const s = night(['late']);
    s.spawns = [];
    const last = foe(s, 2, 2);
    damageUnit(s, WORLD, last.id, 5, 'normal', { via: 'effect' });
    step(s, WORLD);
    expect(seen).toEqual(['late:died']);
    expect(s.phase).toBe('day');
    expect(s.timers).toEqual([]);
    tell(s, { type: 'startNight' });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    for (let i = 0; i < 10; i += 1) step(s, WORLD);
    expect(seen).toEqual(['late:died']);
  });
});

describe('the morning', () => {
  it('is told after the income and before the mending, in the phase and the day of the night just lived', () => {
    const s = night(['first'], [['M1', 'windmill']]);
    s.spawns = [];
    const gold = s.gold;
    // The mill falls in the night; another building would have been paid for.
    damageBuilding(s, WORLD, 'M1', 1e9, { via: 'effect' });
    drainEvents(s);
    step(s, WORLD);
    const castleIncome = CONTENT.economy.castleIncome[0];
    expect(seen.filter((x) => x.includes(':morning:'))).toEqual([`first:morning:night:day 1:gold ${gold + castleIncome}:mill 0`]);
    expect(s).toMatchObject({ phase: 'day', day: 2 });
    expect(s.buildings.M1.hp).toBeGreaterThan(0);
    expect(s.buildings[CASTLE_SPOT].hp).toBeGreaterThan(0);
  });

  it('refuses a timer and a unit: neither may leak into the day', () => {
    for (const [perk, why] of [['badTimer', /addTimer|timer/], ['badUnit', /brought a unit/]] as const) {
      const s = night([perk]);
      s.spawns = [];
      expect(() => step(s, WORLD)).toThrow(why);
    }
  });
});
