/**
 * Plan 27: the frozen content of the mechanics' tests with the houses of an order on the tower spots —
 * mages and clerics with numbers of their own, written here and not taken from the game's content.
 */
import { expect } from 'vitest';
import { CONTENT } from '../fixture';
import {
  applyCommand, createGame, createWorld, drainEvents, soldiersOf, spawnEnemy, step,
  type Command, type Content, type GameEvent, type GameState, type ModDef, type UnitState, type World,
} from '../../src/sim';

export const ORDER: ModDef = {
  id: 'order', kind: 'perk', group: 'fort',
  flags: ['unlock.mages', 'unlock.clerics', 'lock.arrowtower', 'lock.catapult'],
};
/** A perk that makes every blow of the player's twice as hard: what must not make the mending stronger. */
export const DOUBLE: ModDef = { id: 'double', kind: 'perk', liveDamage: (_ctx, _attacker, _target, damage) => damage * 2 };

export const WITH_ORDER: Content = {
  ...CONTENT,
  mods: { [ORDER.id]: ORDER, [DOUBLE.id]: DOUBLE },
  units: {
    ...CONTENT.units,
    mage: {
      id: 'mage', side: 'ally', hp: 30, armor: 'light', speed: 2.1, radius: 0.28,
      attack: { damage: 12, damageType: 'normal', intervalSec: 2.4, range: 5, projectileSpeed: 10, splash: 1, sheep: { every: 3, sec: 4, speedMul: 0.5 } },
    },
    cleric: {
      id: 'cleric', side: 'ally', hp: 30, armor: 'light', speed: 2.1, radius: 0.28,
      attack: { damage: 6, damageType: 'normal', intervalSec: 1.5, range: 4, heal: { range: 4 }, bless: { range: 4 } },
    },
  },
  buildings: {
    ...CONTENT.buildings,
    tower: {
      ...CONTENT.buildings.tower,
      variants: [
        ...CONTENT.buildings.tower.variants,
        { id: 'mages', costs: [5, 9, 14], squad: { unit: 'mage', size: 2, sizeByLevel: [2, 2, 3] }, locked: true },
        { id: 'clerics', costs: [5, 9, 14], squad: { unit: 'cleric', size: 2, sizeByLevel: [2, 2, 3] }, locked: true },
      ],
    },
  },
};

export const WORLD = createWorld(WITH_ORDER, 'greenford');

export function tell(s: GameState, cmd: Command, world: World = WORLD): void {
  expect(applyCommand(s, world, cmd)).toEqual({ ok: true });
}

/** A battle with plenty of gold, by day. */
export function game(perks: string[] = ['order'], world: World = WORLD): GameState {
  const s = createGame(world, { seed: 7, loadout: { perks, mutations: [] } });
  s.gold = 9999;
  return s;
}

/** A night nobody comes to, with these buildings ("spot:variant") standing and the king far from everybody. */
export function night(built: string[], perks: string[] = ['order'], level: 1 | 2 | 3 = 1): GameState {
  const s = game(perks);
  if (level >= 2) tell(s, { type: 'upgrade', spotId: 'castle', variantId: 'court' });
  if (level >= 3) tell(s, { type: 'upgrade', spotId: 'castle' });
  for (const entry of built) {
    const [spotId, variantId] = entry.split(':');
    tell(s, { type: 'build', spotId, variantId });
    for (let l = 2; l <= level; l += 1) tell(s, { type: 'upgrade', spotId });
  }
  tell(s, { type: 'startNight' });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  s.events = [];
  const king = s.units.find((u) => u.kind === 'king')!;
  king.x = 13.5; king.y = 13.5;
  return s;
}

/** An enemy that stands where it is put, with health enough for the whole test unless told otherwise. */
export function post(s: GameState, kind: string, x: number, y: number, hp = 100000): UnitState {
  const u = spawnEnemy(s, WORLD, kind, 'west');
  Object.assign(u, { x, y, hp, maxHp: hp, speed: 0 });
  return u;
}

export function run(s: GameState, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 30) && s.phase === 'night'; i += 1) {
    step(s, WORLD);
    events.push(...drainEvents(s));
  }
  return events;
}

export const squad = (s: GameState, spotId: string): UnitState[] => soldiersOf(s, spotId);
export const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e) => e.type === type) as Extract<GameEvent, { type: T }>[];
