/**
 * The robustness sweep of version 2: every legal loadout — at most one perk of a group — on both lands,
 * played by the sensible and the reckless bots and, where a perk opens third variants, by a row that
 * builds them. Not a measurement of wins: it looks for what must never happen.
 *
 *   RUN=sweep npm run balance                     everything, five seeds each
 *   RUN=sweep SHARD=3/8 OUT=sweep npm run balance one part of eight, written to balance/.out/sweep/3-of-8.json
 *   SEEDS=1:5                                     the seeds (these by default)
 *   ONLY=loan+royalBow                            one loadout
 *   WITH=reserve                                  only the loadouts with this perk
 *   RESUME=1                                      each save is also played on to the battle's end
 *   NIGHTSEC=900                                  how long a night may last before it is given up as hung (300)
 *   MUT=axis                                      every loadout with each mutation alone and with each of the three triples (plan 26)
 *   MUT=horde+swift                               every loadout with these mutations; without MUT there are none
 *   DIFFICULTY=hard                               the level (normal by default)
 *
 * Watched: an exception; a refused command; a hung night and the longest night; gold below zero or not
 * a number; health or a place that is not a number; enemies put back for being stuck; a battle that
 * plays differently the second time; a save by day (days 3, 6, 9) that is refused, or is another save
 * after a load, or loads differently the second time; with RESUME=1, a battle that goes on from such a
 * save and meets any of the above.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { LIMITS, blockOf, seedsOf, shardOf, strategyOf, type GameRecord } from '../src/balance';
import { playGame } from '../src/balance';
import { contentOf } from './lib/replays';
import { createWorld, digestOf, fromSave, loadoutProblem, offeredMutations, toSave, type GameState, type PerkGroup, type World } from '../src/sim';

const DIFFICULTY = process.env.DIFFICULTY ?? 'normal';
/** The normal level gives the game's own data, the very object. */
const CONTENT = contentOf(DIFFICULTY);

/** The three telling triples of plan 26. */
const TRIPLES = [['horde', 'hardened', 'swift'], ['poverty', 'fragileKing', 'costOfError'], ['horde', 'poverty', 'costOfError']];

/** The sets of mutations every loadout is played with on a land: none, unless MUT asks. */
export function mutationSets(landId: string): string[][] {
  const raw = process.env.MUT;
  if (!raw) return [[]];
  if (raw !== 'axis') return [raw.split('+').filter((x) => x.length > 0)];
  // A land takes only the mutations that are for it.
  return [...offeredMutations(CONTENT, landId).map((id) => [id]), ...TRIPLES].filter((mutations) => loadoutProblem(CONTENT, { perks: [], mutations }, landId) === null);
}

const GROUPS: PerkGroup[] = ['economy', 'king', 'army', 'fort'];
const byGroup = (g: PerkGroup): (string | null)[] => [null, ...Object.values(CONTENT.mods).filter((m) => m.kind === 'perk' && m.group === g).map((m) => m.id)];

