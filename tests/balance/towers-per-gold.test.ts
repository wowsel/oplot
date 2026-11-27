/**
 * A static check of the game's numbers (plan 10, part Б, goal 4): an arrow tower is worth its gold.
 * Damage per second against a light enemy, divided by all the gold put into the building, asked of
 * the same rules the battle asks; at every level an arrow tower is not worse than a squad of bowmen.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, buildingAttack, createGame, createWorld, invested, squadOf, type Level } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');

/** A battle with one building of a variant at a level, and the building. */
function standing(spotId: string, variantId: string, level: Level) {
  const s = createGame(WORLD, { seed: 1 });
  s.gold = 1_000_000;
  expect(applyCommand(s, WORLD, { type: 'build', spotId, variantId })).toEqual({ ok: true });
  const b = s.buildings[spotId];
  b.level = level;
  return { s, b };
}

/** Damage a second against a light enemy, for each gold put in. */
function towerPerGold(level: Level): number {
  const { s, b } = standing('T1', 'arrowtower', level);
  const shot = buildingAttack(s, WORLD, b)!;
  const light = CONTENT.combat.damageTable[shot.damageType].light;
  return (shot.damage * light * (shot.targets ?? 1)) / shot.intervalSec / invested(WORLD, b);
}

function bowmenPerGold(level: Level): number {
  const { s, b } = standing('BA1', 'bowmen', level);
  const squad = squadOf(s, WORLD, b)!;
  const light = CONTENT.combat.damageTable[squad.unit.attack.damageType].light;
  return (squad.size * squad.damage * light) / squad.unit.attack.intervalSec / invested(WORLD, b);
}

describe('an arrow tower', () => {
  it.each([1, 2, 3] as const)('deals no less damage per gold than a squad of bowmen at level %i', (level) => {
    expect(towerPerGold(level)).toBeGreaterThanOrEqual(bowmenPerGold(level));
  });
});
