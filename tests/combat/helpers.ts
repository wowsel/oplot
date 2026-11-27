import { expect } from 'vitest';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, applyCommand, createGame, createWorld, drainEvents, step,
  type BuildingDef, type Command, type Content, type GameEvent, type GameState, type World,
} from '../../src/sim';

const bare = (def: BuildingDef): BuildingDef => ({ ...def, variants: def.variants.map(({ attack: _a, squad: _s, ...variant }) => variant) });
const { tower, archers, infantry } = CONTENT.buildings;
const unarmed = { ...CONTENT.buildings, tower: bare(tower), archers: bare(archers), infantry: bare(infantry) };

/** The real game without the king, with towers that do not shoot and barracks without soldiers: these tests watch the enemies alone. */
export const QUIET: Content = { ...CONTENT, king: null, buildings: unarmed };

export const WORLD = createWorld(QUIET, 'greenford');

/** A battle on the first land, on the given day, with plenty of gold and a castle of the given level. */
export function battle(day = 1, castleLevel: 1 | 2 | 3 = 1, world: World = WORLD, seed = 42): GameState {
  const s = createGame(world, { seed });
  s.gold = 999;
  if (castleLevel >= 2) order(s, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, world);
  if (castleLevel >= 3) order(s, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
  s.day = day;
  s.events = [];
  return s;
}

export function order(state: GameState, cmd: Command, world: World = WORLD): void {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
}

/** Builds on the listed spots, each as "spot:variant". */
export function build(state: GameState, ...spots: string[]): void {
  for (const entry of spots) {
    const [spotId, variantId] = entry.split(':');
    order(state, { type: 'build', spotId, variantId });
  }
}

/** Steps for the given number of seconds, or until the night is over. Returns the events of that time. */
export function run(state: GameState, seconds: number, world: World = WORLD): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && state.phase === 'night'; i += 1) {
    step(state, world);
    events.push(...drainEvents(state));
  }
  return events;
}

/** Starts the night with only the given groups coming, whatever the land's schedule says. */
export function nightWith(state: GameState, groups: [gateId: string, enemy: string, count: number][], world: World = WORLD): void {
  order(state, { type: 'startNight' }, world);
  state.spawns = groups.flatMap(([gateId, enemy, count]) =>
    // One after another, as the tests of single enemies want them, each to its own side of the middle.
    Array.from({ length: count }, (_, i) => ({ atTick: 1 + i * 12, gateId, enemy, offset: [0, 0.6, -0.6][i % 3] })));
  state.spawns.sort((a, b) => a.atTick - b.atTick);
  state.events = [];
}

export const hp = (state: GameState, spotId: string): number => state.buildings[spotId].hp;

/** The game of these tests with other modifiers. */
export const withMods = (mods: Content['mods']): Content => ({ ...QUIET, mods });
