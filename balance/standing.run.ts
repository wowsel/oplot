/**
 * How long the blades and the rams stand in the bots' battles: the measure a fix of «a soldier stood
 * with the enemy in sight» is judged by, beside the wins and the king's falls.
 *
 *   RUN=standing npm run balance              the rows below, 200 seeds each (Stonepass: 100)
 *   RUN=standing SHARD=3/14 OUT=before ...    one part of fourteen (by rows), written to balance/.out/<OUT>/3-of-14.json
 *   RUN=standing MERGE=1 OUT=after COMPARE=before ...   puts the parts together and prints the table, paired with another run
 *
 * A blade stands on a step when it lives, does not strike, has an enemy within the soldiers' notice
 * and has not moved half a cell in the last second and a half; a ram, when it lives, does not strike
 * and has not moved a quarter of a cell in that time. Both are summed as seconds a battle. Beside them:
 * the buildings lost (walls apart) and the castle's health after nights 7 to 10.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { LIMITS, paired, pairedMeans, playGame, shardOf, strategyOf } from '../src/balance';
import { CONTENT } from '../src/content';
import { TICKS_PER_SECOND, createWorld, dist, type GameState } from '../src/sim';

const DEFAULT = (CONTENT.economy.defaultLoadout?.perks ?? []).join('+');
/** The owner's loadouts of his two recorded games. */
const OWNER1 = 'royalBow+army+loan+masons', OWNER2 = 'farming+army+whirlwind+stakes';
const PLAN: { land: string; perks: string; bot: string; seeds: number }[] = [
  ...['sensible', 'reckless', 'steady', 'ownerline'].map((bot) => ({ land: 'greenford', perks: DEFAULT, bot, seeds: 200 })),
  ...['sensible', 'reckless', 'sensible+infiltrators', 'reckless+infiltrators+knights'].map((bot) => ({ land: 'greenford', perks: OWNER1, bot, seeds: 200 })),
  ...['sensible', 'reckless', 'sensible+infiltrators+bakery+deepmine', 'reckless+infiltrators+knights+bakery+deepmine'].map((bot) => ({ land: 'greenford', perks: OWNER2, bot, seeds: 200 })),
  { land: 'stonepass', perks: DEFAULT, bot: 'sensible', seeds: 100 },
  { land: 'stonepass', perks: DEFAULT, bot: 'reckless', seeds: 100 },
];
const WINDOW = Math.round(1.5 * TICKS_PER_SECOND);

interface Game { won: boolean; kingFell: number; lost: number; late: number; blades: number; rams: number; longest: number; hung: number; unstuck: number }
interface Row { land: string; perks: string; bot: string; games: Game[] }

function play(land: string, perks: string, bot: string, seed: number): Game {
  const world = createWorld(CONTENT, land);
  const { combat, units } = world.content;
  const trail = new Map<number, number[]>();
  let blades = 0, rams = 0, night = 0;
  const watch = (s: GameState): void => {
    if (s.phase !== 'night') return;
    if (s.day !== night) { night = s.day; trail.clear(); }
    let enemies: typeof s.units | null = null;
    for (const u of s.units) {
      const ram = u.kind === 'ram';
      const blade = u.soldier !== null && units[u.kind].attack.projectileSpeed === undefined && units[u.kind].attack.leap === undefined;
      if (u.hp <= 0 || !(ram || blade)) continue;
      const t = trail.get(u.id) ?? [];
      t.push(u.x, u.y);
      if (t.length > WINDOW * 2) t.splice(0, 2);
      trail.set(u.id, t);
      if (u.attacking || t.length < WINDOW * 2 || Math.hypot(u.x - t[0], u.y - t[1]) >= (ram ? 0.25 : 0.5)) continue;
      if (ram) { rams += 1; continue; }
      enemies ??= s.units.filter((e) => e.side === 'enemy' && e.hp > 0);
      if (enemies.some((e) => dist(u, e) <= combat.soldierSense)) blades += 1;
    }
  };
  const g = playGame(world, strategyOf(bot), seed, { ...LIMITS, loadout: { perks: perks.split('+').filter(Boolean), mutations: [] }, watch });
  return {
    won: g.won, kingFell: g.nights.reduce((a, n) => a + n.kingFell, 0),
    // Buildings lost, walls apart; and the castle's health at the end of nights 7 to 10, a night not lived through counted as none.
    lost: g.nights.reduce((a, n) => a + n.buildingsLost, 0),
    late: [7, 8, 9, 10].reduce((a, k) => a + (g.nights.find((n) => n.night === k && n.result === 'held')?.castle ?? 0), 0) / 4, blades: blades / TICKS_PER_SECOND, rams: rams / TICKS_PER_SECOND,
    longest: Math.max(0, ...g.nights.map((n) => n.seconds)), hung: g.nights.filter((n) => n.result === 'hung').length, unstuck: g.nights.reduce((a, n) => a + n.unstuck, 0),
  };
}

