/**
 * Plan 30: the berserkers — the frenzy (a stage a blow, to the limit; a stage lost for every second
 * without a blow), the blow that turns a raider on the one who struck, and the pair with the clerics'
 * blessing. The numbers are this file's own.
 */
import { describe, expect, it } from 'vitest';
import { applyCommand, createGame, createWorld, drainEvents, soldiersOf, spawnEnemy, step, allowedVariants, type Content, type GameEvent, type GameState, type ModDef, type UnitState } from '../../src/sim';
import { WITH_ORDER, tell as tellIn } from './helpers';

const ORDER: ModDef = { id: 'order', kind: 'perk', group: 'fort', flags: ['unlock.mages', 'unlock.clerics', 'unlock.berserkers', 'lock.arrowtower', 'lock.catapult'] };
const C: Content = {
  ...WITH_ORDER,
  mods: { ...WITH_ORDER.mods, order: ORDER },
  units: {
    ...WITH_ORDER.units,
    berserker: {
      id: 'berserker', side: 'ally', hp: 150, armor: 'light', speed: 2, radius: 0.28,
      attack: { damage: 10, damageType: 'normal', intervalSec: 1, range: 1.1, frenzy: { stepPct: 10, max: 4, decaySec: 1 }, draws: { behaviours: ['raider'], leash: 4, overTaunt: true } },
    },
  },
  buildings: {
    ...WITH_ORDER.buildings,
    infantry: { ...WITH_ORDER.buildings.infantry, variants: [...WITH_ORDER.buildings.infantry.variants, { id: 'berserkers', squad: { unit: 'berserker', size: 3, sizeByLevel: [3, 3, 4] }, locked: true }] },
  },
};
const WORLD = createWorld(C, 'greenford');
const tell = (s: GameState, cmd: Parameters<typeof tellIn>[1]): void => tellIn(s, cmd, WORLD);
const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e) => e.type === type) as Extract<GameEvent, { type: T }>[];

function night(built: string[], perks: string[] = ['order']): GameState {
  const s = createGame(WORLD, { seed: 7, loadout: { perks, mutations: [] } });
  s.gold = 9999;
  for (const entry of built) { const [spotId, variantId] = entry.split(':'); tell(s, { type: 'build', spotId, variantId }); }
  tell(s, { type: 'startNight' });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  s.events = [];
  const king = s.units.find((u) => u.kind === 'king')!;
  king.x = 13.5; king.y = 13.5;
  return s;
}
/** One berserker of BI1 alone on the field; his comrades are down. */
function one(built: string[] = []): { s: GameState; b: UnitState } {
  const s = night(['BI1:berserkers', ...built]);
  const [b, ...others] = soldiersOf(s, 'BI1');
  for (const o of others) o.hp = 0;
  return { s, b };
}
function post(s: GameState, kind: string, x: number, y: number, hp = 100000): UnitState {
  const u = spawnEnemy(s, WORLD, kind, 'west');
  Object.assign(u, { x, y, hp, maxHp: hp, speed: 0 });
  return u;
}
/** Runs the night and gives the events with the step each came on. */
function run(s: GameState, seconds: number): { at: number; e: GameEvent }[] {
  const out: { at: number; e: GameEvent }[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && s.phase === 'night'; i += 1) { step(s, WORLD); for (const e of drainEvents(s)) out.push({ at: s.tick, e }); }
  return out;
}
const blows = (events: { at: number; e: GameEvent }[], by: UnitState): number[] => events.filter((x) => x.e.type === 'unitStruck' && x.e.unitId === by.id).map((x) => x.at);

describe('the frenzy of a berserker', () => {
  it('grows a stage with every blow, to its limit, and each stage shortens the wait for the next blow by a tenth of the interval', () => {
    const { s, b } = one();
    // A ram stands still and strikes nobody.
    post(s, 'ram', b.x + 0.9, b.y);
    const at = blows(run(s, 8), b);
    expect(at.length).toBeGreaterThanOrEqual(8);
    // After the first blow 27 steps, then 24, 21, and 18 from the fourth on.
    expect(at.slice(1, 8).map((t, i) => t - at[i])).toEqual([27, 24, 21, 18, 18, 18, 18]);
    expect(b.soldier!.frenzy).toBe(4);
  });

  it('cools by a stage for every second without a blow, and not all at once', () => {
    const { s, b } = one();
    const ram = post(s, 'ram', b.x + 0.9, b.y);
    run(s, 6);
    expect(b.soldier!.frenzy).toBe(4);
    ram.hp = 0;
    // The last blow was up to 18 steps ago: within a second and a step of the ram's fall the first stage is off.
    run(s, 1 + 1 / 30);
    expect(b.soldier!.frenzy).toBe(3);
    run(s, 1);
    expect(b.soldier!.frenzy).toBe(2);
    run(s, 2);
    expect(b.soldier!.frenzy).toBe(0);
    run(s, 2);
    expect(b.soldier!.frenzy).toBe(0);
  });

  it('is kept while he strikes: a second between blows is not a second without one', () => {
    const { s, b } = one();
    post(s, 'ram', b.x + 0.9, b.y);
    run(s, 20);
    expect(b.soldier!.frenzy).toBe(4);
  });

  it('is gone by the morning, and a soldier whose blade has none never has the field', () => {
    const s = night(['BI1:berserkers', 'BI2:spearmen']);
    const [b] = soldiersOf(s, 'BI1'), [sp] = soldiersOf(s, 'BI2');
    const ram = post(s, 'ram', b.x + 0.9, b.y, 100000);
    post(s, 'ram', sp.x + 0.9, sp.y, 100000);
    run(s, 4);
    expect(b.soldier!.frenzy).toBeGreaterThan(0);
    expect(sp.soldier).not.toHaveProperty('frenzy');
    expect(sp.soldier).not.toHaveProperty('frenzyIdle');
    for (const u of s.units) if (u.side === 'enemy') u.hp = 0;
    s.spawns = [];
    void ram;
    for (let i = 0; i < 3000 && s.phase === 'night'; i += 1) step(s, WORLD);
    expect(s.phase).toBe('day');
    expect(soldiersOf(s, 'BI1')[0].soldier!.frenzy).toBe(0);
  });
});

