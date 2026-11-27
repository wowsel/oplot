/** Plan 27: the perk «Орден» in the game's own content — no towers, a house of mages or of clerics on every tower spot. */
import { describe, expect, it } from 'vitest';
import { CONTENT, STR } from '../../src/content';
import { SQUAD_UNITS } from '../../src/content/variant-mods';
import {
  allowedVariants, applyCommand, createGame, createWorld, fromSave, loadoutProblem, price, soldiersOf, squadOf, standsBehind, toSave,
  type GameState, type World,
} from '../../src/sim';

const LANDS = ['greenford', 'stonepass'];
const game = (world: World, perks: string[] = ['order']): GameState => {
  const s = createGame(world, { seed: 3, loadout: { perks, mutations: [] } });
  s.gold = 9999;
  return s;
};
const towers = (world: World): string[] => world.land.spots.filter((s) => s.kind === 'tower').map((s) => s.id);

describe('the perk «Орден»', () => {
  it('is a perk of the forts that opens the two houses and locks out the three towers, with its texts', () => {
    expect(CONTENT.mods.order).toMatchObject({
      kind: 'perk', group: 'fort',
      flags: ['unlock.mages', 'unlock.clerics', 'unlock.berserkers', 'lock.arrowtower', 'lock.catapult', 'lock.tartower'],
    });
    expect(STR['perk.order.name']).toBe('Орден');
    expect(STR['perk.order.desc']).toMatch(/Башен нет/);
    // Every variant of a tower is either a house of the order or locked out by it: none is left over.
    const locked = CONTENT.mods.order.flags!.filter((f) => f.startsWith('lock.')).map((f) => f.slice(5));
    const houses = CONTENT.buildings.tower.variants.filter((v) => v.squad !== undefined).map((v) => v.id);
    expect([...locked, ...houses].sort()).toEqual(CONTENT.buildings.tower.variants.map((v) => v.id).sort());
  });

  it('is not taken with another perk of the forts', () => {
    for (const other of ['masons', 'stakes', 'fortifications']) {
      expect(loadoutProblem(CONTENT, { perks: ['order', other], mutations: [] }), other).toMatch(/two perks of one group \(fort\)/);
    }
    expect(loadoutProblem(CONTENT, { perks: ['banner', 'unbreakable', 'loan', 'order'], mutations: [] })).toBeNull();
    expect(loadoutProblem(CONTENT, { perks: ['army', 'order'], mutations: [] })).toBeNull();
  });

  it('has its houses in the content: locked variants of a tower with a squad, a barracks\' price, and every text', () => {
    for (const [id, unit] of [['mages', 'mage'], ['clerics', 'cleric']] as const) {
      const v = CONTENT.buildings.tower.variants.find((x) => x.id === id)!;
      expect(v).toMatchObject({ locked: true, costs: CONTENT.buildings.archers.costs, squad: { unit, size: 2, sizeByLevel: [2, 2, 3] } });
      expect(v.attack ?? v.aura).toBeUndefined();
      for (const key of [`variant.${id}.name`, `variant.${id}.desc`, `building.${id}`, `unit.${unit}`]) expect(STR[key], key).toMatch(/\S/);
      expect(CONTENT.units[unit]).toMatchObject({ side: 'ally', armor: 'light', hp: CONTENT.units.bowman.hp });
      expect(standsBehind(CONTENT.units[unit].attack)).toBe(true);
      expect(SQUAD_UNITS).toContain(unit);
    }
    expect(CONTENT.buildings.tower.hp).toEqual(CONTENT.buildings.archers.hp);
    // Two attacks: a chain for four enemies or more, a fireball — a shot at one, with no splash — for fewer.
    expect(CONTENT.units.mage.attack).toMatchObject({
      look: 'fireball', aim: 'most-health', chain: { atLeast: 4, jump: 2.5, targets: 5 }, sheep: { every: 3, sec: 4, speedMul: 0.5 },
    });
    expect(CONTENT.units.mage.attack.splash).toBeUndefined();
    expect(STR['variant.mages.desc']).toMatch(/цепной молнией/);
    expect(STR['variant.mages.desc']).toMatch(/огненным шаром/);
    expect(CONTENT.units.cleric.attack.heal).toEqual({ range: 4 });
    expect(CONTENT.units.cleric.attack.bless).toEqual({ range: 6 });
    expect(STR['variant.clerics.desc']).toMatch(/благословляют/);
    // The order's own infantry (plan 30): light, with a frenzy and a blow that turns raiders on him; no taunt.
    const berserkers = CONTENT.buildings.infantry.variants.find((x) => x.id === 'berserkers')!;
    expect(berserkers).toMatchObject({ locked: true, squad: { unit: 'berserker', sizeByLevel: [3, 3, 4] } });
    expect(berserkers.costs).toBeUndefined();
    expect(CONTENT.units.berserker).toMatchObject({ side: 'ally', armor: 'light', attack: { damageType: 'normal', frenzy: { decaySec: 1 }, draws: { behaviours: ['raider'], overTaunt: true } } });
    expect(CONTENT.units.berserker.taunt).toBeUndefined();
    expect(CONTENT.units.berserker.attack.hold).toBeUndefined();
    expect(SQUAD_UNITS).toContain('berserker');
    for (const key of ['variant.berserkers.name', 'variant.berserkers.desc', 'unit.berserker']) expect(STR[key], key).toMatch(/\S/);
  });

  for (const landId of LANDS) {
    const world = createWorld(CONTENT, landId);

    it(`puts a house, and no tower, on every tower spot of ${landId}; without it the spots are as they were`, () => {
      expect(allowedVariants(game(world, []), world, 'tower').map((v) => v.id)).toEqual(['arrowtower', 'catapult']);
      expect(allowedVariants(game(world, ['fortifications']), world, 'tower').map((v) => v.id)).toEqual(['arrowtower', 'catapult', 'tartower']);
      const s = game(world);
      expect(allowedVariants(s, world, 'tower').map((v) => v.id)).toEqual(['mages', 'clerics']);
      for (const variantId of ['arrowtower', 'catapult', 'tartower']) {
        expect(applyCommand(s, world, { type: 'build', spotId: towers(world)[0], variantId })).toEqual({ ok: false, reason: 'unknown-variant' });
      }
      towers(world).forEach((spotId, i) => {
        const variantId = i % 2 === 0 ? 'mages' : 'clerics';
        expect(price(s, world, 'tower', 1, variantId)).toBe(5);
        expect(applyCommand(s, world, { type: 'build', spotId, variantId })).toEqual({ ok: true });
        expect(soldiersOf(s, spotId).map((u) => u.kind)).toEqual(Array(2).fill(variantId === 'mages' ? 'mage' : 'cleric'));
        expect(Object.hasOwn(s.squads, spotId)).toBe(true);
      });
      // A squad for every barracks and every tower spot: the ids of their soldiers do not meet.
      const ids = s.units.map((u) => u.id);
      expect(new Set(ids).size).toBe(ids.length);
      const save = JSON.parse(JSON.stringify(toSave(s, world)));
      expect(JSON.parse(JSON.stringify(toSave(fromSave(save, CONTENT)!, world)))).toEqual(save);
      expect(fromSave({ ...save, loadout: { perks: [], mutations: [] } }, CONTENT)).toBeNull();
    });
  }

  it('gives the mages their bolt and the clerics their mending by the level of the house: 1, 1.25 and 1.5 times', () => {
    const world = createWorld(CONTENT, 'greenford');
    const s = game(world);
    const [t1, t2] = towers(world);
    const tell = (cmd: Parameters<typeof applyCommand>[2]): void => { expect(applyCommand(s, world, cmd)).toEqual({ ok: true }); };
    tell({ type: 'build', spotId: t1, variantId: 'mages' });
    tell({ type: 'build', spotId: t2, variantId: 'clerics' });
    const numbers = (): [number, number] => [squadOf(s, world, s.buildings[t1])!.damage, squadOf(s, world, s.buildings[t2])!.damage];
    const { mage, cleric } = CONTENT.units;
    expect(numbers()).toEqual([mage.attack.damage, cleric.attack.damage]);
    tell({ type: 'upgrade', spotId: 'castle', variantId: 'citadel' });
    tell({ type: 'upgrade', spotId: t1 });
    tell({ type: 'upgrade', spotId: t2 });
    expect(numbers()).toEqual([mage.attack.damage * 1.25, cleric.attack.damage * 1.25]);
    tell({ type: 'upgrade', spotId: 'castle' });
    tell({ type: 'upgrade', spotId: t1 });
    tell({ type: 'upgrade', spotId: t2 });
    expect(numbers()).toEqual([mage.attack.damage * 1.5, cleric.attack.damage * 1.5]);
    expect(soldiersOf(s, t1)).toHaveLength(3);
  });
});
