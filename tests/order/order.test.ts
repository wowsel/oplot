/** Plan 27: what the perk «Орден» needs of the simulation — a flag that locks, a land that turns a perk off, the houses of an order on the tower spots. */
import { describe, expect, it } from 'vitest';
import {
  activeMods, allowedVariants, applyCommand, createWorld, defaultPost, flag, fromSave, soldiersOf, squadOf, standsBehind, toSave,
  type Content,
} from '../../src/sim';
import { WITH_ORDER, WORLD, game, night, squad, tell } from './helpers';

const ids = (list: readonly { id: string }[]): string[] => list.map((v) => v.id);

describe('a flag that locks a variant', () => {
  it('takes the variant off the offer, whether it was locked or not, and leaves the others', () => {
    expect(ids(allowedVariants(game([]), WORLD, 'tower'))).toEqual(['arrowtower', 'catapult']);
    expect(ids(allowedVariants(game(), WORLD, 'tower'))).toEqual(['mages', 'clerics']);
    expect(ids(allowedVariants(game(), WORLD, 'archers'))).toEqual(['bowmen', 'crossbowmen']);
  });

  it('refuses the building of a locked-out variant, and of the houses without the perk', () => {
    for (const variantId of ['arrowtower', 'catapult']) {
      const s = game(), before = JSON.stringify(s);
      expect(applyCommand(s, WORLD, { type: 'build', spotId: 'T1', variantId })).toEqual({ ok: false, reason: 'unknown-variant' });
      expect(JSON.stringify(s)).toBe(before);
    }
    for (const variantId of ['mages', 'clerics']) {
      expect(applyCommand(game([]), WORLD, { type: 'build', spotId: 'T1', variantId })).toEqual({ ok: false, reason: 'unknown-variant' });
    }
    const s = game();
    tell(s, { type: 'build', spotId: 'T1', variantId: 'mages' });
    tell(s, { type: 'build', spotId: 'T2', variantId: 'clerics' });
    expect([s.buildings.T1.variantId, s.buildings.T2.variantId]).toEqual(['mages', 'clerics']);
  });

  it('refuses a save whose loadout locks out a tower that stands in it, or does not open a house that does', () => {
    const plain = game([]);
    tell(plain, { type: 'build', spotId: 'T1', variantId: 'arrowtower' });
    const towers = JSON.parse(JSON.stringify(toSave(plain, WORLD)));
    expect(fromSave(towers, WITH_ORDER)).not.toBeNull();
    expect(fromSave({ ...towers, loadout: { perks: ['order'], mutations: [] } }, WITH_ORDER)).toBeNull();
    const s = game();
    tell(s, { type: 'build', spotId: 'T1', variantId: 'mages' });
    tell(s, { type: 'squadHold', squads: ['T1'], x: 14.5, y: 9.5 });
    const houses = JSON.parse(JSON.stringify(toSave(s, WORLD)));
    expect(JSON.parse(JSON.stringify(toSave(fromSave(houses, WITH_ORDER)!, WORLD)))).toEqual(houses);
    expect(fromSave({ ...houses, loadout: { perks: [], mutations: [] } }, WITH_ORDER)).toBeNull();
  });
});

describe('a land that turns a perk off', () => {
  const land = { ...WITH_ORDER.lands.greenford, perksOff: ['order'] };
  const OFF: Content = { ...WITH_ORDER, lands: { greenford: land } };
  const world = createWorld(OFF, 'greenford');

  it('leaves the perk in the loadout and gives it no say: its flags that open and that lock go together', () => {
    const s = game(['order', 'double'], world);
    expect(s.loadout.perks).toEqual(['order', 'double']);
    expect(activeMods(s, world).map((m) => m.def.id)).toEqual(['double']);
    expect(flag(s, world, 'unlock.mages')).toBe(false);
    expect(flag(s, world, 'lock.arrowtower')).toBe(false);
    expect(ids(allowedVariants(s, world, 'tower'))).toEqual(['arrowtower', 'catapult']);
    expect(applyCommand(s, world, { type: 'build', spotId: 'T1', variantId: 'mages' })).toEqual({ ok: false, reason: 'unknown-variant' });
    tell(s, { type: 'build', spotId: 'T1', variantId: 'arrowtower' }, world);
  });

  it('is a land like any other for a perk it does not name', () => {
    expect(activeMods(game(['order', 'double'], WORLD), WORLD).map((m) => m.def.id)).toEqual(['order', 'double']);
  });
});

