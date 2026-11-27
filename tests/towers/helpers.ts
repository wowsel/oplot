import { CASTLE_SPOT, spawnEnemy, type GameEvent, type GameState, type UnitState, type World } from '../../src/sim';
import { WORLD, battle, emptyNight, order, put } from '../king/helpers';

export * from '../king/helpers';

/** Builds on the listed spots, each as "spot:variant", raising the castle first when a level above 1 is asked for. */
export function build(state: GameState, spots: string[], level: 1 | 2 | 3 = 1, world: World = WORLD): void {
  if (level >= 2 && state.buildings[CASTLE_SPOT].level < 2) order(state, { type: 'upgrade', spotId: CASTLE_SPOT, variantId: 'court' }, world);
  if (level >= 3 && state.buildings[CASTLE_SPOT].level < 3) order(state, { type: 'upgrade', spotId: CASTLE_SPOT }, world);
  for (const entry of spots) {
    const [spotId, variantId] = entry.split(':');
    order(state, { type: 'build', spotId, variantId }, world);
    for (let l = 2; l <= level; l += 1) order(state, { type: 'upgrade', spotId }, world);
  }
}

/** A night to which nobody comes, with these buildings standing and the king out of everybody's way. */
export function nightWith(spots: string[], level: 1 | 2 | 3 = 1, world: World = WORLD): GameState {
  const s = battle(world);
  build(s, spots, level, world);
  emptyNight(s, world);
  put(s, 13.5, 13.5);
  return s;
}

/** An enemy that stands where it is put. */
export function post(state: GameState, kind: string, x: number, y: number, world: World = WORLD): UnitState {
  const u = spawnEnemy(state, world, kind, 'west');
  u.x = x;
  u.y = y;
  u.speed = 0;
  return u;
}

export const shots = (events: GameEvent[], spotId?: string) =>
  events.filter((e) => e.type === 'buildingShot' && (spotId === undefined || e.spotId === spotId)) as Extract<GameEvent, { type: 'buildingShot' }>[];
export const landings = (events: GameEvent[]) =>
  events.filter((e) => e.type === 'projectileLanded') as Extract<GameEvent, { type: 'projectileLanded' }>[];
export const hitsOn = (events: GameEvent[], unitId: number) =>
  events.filter((e) => e.type === 'unitHit' && e.unitId === unitId) as Extract<GameEvent, { type: 'unitHit' }>[];
