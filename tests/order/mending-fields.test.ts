/** The mending's three optional numbers of the content: one mender a man a step, no mending under blows, a pause between mendings of one man. */
import { describe, expect, it } from 'vitest';
import { createWorld, damageUnit, drainEvents, soldiersOf, step, type GameEvent, type GameState, type HealDef, type UnitState, type World } from '../../src/sim';
import { WITH_ORDER, game, tell } from './helpers';

const cleric = WITH_ORDER.units.cleric;
const withHeal = (heal: HealDef): World => createWorld({
  ...WITH_ORDER,
  units: { ...WITH_ORDER.units, cleric: { ...cleric, attack: { ...cleric.attack, heal } } },
}, 'greenford');

/** A night nobody comes to: two clerics on T3 and the spearmen of BI1 within their reach. */
function night(world: World): GameState {
  const s = game(['order'], world);
  for (const [spotId, variantId] of [['T3', 'clerics'], ['BI1', 'spearmen']]) tell(s, { type: 'build', spotId, variantId }, world);
  tell(s, { type: 'startNight' }, world);
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  const king = s.units.find((u) => u.kind === 'king')!;
  king.x = 13.5; king.y = 13.5;
  s.events = [];
  return s;
}

function run(s: GameState, world: World, steps: number): Extract<GameEvent, { type: 'unitHealed' }>[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < steps; i += 1) { step(s, world); out.push(...drainEvents(s)); }
  return out.filter((e) => e.type === 'unitHealed') as Extract<GameEvent, { type: 'unitHealed' }>[];
}
const hurt = (u: UnitState, hp: number): UnitState => { u.hp = hp; return u; };

describe('the mending\'s fields of the content', () => {
  it('without them both clerics mend the most hurt on one step, and no step of a blow or of a mending is kept', () => {
    const world = withHeal({ range: 4 });
    const s = night(world);
    const [a, b] = soldiersOf(s, 'BI1');
    hurt(a, 10); hurt(b, 40);
    expect(run(s, world, 1).map((e) => e.unitId)).toEqual([a.id, a.id]);
    damageUnit(s, world, a.id, 1, 'normal', { via: 'attack' });
    expect(a.struckTick).toBeUndefined();
    expect(a.mendedTick).toBeUndefined();
  });

  it('with `single` a man is mended by one of them on a step, and the other takes the next most hurt', () => {
    const world = withHeal({ range: 4, single: true });
    const s = night(world);
    const [a, b] = soldiersOf(s, 'BI1');
    hurt(a, 10); hurt(b, 40);
    expect(run(s, world, 1).map((e) => e.unitId)).toEqual([a.id, b.id]);
    // With one man hurt the second cleric stays ready, and mends him on the next step.
    const t = night(world);
    const [c] = soldiersOf(t, 'BI1');
    hurt(c, 10);
    expect(run(t, world, 1)).toHaveLength(1);
    expect(run(t, world, 1)).toHaveLength(1);
  });

  it('with `restSec` one struck that lately is passed over, and mended when he has been left alone so long', () => {
    const world = withHeal({ range: 4, restSec: 1 });
    const s = night(world);
    const [a, b] = soldiersOf(s, 'BI1');
    hurt(a, 30); hurt(b, 40);
    damageUnit(s, world, a.id, 5, 'normal', { via: 'attack' });
    expect(a.struckTick).toBe(s.tick);
    // The other is mended in his place, by both.
    expect(run(s, world, 1).map((e) => e.unitId)).toEqual([b.id, b.id]);
    // A second and a half on the clerics are ready again and he has had his second of rest.
    const later = run(s, world, 45);
    expect(later.map((e) => e.unitId)).toEqual([a.id, a.id]);
  });

  it('with `perTargetSec` one mended is not mended again so soon, whoever mends', () => {
    const world = withHeal({ range: 4, perTargetSec: 3 });
    const s = night(world);
    const [a, b] = soldiersOf(s, 'BI1');
    hurt(a, 10); hurt(b, 40);
    expect(run(s, world, 1).map((e) => e.unitId)).toEqual([a.id, b.id]);
    // A second and a half on both are ready, and both men were mended less than three seconds ago.
    expect(run(s, world, 60)).toEqual([]);
    expect(run(s, world, 30).map((e) => e.unitId)).toEqual([a.id, b.id]);
  });
});
