/**
 * Plan 29 meets the mop-up, the order's mages and the berserkers: a squad of blades is never sent
 * after one that flies, those who shoot may be; a mage takes what flies before the healthiest on the
 * ground, and his chain counts it and goes through it; a berserker does not look up.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, drainEvents, soldiersOf, spawnEnemy, step, type Command, type Content, type GameEvent, type GameState, type UnitState, type World } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const NO_KING: Content = { ...CONTENT, king: null };
const KINGLESS = createWorld(NO_KING, 'greenford');

function night(built: string[], perks: string[], world: World = WORLD): GameState {
  const s = createGame(world, { seed: 7, loadout: { perks, mutations: [] } });
  s.gold = 9999;
  const tell = (cmd: Command): void => { expect(applyCommand(s, world, cmd)).toEqual({ ok: true }); };
  for (const entry of built) { const [spotId, variantId] = entry.split(':'); tell({ type: 'build', spotId, variantId }); }
  tell({ type: 'startNight' });
  s.spawns = [];
  s.events = [];
  const king = s.units.find((u) => u.kind === 'king');
  if (king) { king.x = 16; king.y = 14.5; }
  return s;
}
function put(s: GameState, kind: string, x: number, y: number, hp: number, world: World = WORLD): UnitState {
  const u = spawnEnemy(s, world, kind, 'west');
  Object.assign(u, { x, y, hp, maxHp: hp });
  // It stays where it is put: one of the ground stands, one that flies hangs.
  if (kind === 'bat') u.effects.push({ kind: 'stun', ticksLeft: 1_000_000 }); else u.speed = 0;
  return u;
}
function run(s: GameState, seconds: number, world: World = WORLD, each?: () => void): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && s.phase === 'night'; i += 1) { step(s, world); events.push(...drainEvents(s)); each?.(); }
  return events;
}
const out = (s: GameState): string[] => Object.entries(s.squads).filter(([, q]) => q.sortie !== undefined).map(([id]) => id);

describe('the mop-up and one that flies', () => {
  /** A bat with health for its whole raid, alone on the night, at the mine of the west road. */
  function raid(squads: string[]): { sent: Set<string>; bites: number } {
    const s = night(['R1:goldmine', ...squads], [], KINGLESS);
    const bat = spawnEnemy(s, KINGLESS, 'bat', 'west');
    bat.hp = bat.maxHp = 100000;
    const sent = new Set<string>();
    const events = run(s, 60, KINGLESS, () => { for (const id of out(s)) sent.add(id); });
    return { sent, bites: events.filter((e) => e.type === 'unitAttacked' && e.unitId === bat.id).length };
  }

  it('sends no blades after it, however long it bites', () => {
    const r = raid(['BI1:spearmen', 'BI2:shieldbearers']);
    expect(r.bites).toBeGreaterThan(15);
    expect([...r.sent]).toEqual([]);
  });

  it('sends those who shoot, and them alone', () => {
    const r = raid(['BI1:spearmen', 'BA1:bowmen']);
    expect([...r.sent]).toEqual(['BA1']);
  });
});

describe('the order and one that flies', () => {
  it('a mage shoots what flies before the healthiest on the ground, and goes back to the healthiest', () => {
    const s = night(['T3:mages'], ['order']);
    const { x, y } = s.squads.T3.post;
    const weak = put(s, 'marauder', x - 2, y, 5000), strong = put(s, 'marauder', x - 2.5, y + 1, 90000);
    run(s, 0.5);
    expect(new Set(soldiersOf(s, 'T3').map((u) => u.soldier!.targetUnit))).toEqual(new Set([strong.id]));
    const bat = put(s, 'bat', x - 3, y - 1, 100000);
    const events = run(s, 3);
    expect(new Set(soldiersOf(s, 'T3').map((u) => u.soldier!.targetUnit))).toEqual(new Set([bat.id]));
    expect(events.some((e) => e.type === 'unitHit' && e.unitId === bat.id)).toBe(true);
    expect(bat.effects.some((e) => e.kind === 'sheep')).toBe(false);
    bat.hp = 0;
    run(s, 1);
    expect(new Set(soldiersOf(s, 'T3').map((u) => u.soldier!.targetUnit))).toEqual(new Set([strong.id]));
    expect(weak.hp).toBeGreaterThan(0);
  });

  it('a chain counts what flies among its four and goes through it', () => {
    const s = night(['T3:mages'], ['order']);
    const { x, y } = s.squads.T3.post;
    for (const dy of [-0.8, 0, 0.8]) put(s, 'marauder', x - 2, y + dy, 90000);
    // Three on the ground: no chain.
    expect(run(s, 4).some((e) => e.type === 'unitChained')).toBe(false);
    const bat = put(s, 'bat', x - 2.5, y + 0.4, 100000);
    const chains = run(s, 4).filter((e) => e.type === 'unitChained') as Extract<GameEvent, { type: 'unitChained' }>[];
    expect(chains.length).toBeGreaterThan(0);
    expect(chains.every((c) => c.hitIds.includes(bat.id) && c.hitIds.length === 4)).toBe(true);
  });

  it('a berserker does not look up: with a bat over the squad nobody stirs or strikes', () => {
    const s = night(['BI1:berserkers'], ['order']);
    const { x, y } = s.squads.BI1.post;
    const bat = put(s, 'bat', x, y - 0.5, 100000);
    const events = run(s, 3);
    expect(soldiersOf(s, 'BI1').every((u) => u.soldier!.targetUnit === null && !u.attacking)).toBe(true);
    expect(events.some((e) => e.type === 'unitHit' && e.unitId === bat.id)).toBe(false);
  });
});