describe('the blow of a berserker', () => {
  it('turns a raider on him, though a shieldbearer taunts beside', () => {
    const s = night(['BI1:berserkers', 'BI2:shieldbearers']);
    const [b, ...others] = soldiersOf(s, 'BI1');
    for (const o of others) o.hp = 0;
    const [shield, ...rest] = soldiersOf(s, 'BI2');
    for (const o of rest) o.hp = 0;
    // The raider stands between the two, nearer to the one who taunts.
    const raider = post(s, 'marauder', b.x + 0.9, b.y);
    Object.assign(shield, { x: raider.x + 0.7, y: raider.y });
    run(s, 2);
    expect(raider.enemy!.targetUnit).toBe(b.id);
    expect(raider.enemy!.drawn).toEqual({ by: b.id, leash: 4, firm: true });
    run(s, 3);
    expect(raider.enemy!.targetUnit).toBe(b.id);
  });

  it('draws neither a hound nor a ram', () => {
    const { s, b } = one();
    const hound = post(s, 'hound', b.x + 0.9, b.y), ram = post(s, 'ram', b.x - 0.9, b.y);
    run(s, 4);
    expect(hound.enemy!.drawn).toBeUndefined();
    expect(ram.enemy!.drawn).toBeUndefined();
    expect(hound.enemy!.provokedBy).toBeNull();
  });

  it('a draw that is not firm gives way to a taunt, as a shot\'s does', () => {
    const soft: Content = { ...C, units: { ...C.units, berserker: { ...C.units.berserker, attack: { ...C.units.berserker.attack, draws: { behaviours: ['raider'], leash: 4 } } } } };
    const world = createWorld(soft, 'greenford');
    const s = createGame(world, { seed: 7, loadout: { perks: ['order'], mutations: [] } });
    s.gold = 9999;
    for (const [spotId, variantId] of [['BI1', 'berserkers'], ['BI2', 'shieldbearers']]) expect(applyCommand(s, world, { type: 'build', spotId, variantId })).toEqual({ ok: true });
    expect(applyCommand(s, world, { type: 'startNight' })).toEqual({ ok: true });
    s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
    const [b] = soldiersOf(s, 'BI1'), [shield] = soldiersOf(s, 'BI2');
    for (const u of [...soldiersOf(s, 'BI1').slice(1), ...soldiersOf(s, 'BI2').slice(1)]) u.hp = 0;
    const raider = spawnEnemy(s, world, 'marauder', 'west');
    Object.assign(raider, { x: b.x + 0.9, y: b.y, hp: 100000, maxHp: 100000, speed: 0 });
    Object.assign(shield, { x: raider.x + 0.7, y: raider.y });
    for (let i = 0; i < 90; i += 1) step(s, world);
    expect(raider.enemy!.targetUnit).toBe(shield.id);
  });

  it('goes through heavy armour whole under the clerics\' blessing, and by six tenths without it', () => {
    const blow = (withClerics: boolean): number => {
      const s = night(withClerics ? ['BI1:berserkers', 'T1:clerics'] : ['BI1:berserkers']);
      const [b] = soldiersOf(s, 'BI1');
      if (withClerics) for (const c of soldiersOf(s, 'T1')) Object.assign(c, { x: b.x, y: b.y + 2 });
      const e = post(s, 'armored', b.x + 0.9, b.y);
      const hits = run(s, 2).map((x) => x.e).filter((x) => x.type === 'unitHit' && x.unitId === e.id) as { amount: number }[];
      return hits[0].amount;
    };
    expect(blow(true)).toBeCloseTo(10);
    expect(blow(false)).toBeCloseTo(6);
  });
});

describe('the barracks of berserkers', () => {
  it('is offered under the order and not without it; three men, three, four, at the infantry\'s price', () => {
    const ids = (perks: string[]): string[] => allowedVariants(createGame(WORLD, { seed: 1, loadout: { perks, mutations: [] } }), WORLD, 'infantry').map((v) => v.id);
    expect(ids(['order'])).toContain('berserkers');
    expect(ids([])).not.toContain('berserkers');
    const s = createGame(WORLD, { seed: 7, loadout: { perks: ['order'], mutations: [] } });
    s.gold = 9999;
    tell(s, { type: 'upgrade', spotId: 'castle', variantId: 'court' });
    tell(s, { type: 'upgrade', spotId: 'castle' });
    const sizes: number[] = [], spent: number[] = [];
    for (let level = 1; level <= 3; level += 1) {
      const before = s.gold;
      tell(s, level === 1 ? { type: 'build', spotId: 'BI1', variantId: 'berserkers' } : { type: 'upgrade', spotId: 'BI1' });
      spent.push(before - s.gold);
      sizes.push(soldiersOf(s, 'BI1').length);
    }
    expect(sizes).toEqual([3, 3, 4]);
    expect(spent).toEqual(C.buildings.infantry.costs);
    const refused = createGame(WORLD, { seed: 7, loadout: { perks: [], mutations: [] } });
    refused.gold = 9999;
    expect(applyCommand(refused, WORLD, { type: 'build', spotId: 'BI1', variantId: 'berserkers' }).ok).toBe(false);
  });
});
