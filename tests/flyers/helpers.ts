/** Plan 29: the frozen content of the mechanics' tests with one that flies, and a catapult whose stone keeps to the ground. */
import { expect } from 'vitest';
import { CONTENT } from '../fixture';
import {
  applyCommand, createGame, createWorld, drainEvents, soldiersOf, spawnEnemy, step,
  type Command, type Content, type GameEvent, type GameState, type UnitState,
} from '../../src/sim';

export const WITH_BATS: Content = {
  ...CONTENT,
  units: {
    ...CONTENT.units,
    bat: {
      id: 'bat', side: 'enemy', behaviour: 'flyer', hp: 26, armor: 'light', speed: 2.6, radius: 0.2,
      attack: { damage: 4, damageType: 'normal', intervalSec: 1, range: 0.3 },
      raid: { biteSec: 20, maxSec: 75, overWalls: 1 },
    },
  },
  buildings: {
    ...CONTENT.buildings,
    tower: { ...CONTENT.buildings.tower, variants: CONTENT.buildings.tower.variants.map((v) => (v.id === 'catapult' ? { ...v, attack: { ...v.attack!, ground: true as const } } : v)) },
  },
};
export const WORLD = createWorld(WITH_BATS, 'greenford');

export function tell(s: GameState, cmd: Command): void {
  expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true });
}

/** A night nobody comes to by the schedule, with these buildings ("spot:variant" or "spot:variant:level") standing and the king far from everybody. */
export function night(built: string[] = []): GameState {
  const s = createGame(WORLD, { seed: 7 });
  s.gold = 9999;
  tell(s, { type: 'upgrade', spotId: 'castle', variantId: 'court' });
  tell(s, { type: 'upgrade', spotId: 'castle' });
  for (const entry of built) {
    const [spotId, variantId, level] = entry.split(':');
    tell(s, { type: 'build', spotId, variantId });
    for (let l = 2; l <= Number(level ?? 1); l += 1) tell(s, { type: 'upgrade', spotId });
  }
  tell(s, { type: 'startNight' });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  s.events = [];
  const king = s.units.find((u) => u.kind === 'king')!;
  king.x = 13.5; king.y = 13.5;
  return s;
}

/** An enemy put somewhere, with health enough for the whole test unless told otherwise; one of the ground stands still. */
export function post(s: GameState, kind: string, x: number, y: number, hp = 100000): UnitState {
  const u = spawnEnemy(s, WORLD, kind, 'west');
  Object.assign(u, { x, y, hp, maxHp: hp });
  if (kind !== 'bat') u.speed = 0;
  return u;
}

/** A bat that hangs where it is put: it neither flies on nor bites. */
export function hung(s: GameState, x: number, y: number, hp = 100000): UnitState {
  const u = post(s, 'bat', x, y, hp);
  u.effects.push({ kind: 'stun', ticksLeft: 1_000_000 });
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
export const hitsOn = (events: GameEvent[], u: UnitState) => of(events, 'unitHit').filter((e) => e.unitId === u.id);
