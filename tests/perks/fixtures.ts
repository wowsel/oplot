/**
 * The perks of the game on the frozen content of the tests: the numbers of a perk are a part of the
 * perk, the numbers of the world are those of the fixture.
 */
import { expect } from 'vitest';
import { PERKS } from '../../src/content/perks';
import { INSURANCE_PERK } from '../../src/content/perks/insurance';
import { CONTENT } from '../fixture';
import { applyCommand, createGame, createWorld, spawnEnemy, type Command, type Content, type GameState, type UnitState } from '../../src/sim';

/** With «Страховка», which is held back from the game's own record but kept under test. */
export const PERK_CONTENT: Content = { ...CONTENT, mods: { ...PERKS, [INSURANCE_PERK.id]: INSURANCE_PERK } };
export const WORLD = createWorld(PERK_CONTENT, 'greenford');

export const tell = (s: GameState, cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };

/** A battle by day with the perks, plenty of gold and what is built. */
export function battle(perks: string[], build: [string, string][] = [], seed = 5): GameState {
  const s = createGame(WORLD, { seed, loadout: { perks, mutations: [] } });
  s.gold = 9999;
  for (const [spotId, variantId] of build) tell(s, { type: 'build', spotId, variantId });
  return s;
}

/** Starts a night nobody comes to by himself; it does not end while the far-off one is still to come. */
export function quiet(s: GameState): GameState {
  tell(s, { type: 'startNight' });
  s.spawns = [{ atTick: 1_000_000, gateId: 'west', enemy: 'marauder' }];
  return s;
}

export const night = (perks: string[], build: [string, string][] = [], seed = 5): GameState => quiet(battle(perks, build, seed));

/** An enemy put where the test wants it, with as much health as it wants. */
export function foe(s: GameState, kind: string, x: number, y: number, hp?: number): UnitState {
  const u = spawnEnemy(s, WORLD, kind, 'west');
  u.x = x; u.y = y;
  if (hp !== undefined) { u.hp = hp; u.maxHp = hp; }
  return u;
}
