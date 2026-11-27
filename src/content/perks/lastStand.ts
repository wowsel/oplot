/**
 * «Последний рубеж». While the castle has less than half its health, the king and the soldiers of
 * the barracks within six cells of it strike half as hard again. Once a battle the castle lives
 * through a blow that would have brought it down, and nothing hurts it for three seconds after.
 */
import { CASTLE_SPOT } from '../../sim/defs';
import { dist } from '../../sim/geometry';
import { triggered } from '../../sim/mods/actions';
import type { ModDef } from '../../sim/mods/types';
import { maxHp } from '../../sim/rules';
import { KING_ID, type GameState } from '../../sim/state';
import { centreOf } from '../../sim/world';

/** Cells from the middle of the castle to the middle of the one who strikes. */
const NEAR = 6;
const HARDER = 1.5;
/** Steps the castle cannot be hurt for after its rescue: three seconds. */
const SHIELD_TICKS = 90;

/**
 * The night and the step of the rescue; day 0 means it is still to come. There is no flag to reset:
 * the shield holds only on that night and for those steps, so another night, or a battle read from a
 * save (always a day), has none.
 */
interface Cell { usedDay: number; usedTick: number }

const cellOf = (state: GameState, id: string): Cell => state.modState[id] as unknown as Cell;
const isCount = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const shielded = (state: GameState, cell: Cell): boolean =>
  cell.usedDay !== 0 && state.phase === 'night' && state.day === cell.usedDay && state.tick < cell.usedTick + SHIELD_TICKS;

export const LAST_STAND: ModDef = {
  id: 'lastStand',
  kind: 'perk',
  group: 'army',
  ownState: {
    initial: () => ({ usedDay: 0, usedTick: 0 }),
    isValid: (raw) => typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      && Object.keys(raw).length === 2 && isCount((raw as Partial<Cell>).usedDay) && isCount((raw as Partial<Cell>).usedTick),
  },
  // Called for every blow: who strikes and from where first, the castle's health last.
  liveDamage({ state, world, mods }, attacker, _target, damage) {
    if (attacker.id !== KING_ID && !(attacker.soldier !== null && world.spots.has(attacker.soldier.squad))) return damage;
    if (dist(centreOf(world.land.castle), attacker) > NEAR) return damage;
    const castle = state.buildings[CASTLE_SPOT];
    if (castle.hp <= 0 || castle.hp * 2 >= maxHp(state, world, castle, mods)) return damage;
    return damage * HARDER;
  },
  beforeBuildingDamage({ state, modId }, hit) {
    return hit.building.spotId === CASTLE_SPOT && shielded(state, cellOf(state, modId)) ? 0 : hit.amount;
  },
  beforeBuildingDestroyed(ctx, hit) {
    const { state, world, modId } = ctx;
    const cell = cellOf(state, modId);
    if (hit.building.spotId !== CASTLE_SPOT || cell.usedDay !== 0) return false;
    cell.usedDay = state.day;
    cell.usedTick = state.tick;
    triggered(ctx, centreOf(world.land.castle));
    return true;
  },
};
