/**
 * Plan 14: with the empty loadout a battle goes step for step as it did. The golden file was written
 * before the simulation was touched; this test plays the same battles and compares.
 *
 * The file is written only under UPDATE_GOLDEN=1, and only by a commit that changes nothing in
 * src/sim: the numbers of the content changed (waves, balance), the reason in the commit's message.
 * It proves the path with the empty loadout and nothing about the perks.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { LANDS, MARCH_LANDS, MARCH_PLAYERS, PLAYERS, SEEDS, contentPrint, goldenNow, traceOf, type Golden } from './trace';

const FILE = 'tests/proof/golden.json';

describe('a battle with the empty loadout', () => {
  if (process.env.UPDATE_GOLDEN === '1') {
    it('is written down as the golden file', () => {
      writeFileSync(FILE, JSON.stringify(goldenNow(), null, 1) + '\n');
    }, 300_000);
    return;
  }

  it('has its golden file', () => {
    expect(existsSync(FILE), `${FILE} is missing: it is written only under UPDATE_GOLDEN=1`).toBe(true);
  });

  const golden = (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { content: '', battles: [], march: [] }) as Golden;
  const sameContent = golden.content === contentPrint(CONTENT);

  it('is played on the content the golden file was written for', () => {
    expect(contentPrint(CONTENT), 'the content has changed: the golden file may be rewritten (UPDATE_GOLDEN=1) by a commit that touches nothing in src/sim').toBe(golden.content);
    expect(golden.battles.map((b) => `${b.land}/${b.strategy}/${b.seed}`)).toEqual(LANDS.flatMap((land) => PLAYERS.flatMap((p) => SEEDS.map((seed) => `${land}/${p.id}/${seed}`))));
    expect((golden.march ?? []).map((b) => `${b.land}/${b.strategy}/${b.seed}`)).toEqual(MARCH_LANDS.flatMap((land) => MARCH_PLAYERS.flatMap((p) => SEEDS.map((seed) => `${land}/${p.id}/${seed}`))));
  });

  for (const land of LANDS) {
    for (const player of PLAYERS) {
      it(`goes step for step as it did: ${land}, ${player.id}`, () => {
        for (const seed of SEEDS) {
          const was = golden.battles.find((b) => b.land === land && b.strategy === player.id && b.seed === seed);
          const why = sameContent ? 'the content is the same and the battle is another: a fault in the simulation' : 'the content has changed';
          expect(traceOf(land, player, seed), `${land}, ${player.id}, seed ${seed}: ${why}`).toEqual(was);
        }
      }, 120_000);
    }
  }

  // The second list (plan 25): the land of the march.
  for (const land of MARCH_LANDS) {
    for (const player of MARCH_PLAYERS) {
      it(`goes step for step as it did on the march: ${land}, ${player.id}`, () => {
        for (const seed of SEEDS) {
          const was = (golden.march ?? []).find((b) => b.land === land && b.strategy === player.id && b.seed === seed);
          const why = sameContent ? 'the content is the same and the battle is another: a fault in the simulation' : 'the content has changed';
          expect(traceOf(land, player, seed), `${land}, ${player.id}, seed ${seed}: ${why}`).toEqual(was);
        }
      }, 120_000);
    }
  }
});
