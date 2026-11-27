/**
 * A row across the mutations, on paired seeds: for each cell — the wins, the free
 * nights, the least the castle was left with, the soldiers fallen and the squads wiped out, the king's
 * falls. Made for the owner's game on the pass (`owner12`), to see where a build stops being safe.
 *
 *   RUN=cells CELLS='normal;normal:horde;normal:horde+hardened' npm run balance    plays these cells into balance/.out/<OUT>/
 *   RUN=cells PRINT=1 npm run balance -- --silent=false                     the table of everything played there
 *   ROW=owner12  PERKS=army,royalBow,loan,order  LAND=stonepass  SEEDS=50  OUT=cells
 *   TUNE='{"mage":{"damage":40},"berserker":{"hp":80}}'   NAME=<suffix of the cells' files>
 *
 *   NIGHTS=<file or JSON>   a candidate's nights of the land, by number: `{ "7": "0: N r1 a4 | W m8; 30: …" }`
 *   LANDTUNE=<file or JSON> a candidate's strength of the land (plan 34), laid over the land's own:
 *                           `{ "enemyHp": 1.2, "tune": { "buildings": { "castle": { "hp": [480, 640, 800] } } } }` —
 *                           `enemyHp` is for every enemy but the chief and the brute, `tune` is a `LandTune`.
 *
 * A cell is `normal[:<mutation>+<mutation>]`: the game has one level a land, and the word is what is
 * left of the levels in the names of the cells. TUNE lays numbers over the units: `hp` and `speed`
 * over the unit, the rest over its weapon.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { LIMITS, botRow, playGame, strategyOf, type GameRecord } from '../src/balance';
import { SQUAD_SLOTS, createWorld, type Content, type GameState, type LandTune } from '../src/sim';
import { CONTENT } from '../src/content';
import { treeOf, withNights } from './lib/run';

const LAND = process.env.LAND ?? 'stonepass';
const ROW = process.env.ROW ?? 'owner12';
const PERKS = (process.env.PERKS ?? 'army,royalBow,loan,order').split(',').filter(Boolean);
const SEEDS = Number(process.env.SEEDS ?? 50);
const DIR = `balance/.out/${process.env.OUT ?? 'cells'}`;
const TUNE = process.env.TUNE ? JSON.parse(process.env.TUNE) as Record<string, Record<string, unknown>> : null;
const NAME = process.env.NAME ?? '';
/** Prices laid over the buildings: `{ "mill": [6, 8, 8], "mill.granary": [6, 6, 6] }` — a kind, or a kind's variant. */
/** The gold a battle starts with, on every level. */
const START = process.env.START ? Number(process.env.START) : null;
const COSTS = process.env.COSTS ? JSON.parse(process.env.COSTS) as Record<string, [number, number, number]> : null;
const json = <T>(raw: string | undefined): T | null => (raw ? JSON.parse(raw.trim().startsWith('{') ? raw : readFileSync(raw, 'utf8')) as T : null);
const NIGHTS = json<Record<string, string>>(process.env.NIGHTS);
const LANDTUNE = json<{ enemyHp?: number; tune?: LandTune }>(process.env.LANDTUNE);

/** The game's data with the candidate's nights and the candidate's strength of the land, if any. */
function contentAt(level: string): Content {
  if (level !== 'normal') throw new Error(`level removed: «${level}» — the game has one level a land (plan 34)`);
  const nights = NIGHTS ? withNights(CONTENT, LAND, NIGHTS) : CONTENT;
  const base = START === null ? nights : { ...nights, economy: { ...nights.economy, startGold: START } };
  if (!LANDTUNE) return base;
  const land = base.lands[LAND];
  const enemyHp = LANDTUNE.enemyHp === undefined ? land.enemyHp
    : Object.fromEntries(Object.values(base.units).filter((u) => u.side === 'enemy' && u.id !== 'chief' && u.id !== 'brute').map((u) => [u.id, LANDTUNE.enemyHp!]));
  return { ...base, lands: { ...base.lands, [LAND]: { ...land, ...(enemyHp ? { enemyHp } : {}), ...(LANDTUNE.tune ? { tune: { ...land.tune, ...LANDTUNE.tune } } : {}) } } };
}

interface Game { record: GameRecord; fallen: number; wiped: number; castleDay?: (number | null)[] }
interface Cell { cell: string; row: string; perks: string[]; land: string; seeds: number; commit: string; tune: string; name: string; games: Game[] }

function priced(content: Content): Content {
  if (!COSTS) return content;
  const buildings = { ...content.buildings } as Record<string, (typeof content.buildings)[keyof typeof content.buildings]>;
  for (const [key, costs] of Object.entries(COSTS)) {
    const [kind, variantId] = key.split('.');
    if (!buildings[kind]) throw new Error(`COSTS: no building ${kind}`);
    buildings[kind] = variantId === undefined ? { ...buildings[kind], costs }
      : { ...buildings[kind], variants: buildings[kind].variants.map((v) => (v.id === variantId ? { ...v, costs } : v)) };
  }
  return { ...content, buildings: buildings as typeof content.buildings };
}

