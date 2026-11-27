/**
 * Plan 34: the strength of the enemies, of the player's soldiers and of the buildings may be a land's
 * own. A land's tune (`LandDef.tune`) is laid over the game's data once, where the land's world is
 * made, and everything that plays the land reads the result: the battle, a save, a replay, the golden
 * trace, every balance run and the application.
 */
import type { Content, LandDef, LandTune } from './defs';

/**
 * The game's data as a land has it. A land without a tune gives back the very object it was given:
 * nothing about it can have changed. A land with one gives a copy with the tune laid over the economy,
 * the combat numbers, the units and the buildings — and with the land's tune taken off, so that the
 * data of a world, given to `createWorld` again, is not tuned twice. Modifiers are never touched.
 *
 * What a tune names is the value itself, not a multiplier. A unit or a variant is laid over field by
 * field, one level deep: a nested record (a weapon, a squad) is written whole.
 */
export function landContent(content: Content, landId: string): Content {
  const land = content.lands[landId];
  const tune = land?.tune;
  if (tune === undefined) return content;
  const { tune: _taken, ...plain } = land;
  const units = tune.units === undefined ? content.units
    : { ...content.units, ...Object.fromEntries(Object.entries(tune.units).map(([id, over]) => [id, { ...content.units[id], ...over }])) };
  const buildings = tune.buildings === undefined ? content.buildings
    : {
      ...content.buildings,
      ...Object.fromEntries(Object.entries(tune.buildings).map(([kind, over]) => {
        const base = content.buildings[kind as keyof Content['buildings']];
        const { variants, ...own } = over;
        return [kind, {
          ...base, ...own,
          variants: variants === undefined ? base.variants : base.variants.map((v) => (Object.hasOwn(variants, v.id) ? { ...v, ...variants[v.id] } : v)),
        }];
      })),
    };
  return {
    ...content,
    economy: tune.economy === undefined ? content.economy : { ...content.economy, ...tune.economy },
    combat: tune.combat === undefined ? content.combat : { ...content.combat, ...tune.combat },
    units,
    buildings,
    lands: { ...content.lands, [landId]: plain as LandDef },
  };
}

export type { LandTune };
