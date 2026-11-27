import { soldiersOf, type GameState, type UnitState } from '../../src/sim';

export * from '../towers/helpers';

/** The soldiers of a barracks on the field, by slot. */
export const squad = (state: GameState, spotId: string): UnitState[] => soldiersOf(state, spotId);

/** Rounded to two places, for comparing positions. */
export const at = (u: UnitState): [number, number] => [Math.round(u.x * 100) / 100, Math.round(u.y * 100) / 100];
