/** Plan 20a, the tool of the balance: the statistics of a pair of rows, the seeds and their shards, the owner's games, the counters of a night. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import {
  OWNERLINE, PASSIVE, TUNE, onTodaysRules, blockOf, enemiesInYard, hashOf, mergeShards, ownerGames, ownerRows, paired, playGame, pressureOf, renderPressure, seedsOf, shardOf, shareSe, strengthOf, tally, verdict, watchOf,
  weightOf,
  type GameRecord, type NightRecord, type RunHeader, type ShardFile,
} from '../../src/balance';
import { createGame, createWorld, spawnEnemy, type GameEvent } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');

describe('the statistics of a pair of rows', () => {
  it('count the pairs that came out differently and take the error from them', () => {
    // Ten seeds: three won only by the first, one only by the second, the rest alike.
    const first = [true, true, true, true, false, false, true, false, true, false];
    const second = [false, false, false, true, true, false, true, false, true, false];
    const p = paired(first, second);
    expect(p).toMatchObject({ n: 10, n10: 3, n01: 1 });
    expect(p.delta).toBeCloseTo(0.2, 12);
    // sqrt(3 + 1 − (3 − 1)² / 10) / 10 = sqrt(3.6) / 10
    expect(p.se).toBeCloseTo(Math.sqrt(3.6) / 10, 12);
  });

  it('say nothing differs when every pair came out alike, and refuse rows of different lengths', () => {
    expect(paired([true, false, true], [true, false, true])).toEqual({ n: 3, n10: 0, n01: 0, delta: 0, se: 0 });
    expect(paired([], [])).toEqual({ n: 0, n10: 0, n01: 0, delta: 0, se: 0 });
    expect(() => paired([true], [true, false])).toThrow(/1 games against 2/);
  });

  it('give a share its error and a threshold its verdict: missed only further than two errors on the wrong side', () => {
    expect(shareSe(0.2, 400)).toBeCloseTo(0.02, 12);
    expect(shareSe(0.5, 0)).toBe(0);
    expect(verdict(0.14, 0.02, 0.15, 'atMost')).toBe('met');
    expect(verdict(0.18, 0.02, 0.15, 'atMost')).toBe('edge');
    expect(verdict(0.2, 0.02, 0.15, 'atMost')).toBe('missed');
    expect(verdict(0.78, 0.02, 0.8, 'atLeast')).toBe('edge');
    expect(verdict(0.7, 0.02, 0.8, 'atLeast')).toBe('missed');
  });
});

describe('the seeds of a run', () => {
  it('come in named blocks that never overlap: the tuning one, and a fresh one for every acceptance', () => {
    expect(TUNE).toEqual({ name: 'tune', first: 1, count: 800 });
    expect(blockOf('accept-1')).toEqual({ name: 'accept-1', first: 10001, count: 1600 });
    expect(blockOf('accept-2')).toEqual({ name: 'accept-2', first: 20001, count: 1600 });
    expect(blockOf('1:200')).toEqual({ name: '1:200', first: 1, count: 200 });
    expect(() => blockOf('whatever')).toThrow(/unknown/);
    const all = [TUNE, blockOf('accept-1'), blockOf('accept-2')].flatMap((b) => seedsOf(b));
    expect(new Set(all).size).toBe(800 + 1600 + 1600);
  });

  it('are cut into shards by their place in the block: every seed in one shard and one only', () => {
    const block = blockOf('accept-1');
    expect(seedsOf(block, shardOf('0/7')).slice(0, 3)).toEqual([10001, 10008, 10015]);
    expect(seedsOf(block, shardOf('6/7'))[0]).toBe(10007);
    const parts = Array.from({ length: 7 }, (_, k) => seedsOf(block, { k, n: 7 }));
    expect(parts.flat().sort((a, b) => a - b)).toEqual(seedsOf(block));
    for (const bad of ['7/7', '1', 'a/b', '1/0']) expect(() => shardOf(bad)).toThrow(/shard/);
  });

  it('are named in the header by hashes that change with the nights and with the content', () => {
    expect(hashOf(WORLD.land.nights)).toBe(hashOf(WORLD.land.nights));
    expect(hashOf(WORLD.land.nights)).toMatch(/^[0-9a-f]{16}$/);
    const other = WORLD.land.nights.map((n, i) => (i === 6 ? n.slice(1) : n));
    expect(hashOf(other)).not.toBe(hashOf(WORLD.land.nights));
    expect(hashOf({ ...CONTENT, economy: { ...CONTENT.economy, startGold: CONTENT.economy.startGold + 1 } })).not.toBe(hashOf(CONTENT));
  });
});

describe('the strength of a night', () => {
  it('is counted in marauders: the root of health times damage a second', () => {
    expect(weightOf(CONTENT, 'marauder')).toBe(1);
    const { hound, marauder } = CONTENT.units;
    expect(weightOf(CONTENT, 'hound')).toBeCloseTo(Math.sqrt((hound.hp * hound.attack!.damage / hound.attack!.intervalSec) / (marauder.hp * marauder.attack!.damage / marauder.attack!.intervalSec)), 12);
    expect(weightOf(CONTENT, 'armored')).toBeGreaterThan(2);
    expect(weightOf(CONTENT, 'nobody')).toBe(0);
  });

  it('is summed gate by gate, with what comes through each', () => {
    const first = strengthOf(CONTENT, WORLD.land.nights[0]);
    expect(first).toEqual({ total: 10, byGate: { west: 10 }, counts: { west: { marauder: 10 } } });
    const all = WORLD.land.nights.map((n) => strengthOf(CONTENT, n).total);
    // The last night is the strongest.
    expect(Math.max(...all)).toBe(all[all.length - 1]);
  });
});

describe('the line that buys as the owner did', () => {
  it('wants each thing from the day he bought it: two mines first, the castle on the sixth day', () => {
    const s = createGame(WORLD, { seed: 1 });
    expect(OWNERLINE.wishes(s, WORLD).map((w) => w.spotId)).toEqual(['R1', 'R2']);
    s.day = 5;
    expect(OWNERLINE.wishes(s, WORLD).some((w) => w.spotId === 'castle')).toBe(false);
    s.day = 6;
    expect(OWNERLINE.wishes(s, WORLD)).toContainEqual({ spotId: 'castle', variantId: 'citadel', level: 2 });
    s.day = 10;
    for (const w of OWNERLINE.wishes(s, WORLD)) expect(w.spotId === 'castle' || WORLD.spots.has(w.spotId), w.spotId).toBe(true);
  });
});

describe('the shards of a run', () => {
  const block = blockOf('1:6');
  const header: RunHeader = { run: 'test', commit: 'abc', dirty: false, land: 'greenford', nights: hashOf(WORLD.land.nights), content: hashOf(CONTENT), block, rows: ['passive@base'] };
  const part = (k: number, over: Partial<RunHeader> = {}): ShardFile => ({
    header: { ...header, ...over }, shard: { k, n: 3 }, games: { 'passive@base': seedsOf(block, { k, n: 3 }).map((seed) => playGame(WORLD, PASSIVE, seed)) },
  });
  const parts = [part(2), part(0), part(1)];

  it('put together are what one process plays', () => {
    const whole = seedsOf(block).map((seed) => playGame(WORLD, PASSIVE, seed));
    // Through the file and back, as the parts go.
    const merged = mergeShards(JSON.parse(JSON.stringify(parts)) as ShardFile[]);
    expect(merged.header).toEqual(header);
    expect(merged.games['passive@base']).toEqual(whole);
  }, 60_000);

  it('are not put together when they were played on different things, or when one is missing or there twice', () => {
    expect(() => mergeShards([parts[0], parts[1], { ...parts[2], header: { ...header, commit: 'def' } }])).toThrow(/something else/);
    expect(() => mergeShards([parts[0], parts[1], { ...parts[2], header: { ...header, nights: 'other' } }])).toThrow(/something else/);
    expect(() => mergeShards([parts[0], parts[1], { ...parts[2], header: { ...header, dirty: true } }])).toThrow(/something else/);
    expect(() => mergeShards([parts[0], parts[1]])).toThrow(/missing/);
    expect(() => mergeShards([parts[0], parts[1], parts[1]])).toThrow(/twice/);
    expect(() => mergeShards([])).toThrow(/no parts/);
  });
});

describe('the owner\'s games', () => {
  const file = JSON.parse(readFileSync('docs/balance/owner-games.json', 'utf8')) as unknown;

  it('are read from the file: the old one by its totals only, the second night by night', () => {
    const games = ownerGames(file);
    expect(games.map((g) => g.id)).toEqual(['owner-1', 'owner-2', 'owner-3', 'owner-4', 'owner-5']);
    // The fifth: his first whole game of version 2, before the brute and the cut chiefs.
    expect(games[4]).toMatchObject({ build: 'b0d09ba', won: true, total: 9848, kingFalls: 1, before: ['brute', 'chief-cut', 'enemies-up'] });
    expect(games[4].nights!.map((n) => n.score)).toEqual([1000, 1000, 1000, 1000, 1000, 1000, 998, 1000, 1000, 850]);
    expect(games[0]).toMatchObject({ won: true, total: 9741, kingFalls: 9, nights: null });
    expect(games[1]).toMatchObject({ build: 'e9eb25d', land: 'greenford', level: 'normal', won: true, kingFalls: 6 });
    const nights = games[1].nights!;
    expect(nights.map((n) => n.score)).toEqual([1000, 900, 1000, 1000, 1000, 1000, 692, 900, 1000, 850]);
    expect(nights.map((n) => n.kingFalls)).toEqual([0, 1, 0, 0, 0, 0, 3, 1, 0, 1]);
    expect(nights.map((n) => n.castle)).toEqual([1, 1, 1, 1, 1, 1, 0.992, 1, 1, 1]);
    expect(nights.map((n) => n.buildingsLost)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    // What the screen does not say stays unknown.
    expect(nights.every((n) => n.wallFell === null && n.yard === null)).toBe(true);
    // The third is on today's rules: nothing was missing from its build.
    expect(games[2]).toMatchObject({ build: 'bc0c22b', won: true, total: 9650, kingFalls: 3, before: [] });
    expect(games[2].nights!.map((n) => n.score)).toEqual([1000, 900, 1000, 1000, 1000, 1000, 900, 1000, 1000, 850]);
    expect(games[2].nights!.map((n) => n.kingFalls)).toEqual([0, 1, 0, 0, 0, 0, 1, 0, 0, 1]);
    expect(games[2].nights!.every((n) => n.castle === 1)).toBe(true);
    // The fourth, from the phone: the split of a night's penalty is not on its screen and stays unknown.
    expect(games[3]).toMatchObject({ build: '5014457', won: true, total: 9473, kingFalls: 4, before: [] });
    expect(games[3].nights!.map((n) => n.score)).toEqual([1000, 1000, 1000, 1000, 823, 1000, 800, 1000, 1000, 850]);
    expect(games[3].nights!.reduce((sum, n) => sum + n.score!, 0)).toBe(9473);
    expect(games[3].nights!.map((n) => n.kingFalls)).toEqual([0, 0, 0, 0, null, 0, null, 0, 0, null]);
    expect(games[3].nights![4].castle).toBe(0.846);
    expect(onTodaysRules(games).map((g) => g.id)).toEqual(['owner-3', 'owner-4']);
    // The first two were played before the pauses were halved, the early call and the rows.
    for (const g of games.slice(0, 2)) expect(g.before).toEqual(expect.arrayContaining(['halved-gaps', 'early-call', 'squad-rows']));
  });

  it('give the owner\'s row night by night over the games that have their nights written down', () => {
    const rows = ownerRows(ownerGames(file).filter((g) => g.id === 'owner-2'), 10);
    expect(rows[6]).toMatchObject({ night: 7, games: 1, castle: 0.992, castleHit: 0, kingFalls: 3, buildingsLost: 0, wallFell: null, yard: null });
    expect(rows[9]).toMatchObject({ games: 1, castle: 1, kingFalls: 1, buildingsLost: 1 });
  });

  it('are refused with the reason when the file is not what it should be', () => {
    expect(() => ownerGames({})).toThrow(/no list/);
    expect(() => ownerGames({ games: [{ id: 'x', build: 'b', land: 'l', level: 'n' }] })).toThrow(/whether it was won/);
    expect(() => ownerGames({ games: [{ id: 'x', build: 'b', land: 'l', level: 'n', won: true, nights: [{ castle: 99.2 }] }] })).toThrow(/not a share/);
    expect(() => ownerGames({ games: [{ id: 'x', build: 'b', land: 'l', level: 'n', won: true, nights: [{ kingFalls: 'two' }] }] })).toThrow(/not a number/);
    expect(ownerGames({ games: [{ id: 'x', build: 'b', land: 'l', level: 'n', won: false }] })[0]).toMatchObject({ nights: null, total: null, before: [] });
  });
});

const blank = (n: number, over: Partial<NightRecord> = {}): NightRecord => ({
  night: n, result: 'held', seconds: 60, castle: 1, goldLeft: 0, income: 0, lost: 0, kingFell: 0, unstuck: 0, gap: 0, peak: 0, idle: 0,
  wallsFell: 0, buildingsLost: 0, yard: 0, yardPeak: 0, castleLost: 0, ramsCame: 0, ramsKilled: 0, ...over,
});

describe('the counters of a night', () => {
  it('tell a wall that fell from a building lost, and take the buildings lost from the night\'s own end', () => {
    const s = createGame(WORLD, { seed: 1 });
    const wall = WORLD.land.spots.find((x) => x.kind === 'wall')!.id, mill = WORLD.land.spots.find((x) => x.kind === 'mill')!.id;
    const events = [
      { type: 'buildingDestroyed', spotId: wall }, { type: 'buildingDestroyed', spotId: mill }, { type: 'buildingDestroyed', spotId: wall },
      { type: 'unitSpawned', unitId: 1, kind: 'ram', gateId: 'west' }, { type: 'unitSpawned', unitId: 2, kind: 'ram', gateId: 'west' }, { type: 'unitSpawned', unitId: 3, kind: 'marauder', gateId: 'west' },
      { type: 'unitDied', unitId: 1, kind: 'ram', x: 0, y: 0 }, { type: 'unitDied', unitId: 3, kind: 'marauder', x: 0, y: 0 },
      { type: 'nightEnded', day: 1, score: 900, held: 1000, kingFalls: 0, fallPenalty: 0, buildingsLost: 1, buildingPenalty: 100 },
    ] as unknown as GameEvent[];
    s.events.push(...events);
    const night = blank(1);
    tally(s, WORLD, night);
    // `lost` counts the walls too, as it always has; `buildingsLost` is what the result screen shows.
    expect(night).toMatchObject({ lost: 3, wallsFell: 2, buildingsLost: 1, ramsCame: 2, ramsKilled: 1 });
    expect(s.events).toEqual([]);
  });

  it('count a ram that comes out of a gate, by the event of the simulation', () => {
    const s = createGame(WORLD, { seed: 1 });
    s.events = [];
    spawnEnemy(s, WORLD, 'ram', 'west');
    spawnEnemy(s, WORLD, 'marauder', 'west');
    const night = blank(1);
    tally(s, WORLD, night);
    expect(night).toMatchObject({ ramsCame: 1, ramsKilled: 0 });
  });

  it('count as in the yard every living enemy past the wall of its own lane, and no other', () => {
    const s = createGame(WORLD, { seed: 1 });
    const wallAt = WORLD.lanes.get('west')!.wallAt;
    const [before, past, dead, other] = [spawnEnemy(s, WORLD, 'marauder', 'west'), spawnEnemy(s, WORLD, 'marauder', 'west'), spawnEnemy(s, WORLD, 'marauder', 'west'), spawnEnemy(s, WORLD, 'hound', 'east')];
    before.enemy!.progress = wallAt - 0.5;
    past.enemy!.progress = wallAt + 0.5;
    dead.enemy!.progress = wallAt + 2; dead.hp = 0;
    other.enemy!.progress = 0;
    expect(enemiesInYard(s, WORLD)).toBe(1);
    other.enemy!.progress = WORLD.lanes.get('east')!.wallAt + 0.1;
    expect(enemiesInYard(s, WORLD)).toBe(2);
  });
});

describe('the table of pressure', () => {
  const game = (seed: number, nights: NightRecord[], won = false): GameRecord => ({ strategy: 'reckless', seed, won, survived: nights.filter((n) => n.result === 'held').length, earned: 0, score: 0, bought: 0, goldLeft: 0, unspent: 0, idleDays: 0, nights, refused: [] });
  const held = (count: number, over: (n: number) => Partial<NightRecord> = () => ({})): NightRecord[] => Array.from({ length: count }, (_, i) => blank(i + 1, over(i + 1)));
  const lostOn = (n: number): NightRecord[] => [...held(n - 1), blank(n, { result: 'lost', castle: 0, castleLost: 1 })];

  it('is read off the winners: the castle, the walls, the yard, the falls, the rams', () => {
    const quiet = game(1, held(10), true);
    const hard = game(2, held(10, (n) => (n === 7 ? { castle: 0.9, castleLost: 0.1, wallsFell: 1, yard: 12, yardPeak: 4, kingFell: 3, buildingsLost: 2, ramsCame: 2, ramsKilled: 1 } : {})), true);
    const lost = game(3, [...held(6), blank(7, { result: 'lost', castle: 0, castleLost: 1, ramsCame: 2, yardPeak: 9 })]);
    const p = pressureOf('reckless@base', [quiet, hard, lost], 10);
    expect(p).toMatchObject({ key: 'reckless@base', games: 3, lostOn: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0], worstNightShare: 1, kingFalls: 1.5, ramsKilled: 0.5, ramsKilledAll: 0.25 });
    expect(p.won).toBeCloseTo(2 / 3, 12);
    expect(p.wonSe).toBeCloseTo(Math.sqrt((2 / 3) * (1 / 3) / 3), 12);
    expect(p.castleEarly).toBeCloseTo((9 + 8.9) / 18, 12);
    const seventh = p.nights[6];
    expect(seventh).toMatchObject({ reached: 3, castleHolders: 0.95, castleWinners: 0.95, castleHit: 0.5, wallFell: 0.5, yardSec: 6, kingFalls: 1.5, buildingsLost: 1, yardPeakMedian: 4 });
    expect(seventh.lost).toBeCloseTo(1 / 3, 12);
    expect(seventh.lostSe).toBeCloseTo(shareSe(1 / 3, 3), 12);
    expect(p.nights[7]).toMatchObject({ reached: 2, lost: 0 });
  });

  it('stands beside the owner\'s row, and leaves his columns out when he has no game', () => {
    const p = pressureOf('reckless@base', [game(1, held(10), true)], 10);
    const owner = ownerRows(ownerGames(JSON.parse(readFileSync('docs/balance/owner-games.json', 'utf8'))).filter((g) => g.id === 'owner-2'), 10);
    const page = renderPressure('Давление', p, owner);
    expect(page).toContain('Владелец: замок');
    expect(page.split('\n').find((line) => line.startsWith('| 7 |'))).toContain('| 99.2% | 0% | 3.0 | 0.0 | — | — |');
    expect(renderPressure('Давление', p)).not.toContain('Владелец');
  });

  it('is watched: losses piled on one night and a seventh night that takes too many are named', () => {
    const spread = [...Array.from({ length: 10 }, (_, i) => game(i + 1, held(10), true)), ...[4, 5, 6, 7, 8, 8, 9, 9, 10, 10].map((n, i) => game(20 + i, lostOn(n)))];
    const ok = (games: GameRecord[]): boolean[] => watchOf([pressureOf('reckless@base', games, 10)], { 'reckless@base': games }).map((g) => g.ok);
    expect(ok(spread)).toEqual([true, true, true]);
    const cliff = [...spread.slice(0, 10), ...Array.from({ length: 10 }, (_, i) => game(20 + i, lostOn(7)))];
    expect(ok(cliff)).toEqual([false, false, true]);
    const hung = [...spread, game(99, [blank(1, { result: 'hung' })])];
    expect(ok(hung)).toEqual([true, true, false]);
  });
});