describe('a house of an order on a tower spot', () => {
  it('keeps a squad as a barracks does: two at the first and the second level, three at the third, stronger by the level', () => {
    for (const [level, size, mul] of [[1, 2, 1], [2, 2, 1.25], [3, 3, 1.5]] as const) {
      const s = night(['T3:mages', 'T4:clerics'], ['order'], level);
      expect(squad(s, 'T3').map((u) => u.kind)).toEqual(Array(size).fill('mage'));
      expect(squad(s, 'T4').map((u) => u.kind)).toEqual(Array(size).fill('cleric'));
      expect(squadOf(s, WORLD, s.buildings.T3)).toMatchObject({ size, damage: 12 * mul, maxHp: Math.round(30 * mul) });
      expect(squadOf(s, WORLD, s.buildings.T4)).toMatchObject({ size, damage: 6 * mul });
    }
  });

  it('costs 5, 9 and 14, not a tower\'s 4, 5 and 8', () => {
    const s = game();
    s.gold = 100;
    tell(s, { type: 'upgrade', spotId: 'castle', variantId: 'court' });
    tell(s, { type: 'upgrade', spotId: 'castle' });
    const before = s.gold;
    tell(s, { type: 'build', spotId: 'T1', variantId: 'mages' });
    tell(s, { type: 'upgrade', spotId: 'T1' });
    tell(s, { type: 'upgrade', spotId: 'T1' });
    expect(before - s.gold).toBe(5 + 9 + 14);
  });

  it('takes orders as any squad: to hold a point, to follow the king, to go home', () => {
    const s = game();
    tell(s, { type: 'build', spotId: 'T2', variantId: 'clerics' });
    tell(s, { type: 'squadHold', squads: ['T2'], x: 12.5, y: 10.5 });
    expect(s.squads.T2).toMatchObject({ mode: 'hold', post: { x: 12.5, y: 10.5 } });
    tell(s, { type: 'squadFollow', squads: ['T2'] });
    expect(s.squads.T2.mode).toBe('follow');
    tell(s, { type: 'squadHome', squads: ['T2'] });
    expect(s.squads.T2).toMatchObject({ mode: 'hold', post: defaultPost(s, WORLD, 'T2') });
  });
});

describe('those who keep behind the blades', () => {
  const { bowman, spearman, mage, cleric } = WITH_ORDER.units;

  it('are the ones who shoot and the ones who mend', () => {
    expect([bowman, mage, cleric, spearman].map((u) => standsBehind(u.attack))).toEqual([true, true, true, false]);
  });

  it('stand behind their house, on the side away from the lanes, where a blade would stand before it', () => {
    // T3 is at (3, 9), south of the west lane (y = 7.5): behind it is the row y = 10.5.
    for (const variantId of ['mages', 'clerics']) {
      const s = game();
      tell(s, { type: 'build', spotId: 'T3', variantId });
      expect(defaultPost(s, WORLD, 'T3')).toEqual({ x: 2.5, y: 10.5 });
    }
    const blades = game();
    tell(blades, { type: 'build', spotId: 'BI1', variantId: 'spearmen' });
    expect(defaultPost(blades, WORLD, 'BI1').y).toBe(8.5);
  });

  it('take the rear row of an order they share with blades', () => {
    const s = game();
    tell(s, { type: 'build', spotId: 'BI1', variantId: 'spearmen' });
    tell(s, { type: 'build', spotId: 'T3', variantId: 'clerics' });
    // Named first, and still behind: the enemy comes from the west, so behind is further east.
    tell(s, { type: 'squadHold', squads: ['T3', 'BI1'], x: 4.5, y: 7.5 });
    expect(s.squads.BI1.post).toEqual({ x: 4.5, y: 7.5 });
    expect(s.squads.T3.post.x).toBeGreaterThan(s.squads.BI1.post.x);
    expect(soldiersOf(s, 'T3')).toHaveLength(2);
  });
});
