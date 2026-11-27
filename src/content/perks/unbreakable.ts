/**
 * «Несокрушимый». Once a night the king, struck down, rises instead: with half his health, untouchable
 * for a second and a half. Rising, he throws back the enemies around him, and for three seconds he
 * strikes twice as hard: a fall that is a move of his own, not only a rescue.
 */
import { dist } from '../../sim/geometry';
import { kingOf } from '../../sim/king';
import { triggered } from '../../sim/mods/actions';
import type { ModDef } from '../../sim/mods/types';
import { KING_ID, type GameState } from '../../sim/state';
import { ticks } from '../../sim/time';

export const UNBREAKABLE = {
  /** The share of his full health he rises with. */
  keepShare: 0.5,
  /** Seconds nothing hurts him after it. */
  graceSec: 1.5,
  /** Enemies whose middle is within this many cells of his are thrown back by so many cells, over so many seconds. */
  blastRadius: 2.5,
  blastPush: 2,
  blastSec: 0.3,
  /** For so many seconds from the rescue his blows and his ability do this many times the damage. */
  furySec: 3,
  furyMul: 2,
} as const;

/**
 * The night and the step of the rescue; day 0 means there was none yet. `blast` is set by the rescue
 * and taken off by the next step, which throws the enemies back: the rescue itself happens inside a
 * blow, where nobody else is to be moved.
 */
interface Cell { usedOnDay: number; usedTick: number; blast: boolean }

const cellOf = (state: GameState, id: string): Cell => state.modState[id] as unknown as Cell;
const isCount = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;

export const UNBREAKABLE_PERK: ModDef = {
  id: 'unbreakable',
  kind: 'perk',
  group: 'king',
  ownState: {
    initial: () => ({ usedOnDay: 0, usedTick: 0, blast: false }),
    isValid: (raw) => typeof raw === 'object' && raw !== null && !Array.isArray(raw) && Object.keys(raw).length === 3
      && isCount((raw as Partial<Cell>).usedOnDay) && isCount((raw as Partial<Cell>).usedTick) && typeof (raw as Partial<Cell>).blast === 'boolean',
  },
  beforeUnitDeath(ctx, hit) {
    const { state, modId } = ctx;
    const { unit } = hit;
    if (unit.id !== KING_ID || state.phase !== 'night') return false;
    const cell = cellOf(state, modId);
    if (cell.usedOnDay === state.day) return false;
    cell.usedOnDay = state.day;
    cell.usedTick = state.tick;
    cell.blast = true;
    // The effect of a rush without the rush: nothing hurts him and he passes through the crowd.
    unit.effects = unit.effects.filter((e) => e.kind !== 'rush');
    unit.effects.push({ kind: 'rush', ticksLeft: ticks(UNBREAKABLE.graceSec) });
    triggered(ctx, { x: unit.x, y: unit.y });
    return Math.ceil(unit.maxHp * UNBREAKABLE.keepShare);
  },
  // The step after the rescue: everyone around him is thrown straight away from him.
  onStep({ state, world, modId }) {
    const cell = cellOf(state, modId);
    if (!cell.blast) return;
    cell.blast = false;
    const king = kingOf(state);
    if (!king || king.hp <= 0) return;
    const steps = Math.max(1, ticks(UNBREAKABLE.blastSec));
    for (const e of state.units) {
      // What flies is above the blast.
      if (e.side !== 'enemy' || e.hp <= 0 || world.content.units[e.kind].behaviour === 'flyer') continue;
      const d = dist(king, e);
      if (d > UNBREAKABLE.blastRadius) continue;
      const ax = d > 0 ? (e.x - king.x) / d : state.king.faceX, ay = d > 0 ? (e.y - king.y) / d : state.king.faceY;
      e.effects = e.effects.filter((f) => f.kind !== 'knockback');
      e.effects.push({ kind: 'knockback', ticksLeft: steps, dx: (ax * UNBREAKABLE.blastPush) / steps, dy: (ay * UNBREAKABLE.blastPush) / steps });
    }
  },
  // The fury: his own blows only, on the night of the rescue and for its seconds.
  liveDamage({ state, modId }, attacker, _target, damage) {
    if (attacker.id !== KING_ID) return damage;
    const cell = cellOf(state, modId);
    const raging = cell.usedOnDay === state.day && state.phase === 'night' && state.tick < cell.usedTick + ticks(UNBREAKABLE.furySec);
    return raging ? damage * UNBREAKABLE.furyMul : damage;
  },
  // The step of a rescue means nothing on another night: the morning wipes it, so a save holds none.
  onMorning({ state, modId }) {
    const cell = cellOf(state, modId);
    cell.usedTick = 0;
    cell.blast = false;
  },
};
