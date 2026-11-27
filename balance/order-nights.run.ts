/**
 * The nights of a row under the perk «Орден», one by one: what the castle lost, the seconds with the
 * enemy in the yard, the damage, the kills and the mending by who did them, who fell, and where the
 * houses of the order stood on the eighth night. Means over the games that reached the night.
 *
 *   ROW=sensible+order SEEDS=40 LAND=greenford RUN=order-nights npm run balance
 *   PERKS=banner,unbreakable,loan,order   TUNE='{"cleric":{"damage":14}}'   OUT=<file name in balance/.out/diag>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { LIMITS, contentPrint, readBattle, recordGame, strategyOf, type ReplayEnvelope } from '../src/balance';
import { createWorld } from '../src/sim';
import { contentOf } from './lib/replays';

const LAND = process.env.LAND ?? 'greenford';
const ROW = process.env.ROW ?? 'sensible+order';
const SEEDS = Number(process.env.SEEDS ?? 40);
const PERKS = (process.env.PERKS ?? 'banner,unbreakable,loan,order').split(',');
const TUNE = process.env.TUNE ? JSON.parse(process.env.TUNE) as Record<string, Record<string, unknown>> : null;

it('reads the nights of a row of the order', () => {
  let content = contentOf('normal');
  if (TUNE) {
    const units = { ...content.units };
    for (const [id, attack] of Object.entries(TUNE)) units[id] = { ...units[id], attack: { ...units[id].attack, ...attack } };
    content = { ...content, units };
  }
  const world = createWorld(content, LAND);
  const nights: Record<number, Record<string, number>> = {};
  const add = (night: number, key: string, v: number): void => { (nights[night] ??= {})[key] = ((nights[night] ??= {})[key] ?? 0) + v; };
  const builds: Record<string, number> = {};
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const rec = recordGame(world, strategyOf(ROW), seed, {
      meta: { battleId: `d${seed}`, clientId: 'diag', commit: 'x', content: contentPrint(content), difficulty: 'normal', startedAt: '2026-10-06T00:00:00Z', device: { w: 1, h: 1, touch: false } },
      loadout: { perks: PERKS, mutations: [] }, limits: LIMITS,
    });
    const r = readBattle(JSON.parse(JSON.stringify(rec.envelopes)) as ReplayEnvelope[], content, contentPrint);
    const variantOf = new Map<string, string>();
    const levelOf = new Map<string, number>();
    r.days.forEach((d, i) => {
      for (const p of d.purchases) { variantOf.set(p.spotId, p.variantId ?? p.kind); levelOf.set(p.spotId, p.level); }
      const n = r.nights[i]; const nr = rec.nights[i];
      if (!n || !nr) return;
      const night = nr.night;
      add(night, 'games', 1);
      add(night, 'lostHere', nr.result !== 'held' ? 1 : 0);
      add(night, 'castleLost', nr.castleLost); add(night, 'castleHurt', nr.castleLost > 0 ? 1 : 0);
      add(night, 'yard', nr.yard); add(night, 'buildingsLost', nr.buildingsLost); add(night, 'kingFell', nr.kingFell);
      add(night, 'ramsCame', nr.ramsCame); add(night, 'ramsKilled', nr.ramsKilled); add(night, 'seconds', nr.seconds);
      const group = (who: string): string => {
        const m = /^(squad|tower):(.+)$/.exec(who);
        return m ? `${variantOf.get(m[2]) ?? m[1]}` : who;
      };
      for (const [who, v] of Object.entries(n.damage)) add(night, `dmg.${group(who)}`, typeof v === 'number' ? v : (v as { damage: number }).damage);
      for (const [who, v] of Object.entries(n.kills)) add(night, `kills.${group(who)}`, v);
      for (const [who, v] of Object.entries(n.healed)) add(night, `healed.${group(who)}`, v);
      for (const f of n.falls) add(night, `fall.${f.kind}`, 1);
      for (const [spot, v] of variantOf) if (v === 'clerics' || v === 'mages') { add(night, `houses.${v}`, 1); add(night, `levels.${v}`, levelOf.get(spot) ?? 0); }
      if (night === 8) for (const [spot, v] of variantOf) if (v === 'clerics' || v === 'mages') builds[`${spot}:${v}:L${levelOf.get(spot)}`] = (builds[`${spot}:${v}:L${levelOf.get(spot)}`] ?? 0) + 1;
      if (night === 8) for (const s of d.squads) if (s.variantId === 'clerics' || s.variantId === 'mages') builds[`post ${s.spotId}:${s.variantId}:${s.mode}@${s.x.toFixed(0)},${s.y.toFixed(0)}`] = (builds[`post ${s.spotId}:${s.variantId}:${s.mode}@${s.x.toFixed(0)},${s.y.toFixed(0)}`] ?? 0) + 1;
    });
  }
  const out: string[] = [`${ROW} ${LAND} seeds 1..${SEEDS} ${TUNE ? JSON.stringify(TUNE) : ''}`];
  for (const [night, m] of Object.entries(nights)) {
    const g = m.games;
    out.push(`n${night} (${g}): ` + Object.entries(m).filter(([k]) => k !== 'games').map(([k, v]) => `${k}=${(v / g).toFixed(2)}`).join(' '));
  }
  out.push('night 8: ' + JSON.stringify(builds));
  mkdirSync('balance/.out/diag', { recursive: true });
  writeFileSync(`balance/.out/diag/${process.env.OUT ?? ROW}.txt`, out.join('\n') + '\n');
}, 7_200_000);