it('measures how long the blades and the rams stand', () => {
  const dir = `balance/.out/${process.env.OUT ?? 'standing'}`;
  mkdirSync(dir, { recursive: true });
  const read = (d: string): Row[] => readdirSync(d).filter((f) => /^(\d+-of-\d+|all)\.json$/.test(f)).flatMap((f) => JSON.parse(readFileSync(`${d}/${f}`, 'utf8')) as Row[]);
  let rows: Row[];
  if (process.env.MERGE === '1') rows = read(dir);
  else {
    const shard = process.env.SHARD ? shardOf(process.env.SHARD) : undefined;
    rows = PLAN.filter((_, i) => !shard || i % shard.n === shard.k).map((p) => ({ land: p.land, perks: p.perks, bot: p.bot, games: Array.from({ length: Number(process.env.SEEDS ?? p.seeds) }, (_, i) => play(p.land, p.perks, p.bot, i + 1)) }));
    writeFileSync(`${dir}/${shard ? `${shard.k}-of-${shard.n}` : 'all'}.json`, JSON.stringify(rows));
    if (shard) return;
  }
  const then = process.env.COMPARE ? read(`balance/.out/${process.env.COMPARE}`) : [];
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const out = ['| land | perks | bot | games | wins | king falls | buildings lost | castle after nights 7–10, % | blades stand, s | rams stand, s | longest night, s | hung | unstuck |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const p of PLAN) {
    const r = rows.find((x) => x.land === p.land && x.perks === p.perks && x.bot === p.bot);
    if (!r) continue;
    const b = then.find((x) => x.land === p.land && x.perks === p.perks && x.bot === p.bot);
    const was = (now: number[], before: number[] | undefined, digits = 1): string => {
      if (!before || before.length !== now.length) return mean(now).toFixed(digits);
      const d = pairedMeans(now, before);
      return `${mean(before).toFixed(digits)} → ${mean(now).toFixed(digits)} (${d.delta >= 0 ? '+' : ''}${d.delta.toFixed(digits)} ± ${d.se.toFixed(digits)})`;
    };
    const wins = b && b.games.length === r.games.length ? paired(r.games.map((g) => g.won), b.games.map((g) => g.won)) : null;
    const pct = (gs: Game[]): string => `${(mean(gs.map((g) => (g.won ? 100 : 0)))).toFixed(1)}%`;
    out.push(`| ${p.land} | ${p.perks} | ${p.bot} | ${r.games.length} | ${wins ? `${pct(b!.games)} → ${pct(r.games)} (${wins.delta >= 0 ? '+' : ''}${(wins.delta * 100).toFixed(1)} ± ${(wins.se * 100).toFixed(1)})` : pct(r.games)} | ${was(r.games.map((g) => g.kingFell), b?.games.map((g) => g.kingFell), 2)} | ${was(r.games.map((g) => g.lost), b?.games.map((g) => g.lost), 2)} | ${was(r.games.map((g) => g.late * 100), b?.games.map((g) => g.late * 100))} | ${was(r.games.map((g) => g.blades), b?.games.map((g) => g.blades))} | ${was(r.games.map((g) => g.rams), b?.games.map((g) => g.rams))} | ${b ? `${Math.max(0, ...b.games.map((g) => g.longest)).toFixed(0)} → ` : ''}${Math.max(0, ...r.games.map((g) => g.longest)).toFixed(0)} | ${b ? `${b.games.reduce((a, g) => a + g.hung, 0)} → ` : ''}${r.games.reduce((a, g) => a + g.hung, 0)} | ${b ? `${b.games.reduce((a, g) => a + g.unstuck, 0)} → ` : ''}${r.games.reduce((a, g) => a + g.unstuck, 0)} |`);
  }
  writeFileSync(`${dir}/table.md`, out.join('\n') + '\n');
  console.log(out.join('\n'));
}, 14_400_000);
