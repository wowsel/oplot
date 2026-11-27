/**
 * Plan 30, the gates of the pair «берсерки + клирики»: for a row, night by night and over the battle —
 * the berserkers' blows and the share of them struck at the full frenzy, the health they lost and the
 * health the clerics gave them back, how many of them fell, the damage they dealt.
 *
 *   ROW=steady+order+berserkers SEEDS=40 LAND=greenford RUN=berserkers npm run balance
 *   TUNE='{"berserker":{"damage":12}}'   UNIT=berserker   OUT=<file name in balance/.out/berserkers>
 *
 * UNIT names another kind to count in the berserkers' place (the shieldbearers of the row they replace).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { LIMITS, playGame, strategyOf } from '../src/balance';
import { createWorld, type GameState } from '../src/sim';
import { contentOf } from './lib/replays';

const LAND = process.env.LAND ?? 'greenford';
const ROW = process.env.ROW ?? 'steady+order+berserkers';
const SEEDS = Number(process.env.SEEDS ?? 40);
const UNIT = process.env.UNIT ?? 'berserker';
const PERKS = (process.env.PERKS ?? 'banner,unbreakable,loan,order').split(',');
const TUNE = process.env.TUNE ? JSON.parse(process.env.TUNE) as Record<string, Record<string, unknown>> : null;

it('counts what the berserkers of a row did', () => {
  let content = contentOf('normal');
  if (TUNE) {
    const units = { ...content.units };
    for (const [id, over] of Object.entries(TUNE)) {
      const { hp, speed, ...attack } = over as { hp?: number; speed?: number };
      units[id] = { ...units[id], ...(hp !== undefined ? { hp } : {}), ...(speed !== undefined ? { speed } : {}), attack: { ...units[id].attack, ...attack } };
    }
    content = { ...content, units };
  }
  const world = createWorld(content, LAND);
  const full = content.units[UNIT].attack.frenzy?.max ?? Infinity;
  const nights: Record<number, Record<string, number>> = {};
  const add = (night: number, key: string, v: number): void => { const m = (nights[night] ??= {}); m[key] = (m[key] ?? 0) + v; };
  let won = 0;
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const stage = new Map<number, number>();
    let seen = -1;
    const watch = (s: GameState): void => {
      if (s.phase !== 'night' && s.events.length === 0) return;
      const night = s.day;
      const mine = new Set<number>();
      for (const u of s.units) if (u.kind === UNIT) mine.add(u.id);
      if (night !== seen && s.phase === 'night') { seen = night; add(night, 'games', 1); add(night, 'men', mine.size); }
      for (const e of s.events) {
        if (e.type === 'unitStruck' && mine.has(e.unitId)) { add(night, 'blows', 1); if ((stage.get(e.unitId) ?? 0) >= full) add(night, 'blowsFull', 1); }
        else if (e.type === 'unitHit' && mine.has(e.unitId)) add(night, 'lost', e.amount);
        else if (e.type === 'unitHit' && e.source.unitId !== undefined && mine.has(e.source.unitId)) add(night, 'dealt', e.amount);
        else if (e.type === 'unitHealed' && mine.has(e.unitId)) add(night, 'healed', e.amount);
        else if (e.type === 'unitHealed') add(night, 'healedOthers', e.amount);
        else if (e.type === 'unitDied' && e.kind === UNIT) add(night, 'fell', 1);
      }
      for (const u of s.units) if (mine.has(u.id)) stage.set(u.id, u.soldier?.frenzy ?? 0);
    };
    const g = playGame(world, strategyOf(ROW), seed, { ...LIMITS, loadout: { perks: PERKS, mutations: [] }, watch });
    if (g.won) won += 1;
  }
  const keys = ['men', 'blows', 'blowsFull', 'dealt', 'lost', 'healed', 'healedOthers', 'fell'];
  const total: Record<string, number> = {};
  const out: string[] = [`${ROW} ${LAND} seeds 1..${SEEDS} unit ${UNIT} ${TUNE ? JSON.stringify(TUNE) : ''} wins ${((won / SEEDS) * 100).toFixed(1)}%`];
  for (const [night, m] of Object.entries(nights)) {
    for (const k of keys) total[k] = (total[k] ?? 0) + (m[k] ?? 0);
    out.push(`n${night} (${m.games}): ` + keys.map((k) => `${k}=${((m[k] ?? 0) / m.games).toFixed(1)}`).join(' ') + ` full=${(((m.blowsFull ?? 0) / Math.max(1, m.blows ?? 0)) * 100).toFixed(0)}%`);
  }
  out.push(`all: per game ` + keys.map((k) => `${k}=${(total[k] / SEEDS).toFixed(1)}`).join(' ') + ` full=${((total.blowsFull / Math.max(1, total.blows)) * 100).toFixed(1)}% healed/lost=${((total.healed / Math.max(1, total.lost)) * 100).toFixed(1)}%`);
  mkdirSync('balance/.out/berserkers', { recursive: true });
  writeFileSync(`balance/.out/berserkers/${process.env.OUT ?? ROW}.txt`, out.join('\n') + '\n');
}, 7_200_000);
