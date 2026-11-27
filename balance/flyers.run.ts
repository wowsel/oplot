/**
 * Plan 29: the rows of the ford with those that fly and without them.
 *
 *   RUN=flyers npm run balance                plays every row on seeds 1…SEEDS and prints the table
 *   SHARD=k/n RUN=flyers npm run balance      plays the k-th of n parts (k from 1) into balance/.out/<OUT>/
 *   MERGE=1 RUN=flyers npm run balance        puts the parts together and prints the table
 *   BATS=0                                    the same land with nobody that flies in its nights: the rows as they were before the plan
 *   PREFER=none | bowmen | all                who shoots the fast first: nobody (as before the plan), the bowmen and the king's bow, or the towers and the Citadel too
 *   LAND=greenford  DIFFICULTY=normal  SEEDS=200  OUT=flyers
 *   TUNE='{"bat":{"hp":30}}'                  a candidate: numbers laid over the units
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { LIMITS, botRow, playGame, strategyOf, type GameRecord } from '../src/balance';
import { createWorld, type Content } from '../src/sim';
import { contentOf } from './lib/replays';
import { treeOf } from './lib/run';

const LAND = process.env.LAND ?? 'greenford';
const DIFFICULTY = process.env.DIFFICULTY ?? 'normal';
const SEEDS = Number(process.env.SEEDS ?? 200);
const BATS = process.env.BATS !== '0';
const DIR = `balance/.out/${process.env.OUT ?? (BATS ? 'flyers' : 'flyers-before')}`;
const TUNE = process.env.TUNE ? JSON.parse(process.env.TUNE) as Record<string, Record<string, unknown>> : null;

const DEFAULT = ['banner', 'unbreakable', 'loan', 'masons'];
const OWNER = ['loan', 'royalBow', 'army', 'masons'];
const ORDER = ['banner', 'unbreakable', 'loan', 'order'];
interface Row { strategy: string; perks: string[]; mutations?: string[]; /** The row's name where the strategy's is not enough. */ name?: string }
const nameOf = (r: Row): string => r.name ?? r.strategy;
const ROWS: Row[] = [
  { strategy: 'sensible', perks: DEFAULT }, { strategy: 'reckless', perks: DEFAULT }, { strategy: 'steady', perks: DEFAULT },
  { strategy: 'owner6', perks: OWNER }, { strategy: 'owner6+no-arrows', perks: OWNER },
  // The owner's game under the order, with his own posts — eight squads close together at the gates.
  { strategy: 'owner7', perks: ['loan', 'royalBow', 'army', 'order'] },
  { strategy: 'sensible+no-arrows', perks: ['army', 'unbreakable', 'loan', 'masons'] },
  { strategy: 'sensible+order', perks: ORDER }, { strategy: 'reckless+order', perks: ORDER }, { strategy: 'steady+order', perks: ORDER },
  { strategy: 'sensible+order-clerics', perks: ORDER },
  // The king who does not come back till morning, with the loan and without: where a blunt answer to the bats showed.
  { strategy: 'sensible', perks: DEFAULT, mutations: ['fragileKing'], name: 'sensible/fragileKing' },
  { strategy: 'sensible', perks: ['banner', 'unbreakable', 'masons'], mutations: ['fragileKing'], name: 'sensible/fragileKing-noloan' },
  { strategy: 'sensible+order+berserkers', perks: ORDER }, { strategy: 'reckless+order+berserkers', perks: ORDER }, { strategy: 'steady+order+berserkers', perks: ORDER },
];
const keyOf = (r: Row): string => `${nameOf(r)}@${r.perks.join('+')}`;
const wanted = (): Row[] => {
  const only = process.env.ROWS?.split(',').map((x) => x.trim()).filter(Boolean);
  return only ? ROWS.filter((r) => only.includes(nameOf(r))) : ROWS;
};