function tuned(content: Content): Content {
  if (!TUNE) return content;
  const units = { ...content.units };
  for (const [id, over] of Object.entries(TUNE)) {
    if (!units[id]) throw new Error(`TUNE: no unit ${id}`);
    const { hp, speed, ...weapon } = over as { hp?: number; speed?: number };
    units[id] = { ...units[id], ...(hp !== undefined ? { hp } : {}), ...(speed !== undefined ? { speed } : {}), attack: { ...units[id].attack, ...weapon } };
  }
  return { ...content, units };
}

function play(cell: string): Cell {
  const [level, muts] = cell.split(':');
  const mutations = (muts ?? '').split('+').filter(Boolean);
  const world = createWorld(priced(tuned(contentAt(level))), LAND);
  const games: Game[] = [];
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    let fallen = 0, wiped = 0;
    // The day the castle reached its second and its third level.
    const castleDay: (number | null)[] = [null, null];
    const watch = (s: GameState): void => {
      const lvl = s.buildings.castle?.level ?? 1;
      if (lvl >= 2 && castleDay[0] === null) castleDay[0] = s.day;
      if (lvl >= 3 && castleDay[1] === null) castleDay[1] = s.day;
      if (s.phase !== 'night') return;
      for (const e of s.events) {
        // The fallen are off the field by now; a soldier is known by his id, and his squad by its eight ids.
        if (e.type !== 'unitDied' || e.unitId >= 0) continue;
        fallen += 1;
        const squad = Math.floor((-e.unitId - 1) / SQUAD_SLOTS);
        if (!s.units.some((u) => u.hp > 0 && u.id < 0 && u.id !== e.unitId && Math.floor((-u.id - 1) / SQUAD_SLOTS) === squad)) wiped += 1;
      }
    };
    const record = playGame(world, strategyOf(ROW), seed, { ...LIMITS, loadout: { perks: [...PERKS], mutations }, watch });
    games.push({ record, fallen, wiped, castleDay });
  }
  const tree = treeOf();
  return { cell, row: ROW, perks: PERKS, land: LAND, seeds: SEEDS, commit: tree.commit + (tree.dirty ? '+dirty' : ''), tune: TUNE ? JSON.stringify(TUNE) : '', name: NAME, games };
}

const mean = (xs: number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

function table(cells: Cell[]): string {
  const out = ['| Строка | Ячейка | Правка | Побед | Свободных ночей | Ночей с тронутым замком: всего / с шестой | Замок потерял за ночь, в среднем | Худшая ночь замка у победивших: в среднем / наихудшая | Бойцов пало | Отрядов выбито | Падений короля | Проигрыши по ночам | Отказов | Зависло |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const c of cells) {
    const g = c.games.map((x) => x.record), row = botRow(g);
    // The least the castle was left with on any night of a battle that was won.
    const least = g.filter((x) => x.won).map((x) => Math.min(...x.nights.map((n) => n.castle)));
    const hurt = (from: number): number => mean(g.map((x) => x.nights.filter((n) => n.night >= from && (n.castleLost > 1e-9 || n.result !== 'held')).length));
    const nights = g.flatMap((x) => x.nights);
    const lostOn = Array.from({ length: 10 }, (_, i) => g.filter((x) => !x.won && x.nights.at(-1)?.night === i + 1).length);
    out.push(`| \`${c.row}\` | ${c.cell} | ${c.name || c.tune || '—'} | ${(row.won * 100).toFixed(0)}% | ${row.free.toFixed(2)} | ${hurt(1).toFixed(2)} / ${hurt(6).toFixed(2)} | ${(mean(nights.map((n) => n.castleLost)) * 100).toFixed(1)}% | ${least.length ? `${(mean(least) * 100).toFixed(0)}% / ${(Math.min(...least) * 100).toFixed(0)}%` : '—'} | ${mean(c.games.map((x) => x.fallen)).toFixed(1)} | ${mean(c.games.map((x) => x.wiped)).toFixed(2)} | ${row.kingFalls.toFixed(2)} | ${lostOn.map((n, i) => (n > 0 ? `н${i + 1}: ${n}` : '')).filter(Boolean).join(', ') || '—'} | ${g.reduce((a, x) => a + x.refused.length, 0)} | ${g.reduce((a, x) => a + x.nights.filter((n) => n.result === 'hung').length, 0)} |`);
  }
  return out.join('\n');
}

it('plays a row across the levels and the mutations', () => {
  mkdirSync(DIR, { recursive: true });
  if (process.env.PRINT === '1') {
    const only = process.env.NAME;
    const cells = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')) as Cell).filter((c) => only === undefined || c.name === only);
    console.log(table(cells));
    return;
  }
  const cells = (process.env.CELLS ?? 'normal').split(';').map((x) => x.trim()).filter(Boolean).map(play);
  for (const c of cells) writeFileSync(`${DIR}/${c.row}@${c.cell.replace(/[:+]/g, '-')}${NAME ? `.${NAME}` : ''}.json`, JSON.stringify(c));
  console.log(table(cells));
}, 7_200_000);
