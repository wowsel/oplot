/**
 * Plan 34: a land's own strength (`LandDef.tune`, `landContent`). The mechanism, and what the game's
 * lands may write in a tune. (That a tune says all a level said was proved by a test of the commit
 * before the levels were deleted: the level's nights with a tune of its numbers gave the same battle.)
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { createWorld, landContent, toSave, fromSave, createGame, type Content, type LandTune } from '../../src/sim';

const LANDS = Object.keys(CONTENT.lands);
const withTune = (landId: string, tune: LandTune, content: Content = CONTENT): Content =>
  ({ ...content, lands: { ...content.lands, [landId]: { ...content.lands[landId], tune } } });

describe('a land without a tune', () => {
  it('is played on the very data it was given', () => {
    for (const id of LANDS.filter((x) => CONTENT.lands[x].tune === undefined)) {
      expect(landContent(CONTENT, id), id).toBe(CONTENT);
      expect(createWorld(CONTENT, id).content, id).toBe(CONTENT);
    }
  });
});

describe('a land\'s tune', () => {
  const TUNE: LandTune = {
    economy: { startGold: 30, castleIncome: [9, 9, 9] },
    combat: { holdLeash: 2.5 },
    units: { marauder: { hp: 77 }, spearman: { hp: 99, speed: 3 } },
    buildings: {
      castle: { hp: [111, 222, 333] },
      tower: { costs: [1, 2, 3], variants: { catapult: { costs: [7, 8, 9] } } },
      infantry: { variants: { spearmen: { squad: { unit: 'spearman', size: 5, hpByLevel: [50, 60, 70] } } } },
    },
  };
  const content = withTune('stonepass', TUNE);
  const world = createWorld(content, 'stonepass');

  it('is laid over the economy, the combat numbers, the units and the buildings — values, field by field', () => {
    const c = world.content;
    expect([c.economy.startGold, c.economy.castleIncome]).toEqual([30, [9, 9, 9]]);
    expect(c.economy.nights).toBe(CONTENT.economy.nights);
    expect(c.combat.holdLeash).toBe(2.5);
    expect(c.combat.damageTable).toBe(CONTENT.combat.damageTable);
    expect(c.units.marauder).toEqual({ ...CONTENT.units.marauder, hp: 77 });
    expect(c.units.spearman).toEqual({ ...CONTENT.units.spearman, hp: 99, speed: 3 });
    expect(c.units.hound).toBe(CONTENT.units.hound);
    expect(c.buildings.castle).toEqual({ ...CONTENT.buildings.castle, hp: [111, 222, 333] });
    expect(c.buildings.tower.costs).toEqual([1, 2, 3]);
    const variant = (id: string) => c.buildings.tower.variants.find((v) => v.id === id)!;
    expect(variant('catapult')).toEqual({ ...CONTENT.buildings.tower.variants.find((v) => v.id === 'catapult')!, costs: [7, 8, 9] });
    expect(variant('arrowtower')).toBe(CONTENT.buildings.tower.variants.find((v) => v.id === 'arrowtower'));
    expect(c.buildings.infantry.variants.find((v) => v.id === 'spearmen')!.squad).toEqual({ unit: 'spearman', size: 5, hpByLevel: [50, 60, 70] });
    expect(c.buildings.archers).toBe(CONTENT.buildings.archers);
  });

  it('touches no modifier, no other land and nothing of what it was given', () => {
    expect(world.content.mods).toBe(CONTENT.mods);
    expect(world.content.king).toBe(CONTENT.king);
    expect(world.content.lands.greenford).toBe(CONTENT.lands.greenford);
    expect(createWorld(content, 'greenford').content).toBe(content);
    expect(content.lands.stonepass.tune).toBe(TUNE);
    expect(CONTENT.lands.stonepass.tune).toBeUndefined();
  });

  it('is laid over once: the data of a world has the land without its tune, and makes the same world again', () => {
    expect(world.content.lands.stonepass.tune).toBeUndefined();
    expect(world.land).toBe(world.content.lands.stonepass);
    expect(createWorld(world.content, 'stonepass').content).toBe(world.content);
    expect(landContent(world.content, 'stonepass')).toBe(world.content);
  });

  it('is what the battle starts with, and what a save of it is read against', () => {
    const s = createGame(world, { seed: 1 });
    expect(s.gold).toBe(30);
    expect(s.buildings.castle.hp).toBe(111);
    const back = fromSave(JSON.parse(JSON.stringify(toSave(s, world))), content);
    expect(back).not.toBeNull();
    expect(back!.gold).toBe(30);
  });
});

describe('the tunes of the game\'s lands', () => {
  it('name only what a battle reads through its world: no king, no modifier, no number of nights', () => {
    for (const land of Object.values(CONTENT.lands)) {
      const t = land.tune;
      if (!t) continue;
      expect(Object.keys(t).every((k) => ['economy', 'combat', 'units', 'buildings'].includes(k)), land.id).toBe(true);
      expect(Object.keys(t.economy ?? {}).every((k) => ['startGold', 'castleIncome'].includes(k)), land.id).toBe(true);
      for (const id of Object.keys(t.units ?? {})) {
        expect(Object.hasOwn(CONTENT.units, id), `${land.id}: ${id}`).toBe(true);
        expect(id, land.id).not.toBe(CONTENT.king?.unit);
      }
      for (const [kind, over] of Object.entries(t.buildings ?? {})) {
        const base = CONTENT.buildings[kind as keyof Content['buildings']];
        expect(base, `${land.id}: ${kind}`).toBeDefined();
        for (const [id, v] of Object.entries(over.variants ?? {})) {
          const own = base.variants.find((x) => x.id === id);
          expect(own, `${land.id}: ${kind}.${id}`).toBeDefined();
          expect('mod' in v, `${land.id}: ${kind}.${id}`).toBe(false);
          // On a land of the march the variant's `march` form is laid over it after the tune: what a tune
          // writes beside the form, in a field the form has, is hidden. It must write inside `march`.
          if (!land.march) continue;
          for (const part of ['attack', 'aura'] as const) {
            const form = own?.[part]?.march, tuned = v[part] as Record<string, unknown> | undefined;
            if (form === undefined || tuned === undefined) continue;
            const inForm = (tuned.march ?? {}) as Record<string, unknown>;
            for (const field of Object.keys(form)) {
              const same = JSON.stringify(tuned[field]) === JSON.stringify((own![part] as unknown as Record<string, unknown>)[field]);
              expect(same || Object.hasOwn(inForm, field), `${land.id}: ${kind}.${id}.${part}.${field} is hidden by the march form`).toBe(true);
            }
          }
        }
      }
    }
  });
});
