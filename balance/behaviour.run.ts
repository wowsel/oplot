/**
 * What a perk changes in the play (plan 15, design 11.3): the same rows on the same seeds with the
 * loadout and without, and what the collector saw — what was built by the fifth night, where the king
 * stood, who killed the enemies, what the perk paid.
 *
 *   RUN=behaviour LOADOUT=loan npm run balance
 *   ROWS=ownerline,sensible,towers   the rows (these by default)
 *   BLOCK=1:40                       the seeds (these by default)
 *   LAND=stonepass
 *
 * A look, not a measurement of wins: it is printed and goes into no file.
 */
import { it } from 'vitest';
import { LIMITS, blockOf, collector, meanBehaviour, playGame, seedsOf, strategyOf, type Behaviour } from '../src/balance';
import { CONTENT } from '../src/content';
import { createWorld } from '../src/sim';
import { loadoutOf } from './lib/run';

const LAND = process.env.LAND ?? 'greenford';
const ROWS = (process.env.ROWS ?? 'ownerline,sensible,towers').split(',').map((id) => strategyOf(id));

const f1 = (x: number): string => x.toFixed(1);
const map = (m: Record<string, number>): string => Object.entries(m).sort().map(([k, v]) => `${k} ${f1(v)}`).join(', ') || '—';
const line = (b: Behaviour, wins: number, earned: number): string => [
  `побед ${(wins * 100).toFixed(0)}%`,
  `доход за бой ${f1(earned)}`,
  `к ночи 5 (уровней): ${map(b.built)}`,
  `король: от замка ${f1(b.kingDist / Math.max(1, b.kingSteps))} кл., за стенами ${(100 * b.kingOutside / Math.max(1, b.kingSteps)).toFixed(0)}% шагов, на поле ${(100 * b.kingSteps / Math.max(1, b.steps)).toFixed(0)}%`,
  `убил король ${f1(b.kingBlows)} + способностью ${f1(b.kingAbility)} (применений ${f1(b.abilities)}), бойцы ${f1(b.bySoldiers)}, здания ${f1(b.byBuildings)}, перки: ${map(b.byMods)}`,
  `золото перков: ${map(b.goldByMod)}`,
  `стен пало ${f1(b.wallsFell)}, починено ${f1(b.wallsMended)}`,
].join('; ');

it(`looks at the play with and without ${loadoutOf().name} on ${LAND}`, () => {
  const world = createWorld(CONTENT, LAND);
  const seeds = seedsOf(blockOf(process.env.BLOCK ?? '1:40'));
  const { name, loadout } = loadoutOf();
  for (const strategy of ROWS) {
    for (const [label, with_] of [['без', undefined], [name, loadout]] as const) {
      if (label !== 'без' && !with_) continue;
      const all: Behaviour[] = [];
      let wins = 0, earned = 0;
      for (const seed of seeds) {
        const c = collector();
        const g = playGame(world, strategy, seed, { ...LIMITS, watch: c.watch, ...(with_ ? { loadout: with_ } : {}) });
        all.push(c.behaviour);
        wins += g.won ? 1 : 0;
        earned += g.earned;
      }
      console.log(`BEHAVIOUR ${strategy.id} [${label}] ${line(meanBehaviour(all), wins / seeds.length, earned / seeds.length)}`);
    }
  }
}, 7_200_000);
