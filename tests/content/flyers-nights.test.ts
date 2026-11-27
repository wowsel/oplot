/**
 * Plan 29: what a pack of those that fly costs on each of its nights on the ford — ignored, answered,
 * and answered a level too low. The farms are of the levels the bots' rows have on that night: the
 * sensible buyer's mines stay at the first level, the owner's recorded game has them at the second from
 * the fifth night; the pack is measured against the second level from the seventh night on.
 */
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { applyCommand, createGame, createWorld, drainEvents, soldiersOf, startNight, step, type Command, type GameEvent, type GameState, type Level } from '../../src/sim';

const WORLD = createWorld(CONTENT, 'greenford');
const BAT = CONTENT.units.bat;
/** What one bat takes off a building in its whole raid. */
const BITE = (BAT.attack.damage * CONTENT.combat.damageTable.normal.structure * BAT.raid!.biteSec) / BAT.attack.intervalSec;

interface Side { gate: string; mine: string; mill: string; tower: string; yard: string; wall: string; archers: string; by: { x: number; y: number } }
const WEST: Side = { gate: 'west', mine: 'R1', mill: 'M1', tower: 'T3', yard: 'T2', wall: 'W1', archers: 'BA2', by: { x: 6.5, y: 10.5 } };
const EAST: Side = { gate: 'east', mine: 'R2', mill: 'M2', tower: 'T4', yard: 'T1', wall: 'W2', archers: 'BA1', by: { x: 25.5, y: 10.5 } };
/** The nights with those that fly: the side they come by, the level the mine is taken at, the level of the answer that fits the night. */
const NIGHTS: readonly { night: number; side: Side; mine: Level; answer: Level }[] = [
  { night: 5, side: WEST, mine: 1, answer: 1 },
  { night: 7, side: EAST, mine: 2, answer: 2 },
  { night: 9, side: WEST, mine: 2, answer: 2 },
  { night: 10, side: EAST, mine: 2, answer: 2 },
];

type Answer = { tower?: Level; bowmen?: Level; mages?: Level; wall?: Level; /** An arrow tower in the yard, behind the wall. */ yard?: Level; /** False: no farm stands outside. */ farms?: false };

/** The night's packs of bats alone, against the two farms of their side and the answer given. */
function raid(n: (typeof NIGHTS)[number], answer: Answer): { mine: number; mill: number; fell: string[]; killed: number; left: number; castle: number; came: number } {
  const perks = answer.mages ? ['order'] : [];
  const s: GameState = createGame(WORLD, { seed: 11, loadout: { perks, mutations: [] } });
  s.gold = 99999;
  const tell = (cmd: Command): void => { expect(applyCommand(s, WORLD, cmd)).toEqual({ ok: true }); };
  const raise = (spotId: string, variantId: string, level: Level): void => {
    tell({ type: 'build', spotId, variantId });
    for (let l = 2; l <= level; l += 1) tell({ type: 'upgrade', spotId });
  };
  tell({ type: 'upgrade', spotId: 'castle', variantId: 'court' });
  tell({ type: 'upgrade', spotId: 'castle' });
  const { side } = n;
  if (answer.farms !== false) {
    raise(side.mine, 'goldmine', n.mine);
    raise(side.mill, 'windmill', 1);
  }
  if (answer.yard) raise(side.yard, 'arrowtower', answer.yard);
  if (answer.tower) raise(side.tower, 'arrowtower', answer.tower);
  if (answer.mages) raise(side.tower, 'mages', answer.mages);
  if (answer.wall) raise(side.wall, 'wall', answer.wall);
  if (answer.bowmen) {
    raise(side.archers, 'bowmen', answer.bowmen);
    tell({ type: 'squadHold', squads: [side.archers], x: side.by.x, y: side.by.y });
  }
  s.day = n.night;
  startNight(s, WORLD);
  // The squad is at its post when the night begins.
  if (answer.bowmen) for (const [i, u] of soldiersOf(s, side.archers).entries()) { u.x = side.by.x - 0.35 + (i % 2) * 0.7; u.y = side.by.y - 0.35 + (Math.floor(i / 2) % 2) * 0.7; }
  const king = s.units.find((u) => u.kind === 'king')!;
  king.x = 16; king.y = 14.5;
  s.spawns = s.spawns.filter((x) => x.enemy === 'bat');
  const came = s.spawns.length;
  expect(s.spawns.every((x) => x.gateId === side.gate)).toBe(true);
  const hpOf = (spotId: string): number => s.buildings[spotId]?.hp ?? 0;
  const full = { mine: hpOf(side.mine), mill: hpOf(side.mill), castle: s.buildings.castle.hp };
  const left = { ...full };
  const events: GameEvent[] = [];
  for (let i = 0; i < 200 * 30 && s.phase === 'night'; i += 1) {
    step(s, WORLD);
    events.push(...drainEvents(s));
    if (s.phase === 'night') { left.mine = hpOf(side.mine); left.mill = hpOf(side.mill); left.castle = s.buildings.castle.hp; }
  }
  expect(s.phase).not.toBe('night');
  return {
    mine: left.mine / Math.max(1, full.mine), mill: left.mill / Math.max(1, full.mill), castle: full.castle - left.castle, came,
    fell: events.filter((e) => e.type === 'buildingDestroyed').map((e) => (e as { spotId: string }).spotId),
    killed: events.filter((e) => e.type === 'unitDied' && e.kind === 'bat').length, left: events.filter((e) => e.type === 'unitLeft').length,
  };
}