/** Every loadout with at most one perk of a group, in the order of the perks' record. */
export function loadouts(): string[][] {
  let out: string[][] = [[]];
  for (const g of GROUPS) out = out.flatMap((have) => byGroup(g).map((id) => (id === null ? have : [...have, id])));
  const order = Object.keys(CONTENT.mods);
  return out.map((l) => [...l].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
}

/** The rows a loadout is played by: the two bots, and one that builds what the loadout opens. */
function rowsFor(perks: readonly string[], land: string): string[] {
  // A perk the land switches off opens nothing there.
  const has = (perk: string): boolean => perks.includes(perk) && !(CONTENT.lands[land].perksOff ?? []).includes(perk);
  const probes = [
    ...(has('farming') ? ['bakery', 'deepmine'] : []),
    ...(has('army') ? ['infiltrators', 'knights'] : []),
    ...(has('fortifications') ? ['tartower'] : []),
    // The order: clerics and mages in the towers' places, berserkers in the shieldbearers'.
    ...(has('order') ? ['order', 'berserkers'] : []),
  ];
  return probes.length > 0 ? ['sensible', 'reckless', ['sensible', ...probes].join('+'), ['reckless', ...probes].join('+')] : ['sensible', 'reckless'];
}

interface Line {
  land: string; perks: string; mutations: string; row: string; seed: number;
  won: boolean; nights: number; longest: number; hung: number; refused: string[]; unstuck: number; faults: string[];
  /** With RESUME=1: whether the battle that went on from the save of a day was won. */
  resumed: Record<number, boolean>;
}

function play(world: World, land: string, perks: string[], mutations: string[], row: string, seed: number, twice: boolean): Line {
  const faults: string[] = [];
  const nightSec = Number(process.env.NIGHTSEC ?? LIMITS.nightSec);
  const saves = new Map<number, unknown>();
  /** One battle: from the beginning, or on from a loaded state. */
  const once = (checkSaves: boolean, from?: GameState, tag = ''): { game: GameRecord | null; digest: string } => {
    let last: GameState | null = null;
    const seen = new Set<string>();
    const fault = (text: string): void => { if (!seen.has(text) && seen.size < 6) { seen.add(text); faults.push(tag + text); } };
    try {
      const game = playGame(world, strategyOf(row), seed, {
        ...LIMITS, nightSec, ...(from ? { from } : { loadout: { perks, mutations } }),
        watch: (s) => {
          last = s;
          if (!Number.isFinite(s.gold) || s.gold < 0) fault(`gold ${s.gold} on day ${s.day}`);
          for (const u of s.units) {
            if (!Number.isFinite(u.hp) || !Number.isFinite(u.x) || !Number.isFinite(u.y) || !Number.isFinite(u.maxHp) || u.maxHp <= 0) fault(`unit ${u.kind}: hp ${u.hp}/${u.maxHp} at ${u.x},${u.y} on day ${s.day}`);
            else if (u.hp > u.maxHp + 1e-6) fault(`unit ${u.kind}: hp ${u.hp} above ${u.maxHp} on day ${s.day}`);
          }
          for (const b of Object.values(s.buildings)) if (!Number.isFinite(b.hp) || b.hp < 0) fault(`building ${b.spotId}: hp ${b.hp} on day ${s.day}`);
          // A save by day must load, and be the same save after the load.
          if (checkSaves && s.phase === 'day' && [3, 6, 9].includes(s.day) && !saves.has(s.day)) {
            // (Not the state itself: a load puts the king by the castle and lists things in the save's order;
            // and not the post of a squad that follows the king, which moves to where the king is put.)
            const still = (raw: unknown): string => JSON.stringify(raw, (key, v) => (key === 'squads' && Array.isArray(v) ? v.map((q) => (q.mode === 'follow' ? { ...q, x: 0, y: 0 } : q)) : v));
            const save = JSON.parse(JSON.stringify(toSave(s, world)));
            saves.set(s.day, save);
            const loaded = fromSave(save, world.content);
            if (!loaded) fault(`save of day ${s.day} is refused`);
            else {
              const again = JSON.parse(JSON.stringify(toSave(loaded, world)));
              if (still(again) !== still(save)) fault(`save of day ${s.day} is another save after a load`);
              const second = fromSave(again, world.content);
              if (!second || digestOf(second) !== digestOf(loaded)) fault(`save of day ${s.day} loads differently the second time`);
            }
          }
        },
      });
      for (const r of from ? game.refused.slice(0, 2) : []) fault(`refused ${r}`);
      if (from && game.nights.some((n) => n.result === 'hung')) fault('a hung night');
      return { game, digest: last ? digestOf(last) : '' };
    } catch (e) {
      fault(`exception: ${(e as Error).message}`);
      return { game: null, digest: '' };
    }
  };
  const first = once(true);
  if (twice && first.game) {
    const second = once(false);
    if (second.digest !== first.digest || JSON.stringify(second.game) !== JSON.stringify(first.game)) faults.push('the same seed played differently the second time');
  }
  // The battle goes on from each save to its end: without a fault, and — played twice — the same way both times.
  const resumed: Record<number, boolean> = {};
  if (process.env.RESUME === '1') {
    for (const [day, save] of saves) {
      const tag = `from the save of day ${day}: `;
      const go = (): { game: GameRecord | null; digest: string } => {
        const state = fromSave(JSON.parse(JSON.stringify(save)), world.content);
        return state ? once(false, state, tag) : { game: null, digest: '' };
      };
      const one = go();
      resumed[day] = one.game?.won ?? false;
      if (twice && one.game) {
        const two = go();
        if (two.digest !== one.digest || JSON.stringify(two.game) !== JSON.stringify(one.game)) faults.push(`${tag}played differently the second time`);
      }
    }
  }
  const g = first.game;
  return {
    land, perks: perks.join('+') || '-', mutations: mutations.join('+') || '-', row, seed,
    won: g?.won ?? false, nights: g?.nights.length ?? 0, longest: g ? Math.max(0, ...g.nights.map((n) => n.seconds)) : 0,
    hung: g ? g.nights.filter((n) => n.result === 'hung').length : 0, refused: g?.refused.slice(0, 3) ?? [],
    unstuck: g ? g.nights.reduce((a, n) => a + n.unstuck, 0) : 0, faults, resumed,
  };
}

it('sweeps the loadouts', () => {
  const wanted = process.env.WITH;
  const all = process.env.ONLY !== undefined ? [process.env.ONLY.split('+').filter((x) => x.length > 0)] : loadouts().filter((l) => wanted === undefined || l.includes(wanted));
  const shard = process.env.SHARD ? shardOf(process.env.SHARD) : undefined;
  const mine = all.filter((_, i) => !shard || i % shard.n === shard.k);
  const seeds = seedsOf(blockOf(process.env.SEEDS ?? '1:5'));
  const lines: Line[] = [];
  for (const land of (process.env.LAND ?? Object.keys(CONTENT.lands).join(',')).split(',')) {
    const world = createWorld(CONTENT, land);
    for (const perks of mine) for (const mutations of mutationSets(land)) for (const row of rowsFor(perks, land)) for (const seed of seeds) lines.push(play(world, land, perks, mutations, row, seed, seed === seeds[0]));
  }
  const dir = `balance/.out/${process.env.OUT ?? 'sweep'}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${shard ? `${shard.k}-of-${shard.n}` : 'all'}.json`, JSON.stringify(lines));
  const bad = lines.filter((l) => l.faults.length > 0 || l.refused.length > 0 || l.hung > 0 || l.longest > 240);
  console.log(`SWEEP ${lines.length} games of ${mine.length} loadouts; suspicious ${bad.length}; longest night ${Math.max(0, ...lines.map((l) => l.longest)).toFixed(0)} s`);
  for (const l of bad.slice(0, 40)) console.log(`SWEEP! ${l.land} ${l.perks} ${l.mutations === '-' ? '' : `[${l.mutations}] `}${l.row} seed ${l.seed}: ${[...l.faults, ...l.refused, l.hung ? `hung ${l.hung}` : '', l.longest > 240 ? `longest ${l.longest.toFixed(0)} s` : ''].filter(Boolean).join('; ')}`);
}, 14_400_000);
