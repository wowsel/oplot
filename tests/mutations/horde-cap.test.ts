/**
 * Plan 26, the data: «Орда» never brings more enemies than the game is built for — on any land, on
 * any night, with no deep mine, one or two, alone or with any other mutation the land offers. More would be an exception as the night
 * begins: the game would fall.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, nightSchedule, offeredMutations, spawnsOf, startNight, type Content, type GameState, type World } from '../../src/sim';

/** A battle on its `day` with so many deep mines built. */
function battle(world: World, mutations: string[], mines: number, day: number): GameState {
  const s = createGame(world, { seed: 1, loadout: { perks: ['farming'], mutations } });
  s.gold = 9999;
  // A land with fewer mines than that has as many as it has.
  const spots = world.land.spots.filter((x) => x.kind === 'mine').slice(0, mines);
  for (const spot of spots) expect(applyCommand(s, world, { type: 'build', spotId: spot.id, variantId: 'deepmine' })).toEqual({ ok: true });
  s.day = day;
  return s;
}
const coming = (s: GameState, world: World): number => spawnsOf(world, nightSchedule(s, world)).length;

const CASES = Object.keys(CONTENT.lands).map((landId) => ({ landId }));

describe.each(CASES)('«Орда» on $landId', ({ landId }) => {
  const world = createWorld(CONTENT, landId);
  const content = world.content;
  const cap = content.combat.maxNightEnemies;
  const nights = Array.from({ length: content.economy.nights }, (_, i) => i + 1);

  it('keeps every night within the limit, with no deep mine, one or two, and the night begins', () => {
    for (const day of nights) {
      for (const mines of [0, 1, 2]) {
        const s = battle(world, ['horde'], mines, day);
        expect(coming(s, world), `night ${day}, ${mines} deep mines`).toBeLessThanOrEqual(cap);
        expect(() => startNight(s, world), `night ${day}, ${mines} deep mines`).not.toThrow();
        expect(s.spawns.length).toBe(coming(battle(world, ['horde'], mines, day), world));
      }
    }
  });

  it('with any other mutation the land offers, alone or beside the horde, no night goes over the limit', () => {
    const others = offeredMutations(content, landId).filter((id) => id !== 'horde');
    for (const mutations of [...others.map((id) => [id]), ...others.map((id) => ['horde', id])]) {
      for (const day of nights) {
        const s = battle(world, mutations, 2, day);
        expect(coming(s, world), `night ${day}, ${mutations.join('+')}`).toBeLessThanOrEqual(cap);
        expect(() => startNight(s, world), `night ${day}, ${mutations.join('+')}`).not.toThrow();
      }
    }
  });

  it('brings more than the night without it and never fewer of anything', () => {
    for (const day of nights) {
      for (const mines of [0, 2]) {
        const plain = coming(battle(world, [], mines, day), world), horde = coming(battle(world, ['horde'], mines, day), world);
        if (plain === 0) continue;
        expect(horde, `night ${day}, ${mines} deep mines`).toBeGreaterThan(plain);
        // The real growth: the lone ones do not grow, so it is a little under 1.4 on some nights and never above 1.5.
        // On the land of the march the late nights are made of chiefs, brutes and rams by ones, twos and threes,
        // which grow little or not at all: 1.24 on its ninth night with two deep mines. And a night the clamp
        // holds at the limit grows by what room there is: the tenth there is 125 without it, 150 with
        // (found at the merge with plan 25).
        if (horde < cap) expect(horde / plain, `night ${day}, ${mines} deep mines`).toBeGreaterThan(world.land.march ? 1.2 : 1.25);
        expect(horde / plain, `night ${day}, ${mines} deep mines`).toBeLessThanOrEqual(1.5);
      }
    }
  });

  it('is held by its own clamp where the limit is nearer: no night is refused that would begin without it', () => {
    const tight: Content = { ...content, combat: { ...content.combat, maxNightEnemies: 60 } };
    const small = createWorld(tight, landId);
    for (const day of nights) {
      for (const mines of [0, 2]) {
        if (coming(battle(world, [], mines, day), world) > 60) continue;
        const s = battle(small, ['horde'], mines, day);
        expect(() => startNight(s, small), `night ${day}, ${mines} deep mines`).not.toThrow();
        expect(s.spawns.length).toBeLessThanOrEqual(60);
      }
    }
  });
});

it('the fullest night under «Орда» today', () => {
  let worst = { n: 0, at: '' };
  for (const { landId } of CASES) {
    const world = createWorld(CONTENT, landId);
    for (let day = 1; day <= CONTENT.economy.nights; day += 1) {
      const n = coming(battle(world, ['horde'], 2, day), world);
      if (n > worst.n) worst = { n, at: `${landId}, night ${day}, two deep mines` };
    }
  }
  console.log(`HORDE the fullest night: ${worst.n} of ${CONTENT.combat.maxNightEnemies} (${worst.at})`);
  expect(worst.n).toBeLessThanOrEqual(CONTENT.combat.maxNightEnemies);
});