function contentNow(): Content {
  let content = contentOf(DIFFICULTY);
  const flies = (kind: string): boolean => content.units[kind]?.behaviour === 'flyer';
  if (!BATS) {
    const land = content.lands[LAND];
    const nights = land.nights.map((n) => n.map((w) => ({ ...w, units: w.units.filter((u) => !flies(u.enemy)) })).filter((w) => w.units.length > 0));
    content = { ...content, lands: { ...content.lands, [LAND]: { ...land, nights } } };
  }
  // The rule «the fast first» taken off whoever has it, or off the buildings alone: the rows as they were before it.
  const prefer = process.env.PREFER ?? 'all';
  if (prefer !== 'all') {
    const plain = <T extends { prefer?: unknown }>(attack: T): T => ({ ...attack, prefer: undefined });
    const buildings = { ...content.buildings, tower: { ...content.buildings.tower, variants: content.buildings.tower.variants.map((v) => (v.attack ? { ...v, attack: plain(v.attack) } : v)) } };
    // The Citadel's shots are records of its variant's modifier, one a level.
    const castle = { ...content.buildings.castle, variants: content.buildings.castle.variants.map((v) => (v.mod?.records ? { ...v, mod: { ...v.mod, records: v.mod.records.map((r) => (r.slot === 'building.attack' && Array.isArray(r.value) ? { ...r, value: r.value.map((x: object | null) => (x ? plain(x) : x)) } : r)) } } : v)) };
    content = { ...content, buildings: { ...buildings, castle } as Content['buildings'] };
    if (prefer === 'none') {
      const units = { ...content.units, bowman: { ...content.units.bowman, attack: plain(content.units.bowman.attack) } };
      const noBow = Object.fromEntries(Object.entries(content.mods).map(([id, m]) => [id, m.records ? { ...m, records: m.records.map((r) => (r.slot === 'king.weapon' ? { ...r, value: plain(r.value as object) } : r)) } : m])) as Content['mods'];
      content = { ...content, units, mods: noBow };
    }
  }
  // PACKS=5:6,7:7,10:7+0 — the flyers' packs of a night recounted, in the schedule's order; 0 takes a pack away.
  if (process.env.PACKS) {
    const land = content.lands[LAND];
    const nights = [...land.nights];
    for (const part of process.env.PACKS.split(',')) {
      const [n, counts] = part.split(':');
      const left = counts.split('+').map(Number);
      nights[Number(n) - 1] = nights[Number(n) - 1]
        .map((w) => ({ ...w, units: w.units.map((u) => (flies(u.enemy) ? { ...u, count: left.shift() ?? u.count } : u)).filter((u) => u.count > 0) }))
        .filter((w) => w.units.length > 0);
    }
    content = { ...content, lands: { ...content.lands, [LAND]: { ...land, nights } } };
  }
  // CROWD=0: the crowd at a house by the road waits as long as somebody strikes, as before the owner's fourth game.
  if (process.env.CROWD === '0') { const { crowdWaitSec: _, ...combat } = content.combat; content = { ...content, combat }; }
  else if (process.env.CROWD) content = { ...content, combat: { ...content.combat, crowdWaitSec: Number(process.env.CROWD) } };
  if (TUNE) {
    const units = { ...content.units };
    for (const [id, over] of Object.entries(TUNE)) {
      if (!units[id]) throw new Error(`TUNE: no unit ${id}`);
      const { attack, raid, ...rest } = over as { attack?: object; raid?: object };
      units[id] = { ...units[id], ...rest, attack: { ...units[id].attack, ...attack }, ...(units[id].raid ? { raid: { ...units[id].raid!, ...raid } } : {}) };
    }
    content = { ...content, units };
  }
  return content;
}

