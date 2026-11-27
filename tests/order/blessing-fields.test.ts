/** The blessing's two numbers of the content: whom it is on (`bless.only`) and how much of a blessed blow gets through heavy armour (`combat.blessedHeavy`). */
import { describe, expect, it } from 'vitest';
import { KING_ID, createWorld, damageUnit, soldiersOf, spawnEnemy, step, type Content, type GameState, type UnitState, type World } from '../../src/sim';
import { WITH_ORDER, game, tell } from './helpers';

const blessed = (u: UnitState): boolean => u.effects.some((e) => e.kind === 'blessed');

/** A night nobody comes to: clerics on T3, spearmen on BI1, and the bowmen of BA2 and the king brought beside the clerics. */
function night(world: World): GameState {
  const s = game(['order'], world);
  for (const [spotId, variantId] of [['T3', 'clerics'], ['BI1', 'spearmen'], ['BA2', 'bowmen']]) tell(s, { type: 'build', spotId, variantId }, world);
  tell(s, { type: 'startNight' }, world);
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  const king = s.units.find((u) => u.id === KING_ID)!;
  king.x = 3.5; king.y = 11.5;
  soldiersOf(s, 'BA2').forEach((b, i) => { b.x = 3.5 + i * 0.3; b.y = 9.5; });
  step(s, world);
  return s;
}

const cleric = WITH_ORDER.units.cleric;
const withBless = (bless: NonNullable<typeof cleric.attack.bless>, combat: Partial<Content['combat']> = {}): World => createWorld({
  ...WITH_ORDER,
  combat: { ...WITH_ORDER.combat, ...combat },
  units: { ...WITH_ORDER.units, cleric: { ...cleric, attack: { ...cleric.attack, bless } } },
}, 'greenford');

describe('the blessing\'s fields of the content', () => {
  it('without them is on the blades, on those who shoot and on the king, and takes heavy armour for light', () => {
    const world = withBless({ range: 4 });
    const s = night(world);
    expect(soldiersOf(s, 'BI1').every(blessed)).toBe(true);
    expect(soldiersOf(s, 'BA2').every(blessed)).toBe(true);
    expect(blessed(s.units.find((u) => u.id === KING_ID)!)).toBe(true);
    const e = spawnEnemy(s, world, 'armored', 'west');
    expect(damageUnit(s, world, e.id, 10, 'normal', { unitId: soldiersOf(s, 'BI1')[0].id, via: 'attack' })).toBe(10);
  });

  it('with `only: blades` is on the soldiers who strike hand to hand and on nobody else', () => {
    const s = night(withBless({ range: 4, only: 'blades' }));
    expect(soldiersOf(s, 'BI1').every(blessed)).toBe(true);
    expect(soldiersOf(s, 'BA2').some(blessed)).toBe(false);
    expect(blessed(s.units.find((u) => u.id === KING_ID)!)).toBe(false);
    expect(soldiersOf(s, 'T3').some(blessed)).toBe(false);
  });

  it('with `blessedHeavy` lets that share of a blessed blow through heavy armour, and changes nothing else', () => {
    const world = withBless({ range: 4 }, { blessedHeavy: 0.8 });
    const s = night(world);
    const [near] = soldiersOf(s, 'BI1');
    const armoured = spawnEnemy(s, world, 'armored', 'west'), light = spawnEnemy(s, world, 'marauder', 'west');
    expect(damageUnit(s, world, armoured.id, 10, 'normal', { unitId: near.id, via: 'attack' })).toBe(8);
    expect(damageUnit(s, world, light.id, 10, 'normal', { unitId: near.id, via: 'attack' })).toBe(10);
    expect(damageUnit(s, world, armoured.id, 10, 'piercing', { unitId: near.id, via: 'attack' })).toBe(13);
    expect(damageUnit(s, world, armoured.id, 10, 'normal', { spotId: 'T3', via: 'attack' })).toBe(6);
  });
});
