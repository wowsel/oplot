/**
 * «Трофеи». For every twelve enemies the king kills himself — by a blow, an arrow or his ability — one
 * gold in the morning, two a morning at the most. Kills short of a coin are kept for the next night;
 * a morning that paid the most keeps none.
 */
import { giveGold } from '../../sim/mods/actions';
import type { ModDef } from '../../sim/mods/types';
import { KING_ID, type GameState } from '../../sim/state';

export const TROPHIES = { killsPerGold: 12, maxPerMorning: 2 } as const;

/** The king's kills not yet paid for. */
interface Cell { kills: number }

const cellOf = (state: GameState, id: string): Cell => state.modState[id] as unknown as Cell;

export const TROPHIES_PERK: ModDef = {
  id: 'trophies',
  kind: 'perk',
  group: 'economy',
  ownState: {
    initial: () => ({ kills: 0 }),
    isValid: (raw) => typeof raw === 'object' && raw !== null && !Array.isArray(raw) && Object.keys(raw).length === 1
      && Number.isInteger((raw as Partial<Cell>).kills) && (raw as Cell).kills >= 0,
  },
  // The last blow counts: who felled the enemy, not who wounded it.
  onUnitDied({ state, modId }, unit, source) {
    if (unit.side === 'enemy' && source.unitId === KING_ID) cellOf(state, modId).kills += 1;
  },
  onMorning(ctx) {
    const cell = cellOf(ctx.state, ctx.modId);
    const gold = Math.floor(cell.kills / TROPHIES.killsPerGold);
    if (gold > TROPHIES.maxPerMorning) {
      giveGold(ctx, TROPHIES.maxPerMorning);
      cell.kills = 0;
    } else {
      giveGold(ctx, gold);
      cell.kills %= TROPHIES.killsPerGold;
    }
  },
};
