/**
 * Plan 27: the rows of the perk «Орден» beside the loadout it takes the masons' place in.
 *
 *   RUN=order npm run balance                 plays every row on seeds 1…SEEDS and prints the table
 *   SHARD=k/n RUN=order npm run balance       plays the k-th of n parts into balance/.out/order[-<land>]/
 *   MERGE=1 RUN=order npm run balance         puts the parts together and prints the table
 *   LAND=greenford  DIFFICULTY=normal  SEEDS=200
 *   TUNE='{"mage":{"damage":50},"berserker":{"hp":120}}'   a candidate: numbers laid over the units' weapons (`hp`, `speed`: over the units)
 *   OUT=<name>                                the folder in balance/.out, in place of the run's own
 *
 * A row is a strategy with a probe (src/balance/probes.ts) and a loadout. The default loadout's fort
 * perk is the masons; the order's rows have the order in its place. The strategies name towers, which
 * the order locks out, so every row under it carries a probe: `order` (clerics by the mines, mages
 * on the other tower spots), `order-mages`, `order-clerics`.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { LIMITS, playGame, strategyOf, type GameRecord } from '../src/balance';
import { createWorld, type Content } from '../src/sim';
import { contentOf } from './lib/replays';
import { treeOf } from './lib/run';

const LAND = process.env.LAND ?? 'greenford';
const DIFFICULTY = process.env.DIFFICULTY ?? 'normal';
const SEEDS = Number(process.env.SEEDS ?? 200);
const DIR = `balance/.out/${process.env.OUT ?? `order${LAND === 'greenford' ? '' : `-${LAND}`}`}`;
const TUNE = process.env.TUNE ? JSON.parse(process.env.TUNE) as Record<string, Record<string, unknown>> : null;

const BASE = ['banner', 'unbreakable', 'loan', 'masons'];
const ORDER = ['banner', 'unbreakable', 'loan', 'order'];
const ARMY_BASE = ['army', 'unbreakable', 'loan', 'masons'];
const ARMY_ORDER = ['army', 'unbreakable', 'loan', 'order'];

interface Row { strategy: string; perks: string[] }
const HANDS = ['sensible', 'reckless', 'steady'];
const ROWS: Row[] = [
  ...HANDS.flatMap((hand) => [
    { strategy: hand, perks: BASE },
    { strategy: `${hand}+order`, perks: ORDER },
    { strategy: `${hand}+order-mages`, perks: ORDER },
    { strategy: `${hand}+order-clerics`, perks: ORDER },
    // Plan 30: berserkers in the shieldbearers' place — with the clerics behind them, and with mages alone;
    // and in the spearmen's place, beside the shieldbearers, the same two ways.
    { strategy: `${hand}+order+berserkers`, perks: ORDER },
    { strategy: `${hand}+order-mages+berserkers`, perks: ORDER },
    { strategy: `${hand}+order+berserkers-for-spearmen`, perks: ORDER },
    { strategy: `${hand}+order-mages+berserkers-for-spearmen`, perks: ORDER },
  ]),
  ...HANDS.flatMap((hand) => [
    { strategy: `${hand}+infiltrators+knights`, perks: ARMY_BASE },
    { strategy: `${hand}+infiltrators+knights+order`, perks: ARMY_ORDER },
  ]),
];
const keyOf = (r: Row): string => `${r.strategy}@${r.perks.join('+')}`;
const wanted = (): Row[] => {
  const only = process.env.ROWS?.split(',').map((x) => x.trim()).filter(Boolean);
  return only ? ROWS.filter((r) => only.includes(r.strategy) || only.includes(keyOf(r))) : ROWS;
};

/** The content with a candidate's numbers laid over the weapons of the units it names. */
function tuned(content: Content): Content {
  if (!TUNE) return content;
  const units = { ...content.units };
  for (const [id, attack] of Object.entries(TUNE)) {
    if (!units[id]) throw new Error(`TUNE: no unit ${id}`);
    // `hp` and `speed` are the unit's own; everything else is its weapon's.
    const { hp, speed, ...weapon } = attack as { hp?: number; speed?: number };
    units[id] = { ...units[id], ...(hp !== undefined ? { hp } : {}), ...(speed !== undefined ? { speed } : {}), attack: { ...units[id].attack, ...weapon } };
  }
  return { ...content, units };
}