describe('the packs of the ford', () => {
  it('bite, each of them, a third more than the mine they go for has, at the least', () => {
    for (const n of NIGHTS) {
      const packs = WORLD.land.nights[n.night - 1].map((w) => w.units.reduce((sum, u) => sum + (u.enemy === 'bat' ? u.count : 0), 0)).filter((size) => size > 0);
      expect(packs.length, `night ${n.night}`).toBeGreaterThan(0);
      for (const size of packs) expect(size * BITE, `night ${n.night}: a pack of ${size}`).toBeGreaterThanOrEqual(1.3 * CONTENT.buildings.mine.hp[n.mine - 1]);
    }
    // And on no other night does anything fly.
    expect(WORLD.land.nights.map((night, i) => (night.some((w) => w.units.some((u) => u.enemy === 'bat')) ? i + 1 : 0)).filter(Boolean)).toEqual(NIGHTS.map((n) => n.night));
  });

  for (const n of NIGHTS) {
    it(`night ${n.night}, ignored: the pack eats the mine it goes for, and what is left of its bite goes into the mill`, () => {
      const r = raid(n, {});
      expect(r.fell).toContain(n.side.mine);
      expect(r.mill).toBeLessThan(0.75);
      expect([r.killed, r.left]).toEqual([0, r.came]);
    });

    it(`night ${n.night}, answered: an arrow tower of the night's level, or bowmen of it by the mine, or a house of mages, keeps the mine above half`, () => {
      for (const answer of [{ tower: n.answer }, { bowmen: n.answer }, { mages: n.answer }]) {
        const r = raid(n, answer), name = JSON.stringify(answer);
        expect(r.fell, name).toEqual([]);
        expect(r.mine, name).toBeGreaterThan(0.6);
        expect(r.mill, name).toBe(1);
        expect([r.killed, r.left], name).toEqual([r.came, 0]);
      }
    });

    it(`night ${n.night}: a wall of the second level keeps the pack out of the yard — with a tower behind it not one bites the castle; alone it does not save the farms outside`, () => {
      const alone = raid(n, { wall: 2 });
      expect(alone.fell).toContain(n.side.mine);
      expect(alone.castle).toBe(0);
      const guarded = raid(n, { wall: 2, yard: n.answer, farms: false });
      expect([guarded.killed, guarded.left, guarded.castle]).toEqual([guarded.came, 0, 0]);
      // And over a wall of the first level, with no farm outside and nobody to shoot, the pack is at the castle.
      expect(raid(n, { wall: 1, farms: false }).castle).toBeGreaterThan(200);
    });
  }

  it('answered a level too low, the mine stands and is hurt worse: the reason to raise the tower', () => {
    for (const n of NIGHTS.filter((x) => x.answer > 1)) {
      const low = (n.answer - 1) as Level;
      for (const kind of ['tower', 'bowmen'] as const) {
        const right = raid(n, { [kind]: n.answer }), under = raid(n, { [kind]: low }), name = `night ${n.night}, ${kind}`;
        expect(under.fell, name).toEqual([]);
        // 0.07, was 0.08: since defenders shoot at the one nearest to the castle, bowmen a level low keep 0.78 of the mine against 0.86 on the tenth night.
        expect(under.mine, name).toBeLessThan(right.mine - 0.07);
        expect(under.mine, name).toBeGreaterThan(0.2);
      }
    }
  });
});