type Games = Record<string, GameRecord[]>;
interface Part { stamp: string; games: Games }
const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
const mean = (xs: number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
const sum = (g: GameRecord, f: (n: GameRecord['nights'][number]) => number): number => g.nights.reduce((a, n) => a + f(n), 0);

function table(games: Games, nights: number): string {
  const out = ['| Строка | Набор | Побед | Свободных ночей | Падений короля | Хозяйств потеряно | Партий с потерей хозяйства | Стен пало | Замок потерял (сумма долей) | Проигрыши по ночам | Отказов | Зависло |', '|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of wanted()) {
    const g = games[keyOf(r)];
    if (!g) continue;
    const row = botRow(g);
    const lostOn = Array.from({ length: nights }, (_, i) => g.filter((x) => !x.won && x.nights.at(-1)?.night === i + 1).length);
    out.push(`| \`${nameOf(r)}\` | ${r.perks.join(', ')} | ${pct(row.won)} | ${row.free.toFixed(2)} | ${row.kingFalls.toFixed(2)} | ${mean(g.map((x) => sum(x, (n) => n.farmsLost ?? 0))).toFixed(2)} | ${pct(mean(g.map((x) => (sum(x, (n) => n.farmsLost ?? 0) > 0 ? 1 : 0))))} | ${mean(g.map((x) => sum(x, (n) => n.wallsFell))).toFixed(2)} | ${mean(g.map((x) => sum(x, (n) => n.castleLost))).toFixed(2)} | ${lostOn.map((n, i) => (n > 0 ? `н${i + 1}: ${n}` : '')).filter(Boolean).join(', ') || '—'} | ${g.reduce((a, x) => a + x.refused.length, 0)} | ${g.reduce((a, x) => a + x.nights.filter((n) => n.result === 'hung').length, 0)} |`);
  }
  // Night by night for every row: farms lost, the castle's loss, the farms' health lost.
  out.push('', 'По ночам (хозяйств потеряно / здоровья хозяйств потеряно / замок потерял), среднее по дошедшим:', '', `| Строка | ${Array.from({ length: nights }, (_, i) => i + 1).join(' | ')} |`, `|---|${'---|'.repeat(nights)}`);
  for (const r of wanted()) {
    const g = games[keyOf(r)];
    if (!g) continue;
    const cell = (night: number): string => {
      const reached = g.map((x) => x.nights[night - 1]).filter((n) => n !== undefined);
      return reached.length === 0 ? '—' : `${mean(reached.map((n) => n.farmsLost ?? 0)).toFixed(2)} / ${mean(reached.map((n) => n.farmHpLost ?? 0)).toFixed(0)} / ${pct(mean(reached.map((n) => n.castleLost)))}`;
    };
    out.push(`| \`${nameOf(r)}\` | ${Array.from({ length: nights }, (_, i) => cell(i + 1)).join(' | ')} |`);
  }
  return out.join('\n');
}

it('plays the rows of those that fly', () => {
  const tree = treeOf();
  const world = createWorld(contentNow(), LAND);
  const stamp = `${LAND}, ${DIFFICULTY}, зёрна 1…${SEEDS}, коммит ${tree.commit}${tree.dirty ? '+dirty' : ''}, ${BATS ? 'с летающими' : 'без летающих'}, стрелки сперва по быстрым: ${process.env.PREFER ?? 'all'}${TUNE ? `, TUNE=${JSON.stringify(TUNE)}` : ''}${process.env.PACKS ? `, PACKS=${process.env.PACKS}` : ''}${process.env.CROWD ? `, CROWD=${process.env.CROWD}` : ''}`;
  mkdirSync(DIR, { recursive: true });
  let games: Games = {};
  if (process.env.MERGE === '1') {
    const parts = readdirSync(DIR).filter((f) => /^\d+-of-\d+\.json$/.test(f)).map((f) => JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')) as Part);
    if (parts.length === 0) throw new Error(`merge: no parts in ${DIR}`);
    if (new Set(parts.map((p) => p.stamp)).size !== 1) throw new Error('merge: the parts were played on different things');
    for (const p of parts) for (const [key, list] of Object.entries(p.games)) games[key] = [...(games[key] ?? []), ...list];
    for (const list of Object.values(games)) list.sort((x, y) => x.seed - y.seed);
  } else {
    const [k, n] = (process.env.SHARD ?? '1/1').split('/').map(Number);
    const seeds = Array.from({ length: SEEDS }, (_, i) => i + 1).filter((seed) => (seed - 1) % n === k - 1);
    for (const r of wanted()) games[keyOf(r)] = seeds.map((seed) => playGame(world, strategyOf(r.strategy), seed, { ...LIMITS, loadout: { perks: [...r.perks], mutations: [...(r.mutations ?? [])] } }));
    if (process.env.SHARD) { writeFileSync(`${DIR}/${k}-of-${n}.json`, JSON.stringify({ stamp, games } satisfies Part)); return; }
  }
  const text = `Летающие: ${stamp}\n\n${table(games, world.land.nights.length)}\n`;
  writeFileSync(`${DIR}/report.md`, text);
  console.log(text);
}, 7_200_000);
