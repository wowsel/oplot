import { expect } from 'vitest';
import { CONTENT } from '../fixture';
import {
  CASTLE_SPOT, addTimer, applyCommand, createGame, createWorld, endNight,
  type Command, type Content, type DamageSource, type GameState, type Json, type ModDef, type Reject,
} from '../../src/sim';

/**
 * Perks and mutations that exist only in tests. They are cut from the real ones of stage 3 and are
 * here to prove that the mechanism can carry them.
 */
export const MODS: Record<string, ModDef> = {
  masons: {
    id: 'masons',
    stats: [{ stat: 'building.maxHp', op: 'mul', value: 1.4, only: { kinds: ['wall', 'tower'] } }],
  },
  treasury: {
    id: 'treasury',
    stats: [
      { stat: 'startGold', op: 'add', value: 6 },
      { stat: 'building.income', op: 'add', value: 1, only: { kinds: ['castle'] } },
    ],
  },
  poverty: {
    id: 'poverty',
    stats: [
      { stat: 'startGold', op: 'mul', value: 0.5 },
      { stat: 'building.income', op: 'atMost', value: 0, only: { kinds: ['castle'] } },
    ],
  },
  insurance: {
    id: 'insurance',
    stats: [{ stat: 'building.repairCost', op: 'atMost', value: 0, only: { kinds: ['mine'] } }],
  },
  ruinAll: { id: 'ruinAll', flags: ['allBuildingsRuin'] },
  bakers: { id: 'bakers', flags: ['unlock.bakery'] },
  hourglass: { id: 'hourglass', stats: [{ stat: 'dayLimitTicks', op: 'add', value: 1800 }] },
  // Once per battle the castle survives a hit that would have destroyed it.
  lastStand: {
    id: 'lastStand',
    ownState: { initial: () => ({ used: false }), isValid: (raw) => isUsed(raw) },
    beforeBuildingDestroyed({ state }, hit) {
      const cell = state.modState.lastStand as { used: boolean };
      if (hit.building.spotId !== CASTLE_SPOT || cell.used) return false;
      cell.used = true;
      return true;
    },
  },
  thickWalls: {
    id: 'thickWalls',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.kind === 'wall' ? hit.amount / 2 : hit.amount),
  },
  // Listed after lastStand on purpose: a hit this makes survivable must not use up the castle's one rescue.
  moat: {
    id: 'moat',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.spotId === CASTLE_SPOT ? hit.amount / 10 : hit.amount),
  },
  // A faulty modifier: its answer is not a number.
  brokenTowers: {
    id: 'brokenTowers',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.kind === 'tower' ? NaN : hit.amount),
  },
  ghostMills: {
    id: 'ghostMills',
    beforeBuildingDamage: (_ctx, hit) => (hit.building.kind === 'mill' ? 0 : hit.amount),
  },
  horde: {
    id: 'horde',
    transformSchedule: (_ctx, schedule) =>
      schedule.map((w) => ({ ...w, units: w.units.map((u) => ({ ...u, count: Math.ceil(u.count * 1.4) })) })),
  },
  stragglers: {
    id: 'stragglers',
    transformSchedule: (_ctx, schedule) =>
      schedule.map((w) => ({ ...w, units: w.units.map((u) => ({ ...u, count: u.count + 1 })) })),
  },
  // Writes down every timer that runs out, and starts a follow-up when asked to.
  echo: {
    id: 'echo',
    ownState: { initial: () => [], isValid: (raw) => Array.isArray(raw) },
    onTimer({ state }, timer) {
      (state.modState.echo as Json[]).push(timer.data);
      if (timer.data === 'again') addTimer(state, 'echo', 2, 'follow-up');
    },
  },
};

function isUsed(raw: unknown): boolean {
  return typeof raw === 'object' && raw !== null && typeof (raw as { used?: unknown }).used === 'boolean';
}

const mill = CONTENT.buildings.mill;

/** The real game plus the test modifiers and two more mill variants: one locked, one that doubles its own health. */
export const TEST_CONTENT: Content = {
  ...CONTENT,
  buildings: {
    ...CONTENT.buildings,
    mill: {
      ...mill,
      variants: [
        ...mill.variants,
        { id: 'bakery', locked: true, income: { type: 'flat', perLevel: [3, 5, 8] } },
        {
          id: 'stonemill',
          mod: {
            id: 'variant.stonemill',
            stats: [{ stat: 'building.maxHp', op: 'mul', value: 2, only: { owner: true } }],
            // A stone mill draws a pack of hounds every night.
            transformSchedule: (_ctx, schedule) => [...schedule, { atSec: 5, gateId: 'west', units: [{ enemy: 'hound', count: 2 }] }],
          },
        },
      ],
    },
  },
  mods: MODS,
};

export const world = createWorld(TEST_CONTENT, 'greenford');
export const HIT: DamageSource = { via: 'effect' };

/** A battle with the given perks and mutations. `gold` overrides the starting gold. */
export function game(perks: string[] = [], mutations: string[] = [], gold?: number): GameState {
  const state = createGame(world, { seed: 42, loadout: { perks, mutations } });
  if (gold !== undefined) state.gold = gold;
  return state;
}

export function accept(state: GameState, cmd: Command): void {
  expect(applyCommand(state, world, cmd)).toEqual({ ok: true });
}

export function refuse(state: GameState, cmd: Command, reason: Reject): void {
  const before = structuredClone(state);
  expect(applyCommand(state, world, cmd)).toEqual({ ok: false, reason });
  expect(state).toEqual(before);
}

export function quietNight(state: GameState): void {
  accept(state, { type: 'startNight' });
  endNight(state, world);
}