type Games = Record<string, GameRecord[]>;
interface Part { commit: string; land: string; difficulty: string; seeds: number; games: Games }

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
const mean = (xs: number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

function table(games: Games, nights: number): string {
  const out: string[] = [];
  out.push('| Строка | Набор | Побед | Падений короля | Потеряно зданий | Потеряно хозяйств | Замок потерял (сумма долей) | Проигрыши по ночам | Отказов | Зависло |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const r of wanted()) {
    const g = games[keyOf(r)];
    if (!g) continue;
    const lostOn = Array.from({ length: nights }, (_, i) => g.filter((x) => !x.won && x.nights.at(-1)?.night === i + 1 && x.nights.at(-1)?.result !== 'held').length);
    const losses = lostOn.map((n, i) => (n > 0 ? `н${i + 1}: ${n}` : '')).filter(Boolean).join(', ') || '—';
    out.push(`| \`${r.strategy}\` | ${r.perks.join(', ')} | ${pct(mean(g.map((x) => (x.won ? 1 : 0))))} | ${mean(g.map((x) => x.nights.reduce((a, n) => a + n.kingFell, 0))).toFixed(2)} | ${mean(g.map((x) => x.nights.reduce((a, n) => a + n.buildingsLost, 0))).toFixed(2)} | ${mean(g.map((x) => x.nights.reduce((a, n) => a + (n.farmsLost ?? 0), 0))).toFixed(2)} | ${mean(g.map((x) => x.nights.reduce((a, n) => a + n.castleLost, 0))).toFixed(2)} | ${losses} | ${g.reduce((a, x) => a + x.refused.length, 0)} | ${g.reduce((a, x) => a + x.nights.filter((n) => n.result === 'hung').length, 0)} |`);
  }
  return out.join('\n');
}

/** Night by night, a row beside another: of the games that reached the night — the share lost on it, the king's falls, the castle's loss, the seconds with the enemy in the yard. */
function nightly(games: Games, a: Row, b: Row, nights: number): string {
  const ga = games[keyOf(a)], gb = games[keyOf(b)];
  if (!ga || !gb) return '';
  const out = [`\n\`${a.strategy}\` (${a.perks.join(', ')}) против \`${b.strategy}\` (${b.perks.join(', ')}), по ночам: дошло / проиграно на ней / падений короля / замок потерял / враг во дворе, с / потеряно зданий`, '', '| Ночь | A | B |', '|---|---|---|'];
  const cell = (g: GameRecord[], night: number): string => {
    const reached = g.map((x) => x.nights[night - 1]).filter((n) => n !== undefined);
    if (reached.length === 0) return '—';
    return `${reached.length} / ${reached.filter((n) => n.result !== 'held').length} / ${mean(reached.map((n) => n.kingFell)).toFixed(2)} / ${pct(mean(reached.map((n) => n.castleLost)))} / ${mean(reached.map((n) => n.yard)).toFixed(1)} / ${mean(reached.map((n) => n.buildingsLost)).toFixed(2)}`;
  };
  for (let night = 1; night <= nights; night += 1) out.push(`| ${night} | ${cell(ga, night)} | ${cell(gb, night)} |`);
  return out.join('\n');
}

it('plays the rows of the order', () => {
  const tree = treeOf();
  const world = createWorld(tuned(contentOf(DIFFICULTY)), LAND);
  const nights = world.land.nights.length;
  mkdirSync(DIR, { recursive: true });
  let games: Games = {};
  let commit = tree.commit + (tree.dirty ? '+dirty' : '') + (TUNE ? ` TUNE=${JSON.stringify(TUNE)}` : '');
  if (process.env.MERGE === '1') {
    const parts = readdirSync(DIR).filter((f) => /^\d+-of-\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')) as Part);
    if (parts.length === 0) throw new Error(`merge: no parts in ${DIR}`);
    if (new Set(parts.map((p) => `${p.commit} ${p.land} ${p.difficulty} ${p.seeds}`)).size !== 1) throw new Error('merge: the parts were played on different things');
    commit = parts[0].commit;
    for (const p of parts) for (const [key, list] of Object.entries(p.games)) games[key] = [...(games[key] ?? []), ...list];
    for (const list of Object.values(games)) list.sort((x, y) => x.seed - y.seed);
  } else {
    const [k, n] = (process.env.SHARD ?? '1/1').split('/').map(Number);
    const seeds = Array.from({ length: SEEDS }, (_, i) => i + 1).filter((seed) => (seed - 1) % n === k - 1);
    for (const r of wanted()) {
      games[keyOf(r)] = seeds.map((seed) => playGame(world, strategyOf(r.strategy), seed, { ...LIMITS, loadout: { perks: [...r.perks], mutations: [] } }));
    }
    if (process.env.SHARD) {
      const part: Part = { commit, land: LAND, difficulty: DIFFICULTY, seeds: SEEDS, games };
      writeFileSync(`${DIR}/${k}-of-${n}.json`, JSON.stringify(part));
      return;
    }
  }
  if (existsSync(DIR)) writeFileSync(`${DIR}/merged.json`, JSON.stringify({ commit, land: LAND, difficulty: DIFFICULTY, seeds: SEEDS, games }));
  const text = [`«Орден»: ${LAND}, ${DIFFICULTY}, зёрна 1…${SEEDS}, коммит ${commit}`, '', table(games, nights)];
  for (const hand of HANDS) {
    text.push(nightly(games, { strategy: hand, perks: BASE }, { strategy: `${hand}+order`, perks: ORDER }, nights));
  }
  writeFileSync(`${DIR}/report.md`, text.join('\n') + '\n');
  console.log(text.join('\n'));
}, 7_200_000);
